import { randomInt } from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import type { JWTVerifyGetKey } from "jose";
import { AIUnavailable, assistantRules, type AIModel, type ChatTurn } from "./ai.ts";
import { Sessions, verifyAppleToken } from "./auth.ts";
import type { Db, Queryable, Row } from "./db.ts";
import {
  branches, isAfterHours, isBookableSlot, nearestBranch, needsTowing, packages, rescueEstimate, rescueProblems, serviceClassOf,
  type RescueProblem, type ServiceClass,
} from "./catalog.ts";

export interface AppOptions {
  db: Db;
  sessionSecret: string;
  appleBundleId: string;
  allowDevLogin: boolean;
  appleKeys?: JWTVerifyGetKey; // injected in tests
  now?: () => Date;            // injected in tests
  ai?: AIModel;                // undefined: assistant not configured
  aiHourlyLimit?: number;
  logger?: boolean;
}

interface User { id: string; email: string | null; displayName: string; role: "customer" | "staff" | "admin" }
declare module "fastify" { interface FastifyRequest { user: User } }

class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) { super(message); this.statusCode = statusCode; }
}
const notFound = () => new HttpError(404, "Không tìm thấy");

// --- row mappers (snake_case rows -> camelCase JSON) ---
const toUser = (r: Row): User => ({ id: r.id, email: r.email, displayName: r.display_name, role: r.role });
const toVehicle = (r: Row) => ({
  id: r.id, plateNumber: r.plate_number, vin: r.vin, manufacturer: r.manufacturer, model: r.model, modelYear: r.model_year,
  vehicleType: r.vehicle_type, propulsionType: r.propulsion_type, carSegment: r.car_segment, odometer: r.odometer, isPrimary: r.is_primary,
  serviceClass: serviceClassOf({ vehicleType: r.vehicle_type, propulsionType: r.propulsion_type, carSegment: r.car_segment }),
  createdAt: r.created_at, updatedAt: r.updated_at,
});
const toMaintenance = (r: Row) => ({ id: r.id, vehicleId: r.vehicle_id, title: r.title, performedAt: r.performed_at, odometer: r.odometer, intervalDays: r.interval_days, intervalKm: r.interval_km, costVnd: r.cost_vnd });
const toBooking = (r: Row) => ({
  id: r.id, code: r.code, vehicleId: r.vehicle_id, packageId: r.package_id, branchId: r.branch_id, startsAt: r.starts_at, priceVnd: r.price_vnd, status: r.status, createdAt: r.created_at,
  packageTitle: packages.find((p) => p.id === r.package_id)?.title ?? r.package_id,
  branchName: branches.find((b) => b.id === r.branch_id)?.name ?? r.branch_id,
});

// --- JSON schemas ---
const uuid = { type: "string", format: "uuid" } as const;
const idParams = { type: "object", required: ["id"], properties: { id: uuid } } as const;
const text = (max = 200) => ({ type: "string", minLength: 1, maxLength: max }) as const;
const vnd = { type: "integer", minimum: 0, maximum: 2_000_000_000 } as const;
const rescueBody = {
  type: "object", required: ["vehicleId", "problem"], additionalProperties: false,
  properties: {
    vehicleId: uuid, problem: { enum: rescueProblems },
    latitude: { type: "number", minimum: -90, maximum: 90 }, longitude: { type: "number", minimum: -180, maximum: 180 },
    distanceKm: { type: "number", minimum: 0, maximum: 500 },
  },
} as const;

