// Ca trực (/duty): kỹ thuật viên và điều phối tự vào ca / hết ca; kỹ thuật viên chọn xe chạy trong ca. Quản trị buộc kết thúc ca khi ai đó quên.
import type { FastifyRequest } from "fastify";
import { HttpError, idParams, isStaff, notFound, uuid, type Ctx, type User } from "../core.ts";
import type { Queryable, Row } from "../db.ts";
import { FALLBACK_HOTLINE } from "../dutyConfig.ts";
import { finalStatuses } from "../rescueFlow.ts";

const vanJSON = (v: Row) => ({ id: v.id as string, name: v.name as string, plateNumber: v.plate_number as string });

export function dutyRoutes(ctx: Ctx) {
  const { authenticate, requireAdmin, endShift, audit, app, db, now } = ctx;
  const requireShiftRole = (user: User) => { if (user.role !== "technician" && !isStaff(user)) throw new HttpError(403, "Chỉ kỹ thuật viên và điều phối có ca trực"); };

  /** Trạng thái ca của người đang đăng nhập; kỹ thuật viên đang hết ca kèm danh sách xe còn trống để chọn. */
  async function dutyOf(user: User, q: Queryable = db) {
    const since = (await q.query("select on_duty_since from users where id = $1", [user.id])).rows[0]?.on_duty_since ?? null;
    const van = (await q.query("select id, name, plate_number from rescue_vehicles where technician_id = $1", [user.id])).rows[0];
    const free = user.role === "technician" && !since ? (await q.query("select id, name, plate_number from rescue_vehicles where technician_id is null order by name")).rows : [];
    return { onDutySince: since, vehicle: van ? vanJSON(van) : null, freeVehicles: free.map(vanJSON) };
  }

  app.get("/duty", { preHandler: authenticate }, async (request) => {
    requireShiftRole(request.user);
    return dutyOf(request.user);
  });

  /** Cho console: ca của người đang xem, số người đang trong ca, hotline trực (hiện khi không có thợ nào trong ca). */
  app.get("/staff/duty", { preHandler: authenticate }, async (request) => {
    if (!isStaff(request.user)) throw new HttpError(403, "Chỉ nhân viên gara");
    const counts = (await db.query("select count(*) filter (where role = 'technician')::int as technicians, count(*) filter (where role in ('staff', 'admin'))::int as dispatchers from users where on_duty_since is not null")).rows[0]!;
    return { me: await dutyOf(request.user), techniciansOnDuty: counts.technicians as number, dispatchersOnDuty: counts.dispatchers as number, hotline: FALLBACK_HOTLINE };
  });

  app.post("/duty/start", { preHandler: authenticate, schema: { body: { type: "object", additionalProperties: false, properties: { vehicleId: uuid } } } },
    async (request: FastifyRequest<{ Body: { vehicleId?: string } }>) => {
      const user = request.user, vehicleId = request.body?.vehicleId;
      requireShiftRole(user);
      if (user.role === "technician" && !vehicleId) throw new HttpError(422, "Chọn xe chạy trong ca");
      if (user.role !== "technician" && vehicleId) throw new HttpError(422, "Chỉ kỹ thuật viên chọn xe");
      await db.transaction(async (tx) => {
        const me = (await tx.query("select on_duty_since from users where id = $1 for update", [user.id])).rows[0]!;
        if (me.on_duty_since) throw new HttpError(409, "Bạn đang trong ca");
        if (vehicleId) {
          // Khoá dòng xe: hai thợ chọn cùng lúc thì người sau thấy xe đã có chủ. Ràng buộc unique trên technician_id là chốt chặn cuối.
          const van = (await tx.query("select technician_id from rescue_vehicles where id = $1 for update", [vehicleId])).rows[0];
          if (!van) throw notFound();
          if (van.technician_id) throw new HttpError(409, "Xe này đã có kỹ thuật viên khác chọn trong ca");
          await tx.query("update rescue_vehicles set technician_id = $2, latitude = null, longitude = null, located_at = null where id = $1", [vehicleId, user.id]);
        }
        await tx.query("insert into duty_shifts (user_id, vehicle_id, started_at) values ($1, $2, $3)", [user.id, vehicleId ?? null, now()]);
        await tx.query("update users set on_duty_since = $2 where id = $1", [user.id, now()]);
      });
      return dutyOf(user);
    });

  app.post("/duty/end", { preHandler: authenticate }, async (request) => {
    const user = request.user;
    requireShiftRole(user);
    await db.transaction(async (tx) => {
      const me = (await tx.query("select on_duty_since from users where id = $1 for update", [user.id])).rows[0]!;
      if (!me.on_duty_since) throw new HttpError(409, "Bạn đang hết ca");
      if (user.role === "technician") {
        const open = (await tx.query("select (select plate_number from vehicles where id = vehicle_id) as plate from rescue_requests where technician_id = $1 and status <> all($2::text[]) limit 1", [user.id, finalStatuses])).rows[0];
        if (open) throw new HttpError(409, `Còn việc đang mở (${open.plate}). Hoàn tất việc hoặc báo điều phối chuyển việc trước khi hết ca.`);
      }
      await endShift(tx, user.id, user.id);
    });
    return dutyOf(user);
  });

  /** Quản trị buộc kết thúc ca (thợ quên hết ca, mất máy). Việc đang mở của thợ giữ nguyên để điều phối xử lý. */
  app.post("/admin/users/:id/end-duty", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    requireAdmin(request.user);
    await db.transaction(async (tx) => {
      const target = (await tx.query("select email, on_duty_since from users where id = $1 for update", [request.params.id])).rows[0];
      if (!target) throw notFound();
      if (!target.on_duty_since) throw new HttpError(409, "Người này đang hết ca");
      await endShift(tx, request.params.id, request.user.id);
      await audit(tx, request.user, "duty.forceEnd", target.email ?? request.params.id);
    });
    return reply.status(204).send();
  });
}
