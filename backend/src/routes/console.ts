// Garage console (/console): dispatch (staff) assigns jobs and runs the fleet; the warehouse keeper runs parts and stock; admins also manage accounts and read the audit log.
import type { FastifyRequest } from "fastify";
import { inviteStaff } from "../auth.ts";
import { sendWeb, HttpError, idParams, type GarageRole, type JobRequest, notFound, text, toBooking, toPart, toUser, toVan, toVehicle, uuid, vnd, type Ctx } from "../core.ts";

export function consoleRoutes(ctx: Ctx) {
  const { authenticate, vehicleFor, requireStaff, logActivity, proposalsFor, moveJob, vanSelect, checkTechnician, lockPart, takeStock, checkLocation, requireWarehouse, requireAdmin, audit, notify, app, db, now } = ctx;

  app.get("/staff/technicians", { preHandler: authenticate }, async (request) => {
    requireStaff(request.user);
    return (await db.query("select * from users where role = 'technician' order by display_name, email")).rows.map(toUser);
  });

  app.post("/rescue/requests/:id/assign", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["technicianId"], properties: { technicianId: uuid, note: { type: "string", maxLength: 500 } } } } },
    async (request: JobRequest<{ technicianId: string; note?: string }>) => {
      requireStaff(request.user);
      const { rows } = await db.query("select role from users where id = $1", [request.body.technicianId]);
      if (rows[0]?.role !== "technician") throw new HttpError(422, "Người được giao không phải kỹ thuật viên");
      // Reassigning is allowed until the technician sets off.
      return moveJob(request.user, request.params.id, "assigned", () => {}, { note: request.body.note, technicianId: request.body.technicianId });
    });

  /** Dispatch reviews the technician's quote: send it to the customer, or return it (work goes back to where it stood). */
  app.post("/rescue/requests/:id/quote/review", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["approve"], properties: { approve: { type: "boolean" }, note: { type: "string", maxLength: 500 } } } } },
    async (request: JobRequest<{ approve: boolean; note?: string }>) => {
      const user = request.user, { approve, note = "" } = request.body;
      requireStaff(user);
      if (!approve && !note.trim()) throw new HttpError(422, "Ghi lý do trả lại báo giá");
      const current = (await db.query("select status, (select count(*) from rescue_quotes where job_id = $1 and status = 'approved')::int as approved from rescue_requests where id = $1", [request.params.id])).rows[0];
      const to = approve ? "quote_sent" : current?.approved ? "in_progress" : "on_site";
      return moveJob(user, request.params.id, to, (job) => { if (job.status !== "quote_review") throw new HttpError(409, "Không có báo giá chờ duyệt"); }, {
        note: approve ? note : `Điều phối trả lại báo giá: ${note}`, quiet: !approve,
        before: async (tx, job) => {
          const { rows } = await tx.query("update rescue_quotes set status = $2, reviewed_by = $3, reviewed_at = $4, decision_note = $5 where job_id = $1 and status = 'proposed' returning id",
            [job.id, approve ? "sent" : "rejected", user.id, now(), approve ? "" : note]);
          if (!rows[0]) throw new HttpError(409, "Không có báo giá chờ duyệt");
        },
      });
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
      return (await proposalsFor(vehicle.id, tx, rows[0]!.id))[0]!;
    });
    notify(request.user, proposal.vehicleId, "proposal", `Báo giá mới: ${proposal.component}`);
    return reply.status(201).send(proposal);
  });

  app.post("/rescue-vehicles", { preHandler: authenticate, schema: { body: { type: "object", additionalProperties: false, required: ["name", "plateNumber"], properties: { name: text(100), plateNumber: text(20), technicianId: { ...uuid, type: ["string", "null"] } } } } },
    async (request: FastifyRequest<{ Body: { name: string; plateNumber: string; technicianId?: string | null } }>, reply) => {
      requireStaff(request.user);
      await checkTechnician(request.body.technicianId);
      const { rows } = await db.query("insert into rescue_vehicles (name, plate_number, technician_id, created_at) values ($1, $2, $3, $4) returning id",
        [request.body.name.trim(), request.body.plateNumber.trim().toUpperCase(), request.body.technicianId ?? null, now()]);
      return reply.status(201).send(toVan((await db.query(`${vanSelect} where rv.id = $1`, [rows[0]!.id])).rows[0]!));
    });

  app.patch("/rescue-vehicles/:id", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["technicianId"], properties: { technicianId: { ...uuid, type: ["string", "null"] } } } } },
    async (request: FastifyRequest<{ Params: { id: string }; Body: { technicianId: string | null } }>) => {
      requireStaff(request.user);
      await checkTechnician(request.body.technicianId);
      const { rows } = await db.query("update rescue_vehicles set technician_id = $2, latitude = null, longitude = null, located_at = null where id = $1 returning id", [request.params.id, request.body.technicianId]);
      if (!rows[0]) throw notFound();
      return toVan((await db.query(`${vanSelect} where rv.id = $1`, [rows[0].id])).rows[0]!);
    });

  app.post("/parts", { preHandler: authenticate, schema: { body: { type: "object", additionalProperties: false, required: ["sku", "name", "unitPriceVnd"], properties: { sku: text(50), name: text(100), unitPriceVnd: vnd } } } },
    async (request: FastifyRequest<{ Body: { sku: string; name: string; unitPriceVnd: number } }>, reply) => {
      requireWarehouse(request.user);
      const { rows } = await db.query("insert into parts (sku, name, unit_price_vnd, created_at) values ($1, $2, $3, $4) returning *", [request.body.sku.trim().toUpperCase(), request.body.name.trim(), request.body.unitPriceVnd, now()]);
      return reply.status(201).send(toPart(rows[0]!));
    });

  /** `to` only: goods received; `from` only: written off; both: a transfer (e.g. branch -> van). */
  app.post("/stock/movements", {
    preHandler: authenticate,
    schema: { body: { type: "object", additionalProperties: false, required: ["partId", "quantity"], anyOf: [{ required: ["from"] }, { required: ["to"] }], properties: { partId: uuid, quantity: { type: "integer", minimum: 1, maximum: 100_000 }, from: text(60), to: text(60), note: { type: "string", maxLength: 500 } } } },
  }, async (request: FastifyRequest<{ Body: { partId: string; quantity: number; from?: string; to?: string; note?: string } }>, reply) => {
    requireWarehouse(request.user);
    const { partId, quantity, from, to, note = "" } = request.body;
    if (from === to) throw new HttpError(422, "Kho đi và kho đến phải khác nhau");
    for (const location of [from, to]) if (location) await checkLocation(location);
    await db.transaction(async (tx) => {
      const part = await lockPart(tx, partId);
      const add = (location: string, delta: number, reason: string) =>
        tx.query("insert into stock_movements (part_id, location, quantity, reason, actor_id, note, occurred_at) values ($1, $2, $3, $4, $5, $6, $7)", [part.id, location, delta, reason, request.user.id, note, now()]);
      if (from) { await takeStock(tx, part, from, quantity); await add(from, -quantity, to ? "transfer" : "writeOff"); }
      if (to) await add(to, quantity, from ? "transfer" : "receive");
      if (from && !to) await audit(tx, request.user, "stock.writeOff", part.name, `${quantity} tại ${from}${note ? ` · ${note}` : ""}`);
    });
    return reply.status(201).send({ ok: true });
  });

  app.get("/stock/movements", { preHandler: authenticate }, async (request) => {
    requireWarehouse(request.user);
    const { rows } = await db.query(
      `select m.*, p.sku, p.name, u.display_name as actor_name, u.email as actor_email from stock_movements m join parts p on p.id = m.part_id left join users u on u.id = m.actor_id
       order by m.seq desc limit 200`);
    return rows.map((r) => ({ id: r.id, part: { id: r.part_id, sku: r.sku, name: r.name }, location: r.location, quantity: r.quantity, reason: r.reason, jobId: r.job_id, note: r.note, actor: r.actor_name || r.actor_email, occurredAt: r.occurred_at }));
  });

  app.get("/admin/users", { preHandler: authenticate }, async (request) => {
    requireAdmin(request.user);
    return (await db.query("select * from users where role <> 'customer' order by role, display_name, email")).rows.map(toUser);
  });

  /** Creates or re-roles a garage account and returns a fresh one-time sign-in code to hand to that person. */
  app.post("/admin/users", { preHandler: authenticate, schema: { body: { type: "object", additionalProperties: false, required: ["email", "role"], properties: { email: { type: "string", format: "email", maxLength: 200 }, displayName: { type: "string", maxLength: 100 }, role: { enum: ["staff", "warehouse", "technician", "admin"] } } } } },
    async (request: FastifyRequest<{ Body: { email: string; displayName?: string; role: GarageRole } }>, reply) => {
      requireAdmin(request.user);
      if (request.body.email.toLowerCase() === request.user.email) throw new HttpError(422, "Không tự đổi quyền của chính mình");
      const invite = await inviteStaff(db, request.body.email, request.body.displayName ?? "", request.body.role, now());
      if (!invite) throw new HttpError(409, "Email này là tài khoản khách hàng");
      await audit(db, request.user, "account.invite", invite.user.email ?? "", invite.user.role);
      return reply.status(201).send({ user: toUser(invite.user), signInCode: invite.signInCode, expiresAt: invite.expiresAt });
    });

  /** Offboarding: back to a plain customer account, no pending code, no van. */
  app.post("/admin/users/:id/revoke", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>) => {
    requireAdmin(request.user);
    if (request.params.id === request.user.id) throw new HttpError(422, "Không tự thu hồi quyền của chính mình");
    return db.transaction(async (tx) => {
      const { rows } = await tx.query("update users set role = 'customer' where id = $1 and role <> 'customer' returning *", [request.params.id]);
      if (!rows[0]) throw notFound();
      await tx.query("delete from sign_in_codes where user_id = $1", [request.params.id]);
      await tx.query("update rescue_vehicles set technician_id = null where technician_id = $1", [request.params.id]);
      await audit(tx, request.user, "account.revoke", rows[0].email ?? "");
      return toUser(rows[0]);
    });
  });

  app.get("/admin/audit", { preHandler: authenticate }, async (request) => {
    requireAdmin(request.user);
    const { rows } = await db.query("select a.*, u.display_name, u.email from audit_log a left join users u on u.id = a.actor_id order by a.seq desc limit 100");
    return rows.map((r) => ({ id: r.id, action: r.action, target: r.target, detail: r.detail, actor: r.display_name || r.email, occurredAt: r.occurred_at }));
  });

  // --- customers' vehicles and bookings, as the app records them; history, quotes and maintenance use the shared /vehicles/:id/* routes ---
  const owner = (r: Record<string, any>) => ({ id: r.owner_id, displayName: r.owner_name, email: r.owner_email });

  /** Finds vehicles by plate (separators ignored), owner email or owner name; newest first. */
  app.get("/staff/vehicles", { preHandler: authenticate, schema: { querystring: { type: "object", properties: { q: { type: "string", maxLength: 100 } } } } },
    async (request: FastifyRequest<{ Querystring: { q?: string } }>) => {
      requireStaff(request.user);
      const q = (request.query.q ?? "").trim();
      const { rows } = await db.query(
        `select v.*, u.display_name as owner_name, u.email as owner_email from vehicles v join users u on u.id = v.owner_id
         where $1 = '' or regexp_replace(v.plate_number, '[^A-Za-z0-9]', '', 'g') ilike '%' || regexp_replace($1, '[^A-Za-z0-9]', '', 'g') || '%'
           or u.email ilike '%' || $1 || '%' or u.display_name ilike '%' || $1 || '%'
         order by v.updated_at desc limit 50`, [q]);
      return rows.map((r) => ({ ...toVehicle(r), owner: owner(r) }));
    });

  /** Bookings from yesterday on (or one branch's), soonest first. */
  app.get("/staff/bookings", { preHandler: authenticate, schema: { querystring: { type: "object", properties: { branchId: text(50) } } } },
    async (request: FastifyRequest<{ Querystring: { branchId?: string } }>) => {
      requireStaff(request.user);
      const { rows } = await db.query(
        `select b.*, v.plate_number, v.manufacturer, v.model, v.owner_id, u.display_name as owner_name, u.email as owner_email
         from bookings b join vehicles v on v.id = b.vehicle_id join users u on u.id = v.owner_id
         where b.starts_at >= $1 and ($2::text is null or b.branch_id = $2) order by b.starts_at limit 300`,
        [new Date(now().getTime() - 86_400_000), request.query.branchId ?? null]);
      return rows.map((r) => ({ ...toBooking(r), vehicle: { plateNumber: r.plate_number, manufacturer: r.manufacturer, model: r.model }, owner: owner(r) }));
    });

  /** The garage confirms, completes or cancels a booking; the owner sees it in the app's activity. */
  const bookingMoves: Record<string, { from: string[]; title: string }> = {
    confirmed: { from: ["requested"], title: "Gara đã xác nhận lịch" },
    completed: { from: ["requested", "confirmed"], title: "Đã hoàn tất lịch" },
    cancelled: { from: ["requested", "confirmed"], title: "Gara đã hủy lịch" },
  };
  app.post("/staff/bookings/:id/status", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["status"], properties: { status: { enum: Object.keys(bookingMoves) }, note: { type: "string", maxLength: 500 } } } } },
    async (request: FastifyRequest<{ Params: { id: string }; Body: { status: string; note?: string } }>) => {
      requireStaff(request.user);
      const move = bookingMoves[request.body.status]!, note = request.body.note?.trim() ?? "";
      const booking = await db.transaction(async (tx) => {
        const booking = (await tx.query("select * from bookings where id = $1 for update", [request.params.id])).rows[0];
        if (!booking) throw notFound();
        if (!move.from.includes(booking.status)) throw new HttpError(409, "Lịch hẹn đã được xử lý");
        const updated = (await tx.query("update bookings set status = $2 where id = $1 returning *", [booking.id, request.body.status])).rows[0]!;
        await logActivity(tx, booking.vehicle_id, "maintenance", `${move.title} ${booking.code}`, note);
        if (request.body.status === "cancelled") await audit(tx, request.user, "booking.cancel", booking.code, note);
        return toBooking(updated);
      });
      notify(request.user, booking.vehicleId, "booking", `${move.title} ${booking.code}`);
      return booking;
    });

  app.get("/console", async (_request, reply) => sendWeb(reply, "console.html"));
}