export function buildApp(options: AppOptions): FastifyInstance {
  const { db } = options;
  const now = options.now ?? (() => new Date());
  const sessions = new Sessions(options.sessionSecret);
  const app = Fastify({ logger: options.logger ?? false, ajv: { customOptions: { removeAdditional: false } } });

  app.setErrorHandler((error: any, request, reply) => {
    if (error.validation) return reply.status(400).send({ error: error.message });
    if (error instanceof HttpError) return reply.status(error.statusCode).send({ error: error.message });
    if (error.code === "23505") return reply.status(409).send({ error: "Dữ liệu bị trùng" });
    request.log.error(error);
    return reply.status(500).send({ error: "Lỗi máy chủ" });
  });

  // --- helpers ---
  async function authenticate(request: FastifyRequest) {
    const header = request.headers.authorization ?? "";
    if (!header.startsWith("Bearer ")) throw new HttpError(401, "Cần đăng nhập");
    let userId: string;
    try { userId = await sessions.verify(header.slice(7)); } catch { throw new HttpError(401, "Phiên đăng nhập không hợp lệ"); }
    const { rows } = await db.query("select * from users where id = $1", [userId]);
    if (!rows[0]) throw new HttpError(401, "Tài khoản không còn tồn tại");
    request.user = toUser(rows[0]);
  }
  /** Owners see their vehicles; staff and admins see any. Others get 404 so ids don't leak. */
  async function vehicleFor(user: User, vehicleId: string, q: Queryable = db) {
    const staff = user.role !== "customer";
    const { rows } = await q.query(`select * from vehicles where id = $1 ${staff ? "" : "and owner_id = $2"}`, staff ? [vehicleId] : [vehicleId, user.id]);
    if (!rows[0]) throw notFound();
    return rows[0];
  }
  const requireStaff = (user: User) => { if (user.role === "customer") throw new HttpError(403, "Chỉ nhân viên gara"); };
  const logActivity = (q: Queryable, vehicleId: string, kind: string, title: string, detail = "") =>
    q.query("insert into activities (vehicle_id, kind, title, detail, occurred_at) values ($1, $2, $3, $4, $5)", [vehicleId, kind, title, detail, now()]);
  async function upsertUser(column: "email" | "apple_sub", value: string, email: string | null, displayName: string) {
    const keepName = "display_name = case when users.display_name = '' then excluded.display_name else users.display_name end";
    const { rows } = column === "email"
      ? await db.query(`insert into users (email, display_name) values ($1, $2) on conflict (email) do update set ${keepName} returning *`, [value, displayName])
      : await db.query(`insert into users (apple_sub, email, display_name) values ($1, $2, $3) on conflict (apple_sub) do update set ${keepName} returning *`, [value, email, displayName]);
    const user = toUser(rows[0]!);
    return { token: await sessions.issue(user.id), user };
  }

  app.get("/health", async () => ({ ok: true }));

  // --- auth ---
  app.post("/auth/apple", { schema: { body: { type: "object", required: ["identityToken"], additionalProperties: false, properties: { identityToken: text(4000), displayName: { type: "string", maxLength: 100 } } } } },
    async (request: FastifyRequest<{ Body: { identityToken: string; displayName?: string } }>) => {
      let identity;
      try { identity = await verifyAppleToken(request.body.identityToken, options.appleBundleId, options.appleKeys); } catch { throw new HttpError(401, "Token Apple không hợp lệ"); }
      return upsertUser("apple_sub", identity.sub, identity.email ?? null, request.body.displayName ?? "");
    });

  app.post("/auth/dev", { schema: { body: { type: "object", required: ["email"], additionalProperties: false, properties: { email: { type: "string", format: "email", maxLength: 200 }, role: { enum: ["customer", "staff"] } } } } },
    async (request: FastifyRequest<{ Body: { email: string; role?: "customer" | "staff" } }>) => {
      if (!options.allowDevLogin) throw notFound();
      const email = request.body.email.toLowerCase();
      const session = await upsertUser("email", email, email, "");
      if (request.body.role && request.body.role !== session.user.role) {
        await db.query("update users set role = $2 where id = $1", [session.user.id, request.body.role]);
        session.user.role = request.body.role;
      }
      return session;
    });

  app.get("/me", { preHandler: authenticate }, async (request) => request.user);

  app.patch("/me", { preHandler: authenticate, schema: { body: { type: "object", additionalProperties: false, required: ["displayName"], properties: { displayName: { type: "string", maxLength: 100 } } } } },
    async (request: FastifyRequest<{ Body: { displayName: string } }>) =>
      toUser((await db.query("update users set display_name = $2 where id = $1 returning *", [request.user.id, request.body.displayName.trim()])).rows[0]!));

  /** Deletes the account and, through cascades, its vehicles, records, bookings and AI usage rows (App Store guideline 5.1.1(v)). */
  app.delete("/me", { preHandler: authenticate }, async (request, reply) => {
    await db.query("delete from users where id = $1", [request.user.id]);
    return reply.status(204).send();
  });

  // --- catalogue (public) ---
  app.get("/catalog/packages", { schema: { querystring: { type: "object", properties: { serviceClass: { enum: ["motorbike", "electricMotorbike", "carAB", "carCD", "carSUV"] } } } } },
    async (request: FastifyRequest<{ Querystring: { serviceClass?: ServiceClass } }>) =>
      request.query.serviceClass ? packages.filter((p) => p.serviceClass === request.query.serviceClass) : packages);
  app.get("/catalog/branches", async () => branches);

  // --- vehicles ---
  const vehicleFields = {
    plateNumber: text(20), vin: { type: "string", maxLength: 17 }, manufacturer: text(50), model: text(50),
    modelYear: { type: "integer", minimum: 1950, maximum: 2100 }, vehicleType: { enum: ["car", "motorcycle", "electric"] },
    propulsionType: { enum: ["gasoline", "diesel", "hybrid", "electric"] }, carSegment: { enum: ["ab", "cd", "suv", null] },
    odometer: { type: "integer", minimum: 0, maximum: 3_000_000 },
  } as const;

  app.get("/vehicles", { preHandler: authenticate }, async (request) =>
    (await db.query("select * from vehicles where owner_id = $1 order by is_primary desc, created_at", [request.user.id])).rows.map(toVehicle));

  app.post("/vehicles", { preHandler: authenticate, schema: { body: { type: "object", additionalProperties: false, required: ["plateNumber", "manufacturer", "model", "modelYear", "vehicleType", "propulsionType"], properties: vehicleFields } } },
    async (request: FastifyRequest<{ Body: Row }>, reply) => {
      const b = request.body;
      const vehicle = await db.transaction(async (tx) => {
        const { rows: existing } = await tx.query("select 1 from vehicles where owner_id = $1 limit 1", [request.user.id]);
        const { rows } = await tx.query(
          `insert into vehicles (owner_id, plate_number, vin, manufacturer, model, model_year, vehicle_type, propulsion_type, car_segment, odometer, is_primary)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning *`,
          [request.user.id, b.plateNumber.trim().toUpperCase(), (b.vin ?? "").trim().toUpperCase(), b.manufacturer.trim(), b.model.trim(), b.modelYear,
            b.vehicleType, b.propulsionType, b.vehicleType === "car" ? (b.carSegment ?? "ab") : null, b.odometer ?? 0, existing.length === 0]);
        return rows[0]!;
      });
      return reply.status(201).send(toVehicle(vehicle));
    });

  app.patch("/vehicles/:id", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, minProperties: 1, properties: { odometer: vehicleFields.odometer, carSegment: vehicleFields.carSegment, isPrimary: { const: true } } } } },
    async (request: FastifyRequest<{ Params: { id: string }; Body: { odometer?: number; carSegment?: string | null; isPrimary?: true } }>) => {
      const b = request.body;
      return db.transaction(async (tx) => {
        const vehicle = await vehicleFor(request.user, request.params.id, tx);
        if (vehicle.owner_id !== request.user.id) throw notFound();
        if (b.odometer !== undefined && b.odometer < vehicle.odometer) throw new HttpError(422, `ODO mới không được nhỏ hơn ${vehicle.odometer} km`);
        if (b.carSegment !== undefined && vehicle.vehicle_type !== "car") throw new HttpError(422, "Chỉ ô tô có phân khúc");
        if (b.isPrimary) await tx.query("update vehicles set is_primary = false where owner_id = $1", [request.user.id]);
        const { rows } = await tx.query(
          `update vehicles set odometer = coalesce($2, odometer), car_segment = case when $3 then $4 else car_segment end,
             is_primary = coalesce($5, is_primary), updated_at = $6 where id = $1 returning *`,
          [vehicle.id, b.odometer ?? null, b.carSegment !== undefined, b.carSegment ?? null, b.isPrimary ?? null, now()]);
        return toVehicle(rows[0]!);
      });
    });

  app.delete("/vehicles/:id", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const { rows } = await db.query("delete from vehicles where id = $1 and owner_id = $2 returning id", [request.params.id, request.user.id]);
    if (!rows[0]) throw notFound();
    return reply.status(204).send();
  });

  // --- maintenance, expenses, activity ---
  app.get("/vehicles/:id/maintenance", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>) => {
    await vehicleFor(request.user, request.params.id);
    return (await db.query("select * from maintenance_records where vehicle_id = $1 order by performed_at desc", [request.params.id])).rows.map(toMaintenance);
  });

  app.post("/vehicles/:id/maintenance", {
    preHandler: authenticate,
    schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["title", "performedAt", "odometer", "intervalDays", "intervalKm"], properties: { title: text(100), performedAt: { type: "string", format: "date-time" }, odometer: vehicleFields.odometer, intervalDays: { type: "integer", minimum: 1, maximum: 3650 }, intervalKm: { type: "integer", minimum: 100, maximum: 200_000 }, costVnd: vnd } } },
  }, async (request: FastifyRequest<{ Params: { id: string }; Body: { title: string; performedAt: string; odometer: number; intervalDays: number; intervalKm: number; costVnd?: number } }>, reply) => {
    const b = request.body;
    const performedAt = new Date(b.performedAt);
    if (performedAt.getTime() > now().getTime() + 86_400_000) throw new HttpError(422, "Ngày thực hiện không được ở tương lai");
    const record = await db.transaction(async (tx) => {
      const vehicle = await vehicleFor(request.user, request.params.id, tx);
      const { rows } = await tx.query(
        "insert into maintenance_records (vehicle_id, title, performed_at, odometer, interval_days, interval_km, cost_vnd) values ($1, $2, $3, $4, $5, $6, $7) returning *",
        [vehicle.id, b.title.trim(), performedAt, b.odometer, b.intervalDays, b.intervalKm, b.costVnd ?? 0]);
      if (b.costVnd) await tx.query("insert into expenses (vehicle_id, title, amount_vnd, spent_at) values ($1, $2, $3, $4)", [vehicle.id, b.title.trim(), b.costVnd, performedAt]);
      await tx.query("update vehicles set odometer = greatest(odometer, $2), updated_at = $3 where id = $1", [vehicle.id, b.odometer, now()]);
      await tx.query("insert into activities (vehicle_id, kind, title, detail, occurred_at) values ($1, 'maintenance', $2, $3, $4)", [vehicle.id, b.title.trim(), `${b.odometer} km`, performedAt]);
      return rows[0]!;
    });
    return reply.status(201).send(toMaintenance(record));
  });

  app.get("/vehicles/:id/expenses", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>) => {
    await vehicleFor(request.user, request.params.id);
    return (await db.query("select * from expenses where vehicle_id = $1 order by spent_at desc", [request.params.id])).rows
      .map((r) => ({ id: r.id, vehicleId: r.vehicle_id, title: r.title, amountVnd: r.amount_vnd, spentAt: r.spent_at }));
  });

  app.get("/vehicles/:id/activities", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>) => {
    await vehicleFor(request.user, request.params.id);
    return (await db.query("select * from activities where vehicle_id = $1 order by occurred_at desc, seq desc limit 200", [request.params.id])).rows
      .map((r) => ({ id: r.id, vehicleId: r.vehicle_id, kind: r.kind, title: r.title, detail: r.detail, occurredAt: r.occurred_at }));
  });

  // --- repair proposals ---
  async function proposalsFor(vehicleId: string, q: Queryable = db, proposalId?: string) {
    const { rows } = await q.query(`select * from repair_proposals where vehicle_id = $1 ${proposalId ? "and id = $2" : ""} order by created_at desc`, proposalId ? [vehicleId, proposalId] : [vehicleId]);
    const lines = rows.length ? (await q.query("select * from quote_lines where proposal_id = any($1::uuid[]) order by title", [rows.map((r) => r.id)])).rows : [];
    return rows.map((r) => {
      const own = lines.filter((l) => l.proposal_id === r.id).map((l) => ({ id: l.id, title: l.title, kind: l.kind, quantity: l.quantity, unitPriceVnd: l.unit_price_vnd, totalVnd: l.quantity * l.unit_price_vnd }));
      return { id: r.id, vehicleId: r.vehicle_id, component: r.component, condition: r.condition, severity: r.severity, recommendation: r.recommendation, decision: r.decision, createdAt: r.created_at, decidedAt: r.decided_at, lines: own, totalVnd: own.reduce((sum, l) => sum + l.totalVnd, 0) };
    });
  }

  app.get("/vehicles/:id/proposals", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>) => {
    await vehicleFor(request.user, request.params.id);
    return proposalsFor(request.params.id);
  });

  app.post("/vehicles/:id/proposals", {
    preHandler: authenticate,
    schema: {
      params: idParams,
      body: {
        type: "object", additionalProperties: false, required: ["component", "condition", "severity", "recommendation", "lines"],
        properties: {
          component: text(100), condition: text(200), severity: { enum: ["good", "monitor", "attention", "critical"] }, recommendation: text(500),
          lines: { type: "array", minItems: 1, maxItems: 50, items: { type: "object", additionalProperties: false, required: ["title", "kind", "unitPriceVnd"], properties: { title: text(100), kind: { enum: ["part", "labor", "serviceFee", "tax"] }, quantity: { type: "integer", minimum: 1, maximum: 1000 }, unitPriceVnd: vnd } } },
        },
      },
    },
  }, async (request: FastifyRequest<{ Params: { id: string }; Body: { component: string; condition: string; severity: string; recommendation: string; lines: { title: string; kind: string; quantity?: number; unitPriceVnd: number }[] } }>, reply) => {
    requireStaff(request.user);
    const b = request.body;
    const proposal = await db.transaction(async (tx) => {
      const vehicle = await vehicleFor(request.user, request.params.id, tx);
      const { rows } = await tx.query("insert into repair_proposals (vehicle_id, component, condition, severity, recommendation, created_by, created_at) values ($1, $2, $3, $4, $5, $6, $7) returning id",
        [vehicle.id, b.component, b.condition, b.severity, b.recommendation, request.user.id, now()]);
      for (const line of b.lines) await tx.query("insert into quote_lines (proposal_id, title, kind, quantity, unit_price_vnd) values ($1, $2, $3, $4, $5)", [rows[0]!.id, line.title, line.kind, line.quantity ?? 1, line.unitPriceVnd]);
      await logActivity(tx, vehicle.id, "repair", "Báo giá mới", b.component);
      return (await proposalsFor(vehicle.id, tx, rows[0]!.id))[0];
    });
    return reply.status(201).send(proposal);
  });

  app.post("/proposals/:id/decision", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["decision"], properties: { decision: { enum: ["approved", "declined"] } } } } },
    async (request: FastifyRequest<{ Params: { id: string }; Body: { decision: "approved" | "declined" } }>) =>
      db.transaction(async (tx) => {
        const { rows } = await tx.query("select vehicle_id from repair_proposals where id = $1", [request.params.id]);
        if (!rows[0]) throw notFound();
        const vehicle = await vehicleFor(request.user, rows[0].vehicle_id, tx);
        if (vehicle.owner_id !== request.user.id) throw new HttpError(403, "Chỉ chủ xe được duyệt báo giá");
        const updated = await tx.query("update repair_proposals set decision = $2, decided_at = $3 where id = $1 and decision = 'pending' returning component", [request.params.id, request.body.decision, now()]);
        if (!updated.rows[0]) throw new HttpError(409, "Báo giá đã được xử lý");
        await logActivity(tx, vehicle.id, "repair", request.body.decision === "approved" ? "Đã phê duyệt" : "Đã từ chối", updated.rows[0].component);
        return (await proposalsFor(vehicle.id, tx, request.params.id))[0];
      }));

  // --- bookings ---
  app.get("/bookings", { preHandler: authenticate }, async (request) =>
    (await db.query("select b.* from bookings b join vehicles v on v.id = b.vehicle_id where v.owner_id = $1 order by b.starts_at desc", [request.user.id])).rows.map(toBooking));

  app.post("/bookings", { preHandler: authenticate, schema: { body: { type: "object", additionalProperties: false, required: ["vehicleId", "packageId", "branchId", "startsAt"], properties: { vehicleId: uuid, packageId: text(50), branchId: text(50), startsAt: { type: "string", format: "date-time" } } } } },
    async (request: FastifyRequest<{ Body: { vehicleId: string; packageId: string; branchId: string; startsAt: string } }>, reply) => {
      const b = request.body;
      const booking = await db.transaction(async (tx) => {
        const vehicle = await vehicleFor(request.user, b.vehicleId, tx);
        if (vehicle.owner_id !== request.user.id) throw notFound();
        const pkg = packages.find((p) => p.id === b.packageId);
        if (!pkg) throw new HttpError(422, "Gói dịch vụ không tồn tại");
        const serviceClass = serviceClassOf({ vehicleType: vehicle.vehicle_type, propulsionType: vehicle.propulsion_type, carSegment: vehicle.car_segment });
        if (pkg.serviceClass !== serviceClass) throw new HttpError(422, "Gói dịch vụ không dành cho loại xe này");
        const branch = branches.find((x) => x.id === b.branchId);
        if (!branch) throw new HttpError(422, "Chi nhánh không tồn tại");
        const startsAt = new Date(b.startsAt);
        if (!isBookableSlot(startsAt, branch, now())) throw new HttpError(422, "Khung giờ không hợp lệ");
        const code = `IV-${startsAt.getUTCFullYear()}-${randomInt(100_000, 1_000_000)}`;
        const { rows } = await tx.query("insert into bookings (code, vehicle_id, package_id, branch_id, starts_at, price_vnd, created_at) values ($1, $2, $3, $4, $5, $6, $7) returning *",
          [code, vehicle.id, pkg.id, branch.id, startsAt, pkg.priceVnd, now()]);
        await logActivity(tx, vehicle.id, "maintenance", `Đã đặt lịch ${code}`, `${pkg.title} · ${branch.name}`);
        return rows[0]!;
      });
      return reply.status(201).send(toBooking(booking));
    });

  app.post("/bookings/:id/cancel", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>) =>
    db.transaction(async (tx) => {
      const { rows } = await tx.query("select b.* from bookings b join vehicles v on v.id = b.vehicle_id where b.id = $1 and v.owner_id = $2", [request.params.id, request.user.id]);
      const booking = rows[0];
      if (!booking) throw notFound();
      if (!["requested", "confirmed"].includes(booking.status) || booking.starts_at <= now()) throw new HttpError(409, "Không thể hủy lịch hẹn này");
      const updated = await tx.query("update bookings set status = 'cancelled' where id = $1 returning *", [booking.id]);
      await logActivity(tx, booking.vehicle_id, "maintenance", `Đã hủy lịch ${booking.code}`);
      return toBooking(updated.rows[0]!);
    }));

  // --- rescue ---
  function quote(vehicle: Row, body: { problem: RescueProblem; latitude?: number; longitude?: number; distanceKm?: number }) {
    const located = body.latitude !== undefined && body.longitude !== undefined;
    const towing = needsTowing(body.problem);
    const nearest = towing && located ? nearestBranch(body.latitude!, body.longitude!) : undefined;
    const distanceKm = towing ? (nearest?.roadKm ?? body.distanceKm ?? 0) : 0;
    const afterHours = isAfterHours(now());
    return { estimateVnd: rescueEstimate({ distanceKm, vehicleType: vehicle.vehicle_type, problem: body.problem, afterHours }), afterHours, distanceKm, branch: nearest?.branch ?? null };
  }

  app.post("/rescue/quote", { preHandler: authenticate, schema: { body: rescueBody } }, async (request: FastifyRequest<{ Body: { vehicleId: string; problem: RescueProblem; latitude?: number; longitude?: number; distanceKm?: number } }>) =>
    quote(await vehicleFor(request.user, request.body.vehicleId), request.body));

  app.post("/rescue/requests", { preHandler: authenticate, schema: { body: rescueBody } }, async (request: FastifyRequest<{ Body: { vehicleId: string; problem: RescueProblem; latitude?: number; longitude?: number; distanceKm?: number } }>, reply) => {
    const b = request.body;
    const created = await db.transaction(async (tx) => {
      const vehicle = await vehicleFor(request.user, b.vehicleId, tx);
      if (vehicle.owner_id !== request.user.id) throw notFound();
      const q = quote(vehicle, b);
      const { rows } = await tx.query(
        "insert into rescue_requests (vehicle_id, problem, latitude, longitude, branch_id, distance_m, after_hours, estimate_vnd, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id, status, created_at",
        [vehicle.id, b.problem, b.latitude ?? null, b.longitude ?? null, q.branch?.id ?? null, Math.round(q.distanceKm * 1000), q.afterHours, q.estimateVnd, now()]);
      await logActivity(tx, vehicle.id, "rescue", "Yêu cầu cứu hộ", q.branch ? `${b.problem} · kéo về ${q.branch.name}` : b.problem);
      return { id: rows[0]!.id, status: rows[0]!.status, createdAt: rows[0]!.created_at, ...q };
    });
    return reply.status(201).send(created);
  });

  // --- iVehicle AI ---
  /** Vehicle facts and the matching price list, so answers use real data instead of guesses. */
  async function assistantContext(vehicle: Row): Promise<string> {
    const [maintenance, proposals, activities] = await Promise.all([
      db.query("select distinct on (lower(trim(title))) * from maintenance_records where vehicle_id = $1 order by lower(trim(title)), performed_at desc", [vehicle.id]),
      proposalsFor(vehicle.id),
      db.query("select kind, title, detail, occurred_at from activities where vehicle_id = $1 order by occurred_at desc, seq desc limit 8", [vehicle.id]),
    ]);
    const today = now();
    const serviceClass = serviceClassOf({ vehicleType: vehicle.vehicle_type, propulsionType: vehicle.propulsion_type, carSegment: vehicle.car_segment });
    const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;
    const lines = [
      `THÔNG TIN XE: ${vehicle.manufacturer} ${vehicle.model} ${vehicle.model_year}, biển số ${vehicle.plate_number}, loại ${vehicle.vehicle_type}, nhiên liệu ${vehicle.propulsion_type}, ODO ${vehicle.odometer} km, bảng giá áp dụng: ${serviceClass}.`,
      "LỊCH BẢO DƯỠNG:",
      ...maintenance.rows.map((m) => {
        const daysLeft = Math.round((new Date(m.performed_at).getTime() + m.interval_days * 86_400_000 - today.getTime()) / 86_400_000);
        const kmLeft = m.odometer + m.interval_km - vehicle.odometer;
        return `- ${m.title}: làm lần cuối ở ${m.odometer} km; ${daysLeft < 0 || kmLeft < 0 ? "ĐÃ QUÁ HẠN" : `còn ${daysLeft} ngày hoặc ${kmLeft} km`}.`;
      }),
      ...(maintenance.rows.length ? [] : ["- Chưa có lịch sử bảo dưỡng."]),
      "BÁO GIÁ ĐANG CHỜ DUYỆT:",
      ...proposals.filter((p) => p.decision === "pending").map((p) => `- ${p.component} (${p.condition}): ${p.recommendation}, tổng ${vnd(p.totalVnd)}.`),
      "HOẠT ĐỘNG GẦN ĐÂY:",
      ...activities.rows.map((a) => `- ${new Date(a.occurred_at).toISOString().slice(0, 10)}: ${a.title} ${a.detail}`.trim()),
      "BẢNG GIÁ GÓI DỊCH VỤ (tham khảo, chưa kiểm tra xe):",
      ...packages.filter((p) => p.serviceClass === serviceClass).map((p) => `- ${p.title}: ${vnd(p.priceVnd)}. ${p.detail}`),
      "CỨU HỘ (TP.HCM): ô tô kéo xe 550.000 đ cho 10 km đầu, sau đó 25.000 đ/km; kích bình 200.000 đ; vá lốp 250.000 đ; mở khóa 425.000 đ. Xe máy: 75.000 đ di chuyển + vá lốp 75.000 đ / kích bình 100.000 đ; kéo 175.000 đ cho 5 km đầu, sau đó 15.000 đ/km. Phụ phí 22:00–06:00: +200.000 đ ô tô, +100.000 đ xe máy.",
      `CHI NHÁNH: ${branches.map((b) => b.name).join(", ")} (giờ mở cửa 8:00–18:00).`,
    ];
    return lines.join("\n");
  }

  app.post("/ai/chat", {
    preHandler: authenticate,
    schema: {
      body: {
        type: "object", additionalProperties: false, required: ["messages"],
        properties: {
          vehicleId: uuid,
          messages: { type: "array", minItems: 1, maxItems: 20, items: { type: "object", additionalProperties: false, required: ["role", "text"], properties: { role: { enum: ["user", "assistant"] }, text: { type: "string", minLength: 1, maxLength: 2000 } } } },
        },
      },
    },
  }, async (request: FastifyRequest<{ Body: { vehicleId?: string; messages: ChatTurn[] } }>) => {
    if (!options.ai) throw new HttpError(503, "Trợ lý AI chưa được cấu hình trên máy chủ");
    const { messages, vehicleId } = request.body;
    if (messages.at(-1)!.role !== "user") throw new HttpError(400, "Tin nhắn cuối phải là câu hỏi của bạn");
    const limit = options.aiHourlyLimit ?? 30;
    const used = (await db.query<{ n: number }>("select count(*)::int as n from ai_requests where user_id = $1 and created_at > $2", [request.user.id, new Date(now().getTime() - 3_600_000)])).rows[0]!.n;
    if (used >= limit) throw new HttpError(429, `Bạn đã hỏi ${limit} câu trong 1 giờ qua. Vui lòng thử lại sau.`);
    const vehicle = vehicleId ? await vehicleFor(request.user, vehicleId) : undefined;
    const system = vehicle ? `${assistantRules}\n\n${await assistantContext(vehicle)}` : assistantRules;
    const inputChars = messages.reduce((sum, m) => sum + m.text.length, 0);
    const audit = (ok: boolean, model?: string, inputTokens?: number, outputTokens?: number) =>
      db.query("insert into ai_requests (user_id, vehicle_id, model, input_chars, input_tokens, output_tokens, ok, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8)",
        [request.user.id, vehicle?.id ?? null, model ?? null, inputChars, inputTokens ?? null, outputTokens ?? null, ok, now()]);
    try {
      const started = Date.now();
      const reply = await options.ai(system, messages);
      request.log.info({ model: reply.model, ms: Date.now() - started }, "AI answered");
      await audit(true, reply.model, reply.inputTokens, reply.outputTokens);
      return { reply: reply.text };
    } catch (error) {
      await audit(false);
      if (error instanceof AIUnavailable) { request.log.warn({ problem: error.message }, "AI unavailable"); throw new HttpError(503, "Trợ lý AI đang quá tải. Bạn thử lại sau ít phút nhé."); }
      throw error;
    }
  });

  return app;
}
