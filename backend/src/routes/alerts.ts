// Chuyển cấp cảnh báo: bộ quét chạy mỗi 30 giây (cùng kiểu với expireOffers), và đăng ký Web Push cho console.
// Mốc: yêu cầu chưa được gán quá UNASSIGNED_ALERT_AFTER_MIN phút -> báo người trực; cảnh báo chưa ai xử lý quá ESCALATE_TO_ADMIN_AFTER_MIN phút -> báo admin.
// Từ chối, quá hạn nhận, SOS và "không có thợ trong ca" được báo ngay ở nơi xảy ra (field.ts, customer.ts).
import type { FastifyRequest } from "fastify";
import { HttpError, isStaff, sendWeb, type Ctx } from "../core.ts";
import { ESCALATE_TO_ADMIN_AFTER_MIN, missingDutyConfig, UNASSIGNED_ALERT_AFTER_MIN } from "../dutyConfig.ts";

const subscription = {
  type: "object", additionalProperties: false, required: ["endpoint", "keys"],
  properties: {
    endpoint: { type: "string", format: "uri", pattern: "^https://", maxLength: 1000 },
    keys: { type: "object", additionalProperties: false, required: ["p256dh", "auth"], properties: { p256dh: { type: "string", maxLength: 200 }, auth: { type: "string", maxLength: 100 } } },
  },
} as const;

export function alertRoutes(ctx: Ctx) {
  const { authenticate, raiseAlert, app, db, now, options } = ctx;
  const requireDispatch = (request: FastifyRequest) => { if (!isStaff(request.user)) throw new HttpError(403, "Chỉ điều phối và quản trị"); };

  // Ở gốc trang để service worker được quyền với /console.
  app.get("/console-sw.js", async (_request, reply) => sendWeb(reply.header("cache-control", "no-cache"), "console-sw.js"));

  app.get("/staff/push/key", { preHandler: authenticate }, async (request) => {
    requireDispatch(request);
    return { publicKey: options.webPush?.publicKey ?? null };
  });
  app.post("/staff/push/subscriptions", { preHandler: authenticate, schema: { body: subscription } },
    async (request: FastifyRequest<{ Body: { endpoint: string; keys: { p256dh: string; auth: string } } }>, reply) => {
      requireDispatch(request);
      const b = request.body;
      await db.query(`insert into web_push_subscriptions (endpoint, user_id, p256dh, auth, created_at) values ($1, $2, $3, $4, $5)
        on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`, [b.endpoint, request.user.id, b.keys.p256dh, b.keys.auth, now()]);
      return reply.status(204).send();
    });
  app.delete("/staff/push/subscriptions", { preHandler: authenticate, schema: { body: { type: "object", additionalProperties: false, required: ["endpoint"], properties: { endpoint: { type: "string", maxLength: 1000 } } } } },
    async (request: FastifyRequest<{ Body: { endpoint: string } }>, reply) => {
      requireDispatch(request);
      await db.query("delete from web_push_subscriptions where endpoint = $1 and user_id = $2", [request.body.endpoint, request.user.id]);
      return reply.status(204).send();
    });

  const escalateMin = options.escalateToAdminAfterMin !== undefined ? options.escalateToAdminAfterMin : ESCALATE_TO_ADMIN_AFTER_MIN;
  /** Một lượt quét; trả số cảnh báo mới đã gửi. */
  async function runAlerts() {
    let sent = 0;
    // 1. Yêu cầu chờ gán quá mốc. updated_at = lúc việc (lại) vào hàng chờ, nên mỗi lần quay về hàng chờ là một mốc mới.
    const cutoff = new Date(now().getTime() - UNASSIGNED_ALERT_AFTER_MIN * 60_000);
    const waiting = (await db.query("select j.id, j.updated_at, v.plate_number from rescue_requests j join vehicles v on v.id = j.vehicle_id where j.status = 'requested' and j.updated_at <= $1", [cutoff])).rows;
    for (const j of waiting) {
      const id = await raiseAlert({ key: `unassigned:${j.id}:${new Date(j.updated_at).toISOString()}`, kind: "unassigned", jobId: j.id, text: `${j.plate_number}: chờ quá ${UNASSIGNED_ALERT_AFTER_MIN} phút chưa được giao` });
      if (id) sent++;
    }
    // 2. Cảnh báo mức người trực chưa ai xử lý quá mốc -> admin. Chưa cấu hình mốc thì bỏ qua (đã cảnh báo lúc khởi động).
    if (escalateMin != null) {
      const late = new Date(now().getTime() - escalateMin * 60_000);
      const open = (await db.query("select id, kind, job_id, sos_id, text from dispatch_alerts where level = 'on_call' and handled_at is null and sent_at <= $1", [late])).rows;
      for (const a of open) {
        const id = await raiseAlert({ key: `admin:${a.id}`, kind: a.kind, level: "admin", jobId: a.job_id ?? undefined, sosId: a.sos_id ?? undefined, text: `Chưa ai xử lý sau ${escalateMin} phút: ${a.text}` });
        if (id) sent++;
      }
    }
    return sent;
  }
  app.decorate("runAlerts", runAlerts);

  let sweeper: NodeJS.Timeout | undefined;
  app.addHook("onReady", async () => {
    const missing = missingDutyConfig();
    if (missing.length) app.log.warn({ missing }, "dutyConfig: các giá trị chưa được chốt, tính năng liên quan đang tắt");
    if (!options.webPush) app.log.warn("Web Push chưa cấu hình (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT): cảnh báo chỉ hiện trên console đang mở");
    sweeper = setInterval(() => void runAlerts().catch((e) => app.log.warn({ err: e.message }, "runAlerts failed")), 30_000).unref();
  });
  app.addHook("onClose", async () => clearInterval(sweeper));
}

declare module "fastify" { interface FastifyInstance { runAlerts(): Promise<number> } }
