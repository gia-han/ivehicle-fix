// Customer workspace: vehicles and their records, repair quote decisions, bookings, requesting rescue, iVehicle AI.
import { randomInt } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { AIUnavailable, assistantRules, type ChatTurn } from "../ai.ts";
import type { Queryable, Row } from "../db.ts";
import { isAfterHours, isBookableSlot, nearestOpenBranch, needsTowing, packages, rescueEstimate, rescueProblemTitle, type RescueProblem, serviceClassOf, serviceClassTitle } from "../catalog.ts";
import { getBranch, listBranches } from "../branchHours.ts";
import { HttpError, idParams, isStaff, type JobRequest, notFound, rescueBody, text, toBooking, toMaintenance, toVehicle, type User, uuid, vnd, type Ctx } from "../core.ts";

export function customerRoutes(ctx: Ctx) {
  const { authenticate, vehicleFor, logActivity, proposalsFor, jobRow, jobJSON, jobChanged, notify, moveJob, audit, raiseAlert, app, options, db, now } = ctx;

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
    notify(request.user, record.vehicle_id, "maintenance", `Sổ bảo dưỡng: ${record.title}`);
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



  app.get("/vehicles/:id/proposals", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>) => {
    await vehicleFor(request.user, request.params.id);
    return proposalsFor(request.params.id);
  });

  app.post("/proposals/:id/decision", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["decision"], properties: { decision: { enum: ["approved", "declined"] } } } } },
    async (request: FastifyRequest<{ Params: { id: string }; Body: { decision: "approved" | "declined" } }>) => {
      const proposal = await db.transaction(async (tx) => {
        const { rows } = await tx.query("select vehicle_id from repair_proposals where id = $1", [request.params.id]);
        if (!rows[0]) throw notFound();
        const vehicle = await vehicleFor(request.user, rows[0].vehicle_id, tx);
        if (vehicle.owner_id !== request.user.id) throw new HttpError(403, "Chỉ chủ xe được duyệt báo giá");
        const updated = await tx.query("update repair_proposals set decision = $2, decided_at = $3 where id = $1 and decision = 'pending' returning component", [request.params.id, request.body.decision, now()]);
        if (!updated.rows[0]) throw new HttpError(409, "Báo giá đã được xử lý");
        await logActivity(tx, vehicle.id, "repair", request.body.decision === "approved" ? "Đã phê duyệt" : "Đã từ chối", updated.rows[0].component);
        return (await proposalsFor(vehicle.id, tx, request.params.id))[0]!;
      });
      notify(request.user, proposal.vehicleId, "proposal", `Khách ${request.body.decision === "approved" ? "đã duyệt" : "từ chối"} báo giá: ${proposal.component}`);
      return proposal;
    });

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
        const branch = await getBranch(tx, b.branchId, now());
        if (!branch) throw new HttpError(422, "Chi nhánh không tồn tại");
        const startsAt = new Date(b.startsAt);
        if (!isBookableSlot(startsAt, branch, now())) throw new HttpError(422, "Khung giờ không hợp lệ");
        const code = `IV-${startsAt.getUTCFullYear()}-${randomInt(100_000, 1_000_000)}`;
        const { rows } = await tx.query("insert into bookings (code, vehicle_id, package_id, branch_id, starts_at, price_vnd, created_at) values ($1, $2, $3, $4, $5, $6, $7) returning *",
          [code, vehicle.id, pkg.id, branch.id, startsAt, pkg.priceVnd, now()]);
        await logActivity(tx, vehicle.id, "maintenance", `Đã đặt lịch ${code}`, `${pkg.title} · ${branch.name}`);
        return rows[0]!;
      });
      notify(request.user, booking.vehicle_id, "booking", `Lịch hẹn mới ${booking.code}`);
      return reply.status(201).send(toBooking(booking));
    });

  app.post("/bookings/:id/cancel", { preHandler: authenticate, schema: { params: idParams } }, async (request: FastifyRequest<{ Params: { id: string } }>) => {
    const booking = await db.transaction(async (tx) => {
      const { rows } = await tx.query("select b.* from bookings b join vehicles v on v.id = b.vehicle_id where b.id = $1 and v.owner_id = $2", [request.params.id, request.user.id]);
      const booking = rows[0];
      if (!booking) throw notFound();
      if (!["requested", "confirmed"].includes(booking.status) || booking.starts_at <= now()) throw new HttpError(409, "Không thể hủy lịch hẹn này");
      const updated = await tx.query("update bookings set status = 'cancelled' where id = $1 returning *", [booking.id]);
      await logActivity(tx, booking.vehicle_id, "maintenance", `Đã hủy lịch ${booking.code}`);
      return toBooking(updated.rows[0]!);
    });
    notify(request.user, booking.vehicleId, "booking", `Khách đã hủy lịch ${booking.code}`);
    return booking;
  });

  // --- rescue ---
  async function quote(queryable: Queryable, vehicle: Row, body: { problem: RescueProblem; latitude?: number; longitude?: number; distanceKm?: number }) {
    const requestedAt = now();
    const located = body.latitude !== undefined && body.longitude !== undefined;
    const towing = needsTowing(body.problem);
    const availableBranches = towing && located ? await listBranches(queryable, requestedAt) : [];
    const nearest = towing && located ? nearestOpenBranch(body.latitude!, body.longitude!, requestedAt, availableBranches) : undefined;
    const distanceKm = towing ? (nearest?.roadKm ?? body.distanceKm ?? 0) : 0;
    const afterHours = isAfterHours(requestedAt);
    const garageRouting = !towing ? "not_required" : !located ? "location_missing" : !nearest ? "no_open_garage" : "selected";
    return { estimateVnd: rescueEstimate({ distanceKm, vehicleType: vehicle.vehicle_type, problem: body.problem, afterHours }), afterHours, distanceKm, branch: nearest?.branch ?? null, garageRouting };
  }

  app.post("/rescue/quote", { preHandler: authenticate, schema: { body: rescueBody } }, async (request: FastifyRequest<{ Body: { vehicleId: string; problem: RescueProblem; latitude?: number; longitude?: number; distanceKm?: number } }>) =>
    quote(db, await vehicleFor(request.user, request.body.vehicleId), request.body));

  app.post("/rescue/requests", { preHandler: authenticate, schema: { body: rescueBody } }, async (request: FastifyRequest<{ Body: { vehicleId: string; problem: RescueProblem; latitude?: number; longitude?: number; distanceKm?: number } }>, reply) => {
    const b = request.body;
    const created = await db.transaction(async (tx) => {
      const vehicle = await vehicleFor(request.user, b.vehicleId, tx);
      if (vehicle.owner_id !== request.user.id) throw notFound();
      const q = await quote(tx, vehicle, b);
      const { rows } = await tx.query(
        "insert into rescue_requests (vehicle_id, problem, latitude, longitude, branch_id, distance_m, after_hours, estimate_vnd, created_at, updated_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) returning id, status, created_at",
        [vehicle.id, b.problem, b.latitude ?? null, b.longitude ?? null, q.branch?.id ?? null, Math.round(q.distanceKm * 1000), q.afterHours, q.estimateVnd, now()]);
      await tx.query("insert into rescue_events (job_id, status, actor_id, occurred_at) values ($1, 'requested', $2, $3)", [rows[0]!.id, request.user.id, now()]);
      const detail = q.branch ? `${rescueProblemTitle[b.problem]} · kéo về ${q.branch.name}`
        : q.garageRouting === "no_open_garage" ? `${rescueProblemTitle[b.problem]} · không có gara mở cửa gần vị trí`
          : rescueProblemTitle[b.problem];
      await logActivity(tx, vehicle.id, "rescue", "Yêu cầu cứu hộ", detail);
      return jobJSON(await jobRow(request.user, rows[0]!.id, tx), request.user, tx);
    });
    jobChanged.emit("job", created.id);
    if (created.garageRouting === "location_missing" || created.garageRouting === "no_open_garage") {
      const reason = created.garageRouting === "no_open_garage" ? "không có gara đang mở gần vị trí" : "chưa có GPS khách hàng";
      await raiseAlert({ key: `garage_unavailable:${created.id}`, kind: "garage_unavailable", jobId: created.id, text: `${created.vehicle.plateNumber}: yêu cầu cần kéo xe nhưng ${reason}; cần điều phối xử lý thủ công` });
    }
    // Không có kỹ thuật viên nào trong ca: báo người trực ngay, không chờ đủ mốc "chưa được gán". Khách không thấy gì khác.
    const onShift = (await db.query("select 1 from users where role = 'technician' and on_duty_since is not null limit 1")).rows.length;
    if (!onShift) await raiseAlert({ key: `no_technician:${created.id}`, kind: "no_technician", jobId: created.id, text: `${created.vehicle.plateNumber}: có yêu cầu cứu hộ mới nhưng không có kỹ thuật viên nào trong ca` });
    return reply.status(201).send(created);
  });

  // --- rescue: the customer approves the quote dispatch sent, and accepts the finished work. Dispatch may do either on the customer's behalf
  // (by phone), with a note, and it is audited. ---
  const decisionBody = { type: "object", additionalProperties: false, required: ["approve"], properties: { approve: { type: "boolean" }, note: { type: "string", maxLength: 500 } } } as const;
  const ownerOrDispatch = (user: User, note: string) => (job: Row) => {
    if (isStaff(user)) { if (!note.trim()) throw new HttpError(422, "Ghi căn cứ khi quyết định thay khách (ví dụ: khách đồng ý qua điện thoại)"); return; }
    if (job.owner_id !== user.id) throw new HttpError(403, "Chỉ chủ xe");
  };

  app.post("/rescue/requests/:id/quote/decision", { preHandler: authenticate, schema: { params: idParams, body: decisionBody } },
    async (request: JobRequest<{ approve: boolean; note?: string }>) => {
      const user = request.user, { approve, note = "" } = request.body;
      const current = (await db.query("select (select count(*) from rescue_quotes where job_id = $1 and status = 'approved')::int as approved", [request.params.id])).rows[0];
      const to = approve ? "in_progress" : current?.approved ? "in_progress" : "on_site";
      const job = await moveJob(user, request.params.id, to, ownerOrDispatch(user, note), {
        note: approve ? (note || "Khách đồng ý báo giá") : `Khách từ chối báo giá${note ? `: ${note}` : ""}`,
        before: async (tx, job) => {
          if (job.status !== "quote_sent") throw new HttpError(409, "Không có báo giá chờ khách duyệt");
          if (approve) await tx.query("update rescue_quotes set status = 'superseded' where job_id = $1 and status = 'approved'", [job.id]);
          await tx.query("update rescue_quotes set status = $2, decided_by = $3, decided_at = $4, decision_note = $5 where job_id = $1 and status = 'sent'", [job.id, approve ? "approved" : "rejected", user.id, now(), note]);
        },
      });
      if (isStaff(user)) await audit(db, user, approve ? "quote.approve_on_behalf" : "quote.reject_on_behalf", job.vehicle.plateNumber, note);
      return job;
    });

  app.post("/rescue/requests/:id/acceptance", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["accept"], properties: { accept: { type: "boolean" }, note: { type: "string", maxLength: 500 } } } } },
    async (request: JobRequest<{ accept: boolean; note?: string }>) => {
      const user = request.user, { accept, note = "" } = request.body;
      if (!accept && !note.trim()) throw new HttpError(422, "Cho biết vấn đề còn lại");
      const job = await moveJob(user, request.params.id, accept ? "completed" : "in_progress", ownerOrDispatch(user, note), {
        note: accept ? (note || "Khách nghiệm thu") : `Khách báo chưa ổn: ${note}`,
        before: async (_tx, job) => { if (job.status !== "awaiting_acceptance") throw new HttpError(409, "Việc chưa chờ nghiệm thu"); },
      });
      if (isStaff(user)) await audit(db, user, accept ? "acceptance.accept_on_behalf" : "acceptance.reject_on_behalf", job.vehicle.plateNumber, note);
      return job;
    });

  /** The owner rates a finished job once; dispatch can't rate on their behalf. */
  app.post("/rescue/requests/:id/review", { preHandler: authenticate, schema: { params: idParams, body: { type: "object", additionalProperties: false, required: ["stars"], properties: { stars: { type: "integer", minimum: 1, maximum: 5 }, comment: { type: "string", maxLength: 500 } } } } },
    async (request: JobRequest<{ stars: number; comment?: string }>) => {
      const user = request.user, { stars, comment = "" } = request.body;
      const job = await jobRow(user, request.params.id);
      if (job.owner_id !== user.id) throw new HttpError(403, "Chỉ chủ xe được đánh giá");
      if (job.status !== "completed") throw new HttpError(409, "Chỉ đánh giá sau khi nghiệm thu xong");
      const { rows } = await db.query("insert into rescue_reviews (job_id, stars, comment, created_at) values ($1, $2, $3, $4) on conflict (job_id) do nothing returning job_id", [job.id, stars, comment.trim(), now()]);
      if (!rows.length) throw new HttpError(409, "Ca này đã được đánh giá");
      jobChanged.emit("job", job.id);
      return jobJSON(job, user);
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
    const branchSchedules = await listBranches(db, today);
    const serviceClass = serviceClassOf({ vehicleType: vehicle.vehicle_type, propulsionType: vehicle.propulsion_type, carSegment: vehicle.car_segment });
    const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;
    const lines = [
      `THÔNG TIN XE: ${vehicle.manufacturer} ${vehicle.model} ${vehicle.model_year}, biển số ${vehicle.plate_number}, nhiên liệu ${vehicle.propulsion_type}, ODO ${vehicle.odometer} km, bảng giá áp dụng: ${serviceClassTitle[serviceClass]}.`,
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
      `CHI NHÁNH / GIỜ HÔM NAY: ${branchSchedules.map((branch) => `${branch.name}: ${branch.hoursLabel}`).join("; ")}.`,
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

}
