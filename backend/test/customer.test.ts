// Customer app (iOS): account, vehicles and records, quotes, bookings, rescue requests and tracking, iVehicle AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";
import { AIUnavailable } from "../src/ai.ts";
import { buildApp } from "../src/app.ts";
import { app, applePrivateKey, call, city, db, fieldScene, listen, login, now, readStream, sessionSecret, vnSlot } from "./helpers.ts";

test("auth: dev login, /me, bad tokens", async () => {
  const token = await login("an@example.com");
  const me = await call("GET", "/me", token);
  assert.equal(me.status, 200);
  assert.equal(me.body.email, "an@example.com");
  assert.equal(me.body.role, "customer");
  assert.equal((await call("GET", "/me")).status, 401);
  assert.equal((await call("GET", "/me", "not-a-token")).status, 401);
});

test("auth: Sign in with Apple checks signature and audience", async () => {
  const sign = (aud: string) => new SignJWT({ email: "apple@privaterelay.appleid.com" }).setProtectedHeader({ alg: "RS256" }).setIssuer("https://appleid.apple.com").setAudience(aud).setSubject("apple-user-1").setIssuedAt().setExpirationTime("5m").sign(applePrivateKey);
  const ok = await call("POST", "/auth/apple", undefined, { identityToken: await sign("com.ivehicle.customer"), displayName: "Bình" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.displayName, "Bình");
  const again = await call("POST", "/auth/apple", undefined, { identityToken: await sign("com.ivehicle.customer") });
  assert.equal(again.body.user.id, ok.body.user.id); // same Apple subject, same account
  assert.equal((await call("POST", "/auth/apple", undefined, { identityToken: await sign("com.other.app") })).status, 401);
});

test("dev login is off unless enabled", async () => {
  const locked = buildApp({ db, sessionSecret, appleBundleId: "x", allowDevLogin: false });
  assert.equal((await locked.inject({ method: "POST", url: "/auth/dev", payload: { email: "a@b.co" } })).statusCode, 404);
  assert.equal((await locked.inject({ method: "GET", url: "/health" })).json().devLogin, false);
  assert.equal((await call("GET", "/health")).body.devLogin, true);
  await locked.close();
});

test("rescue routes only heavy cases to open garages and alerts dispatch when manual routing is needed", async () => {
  const owner = await login("routing-owner@example.com");
  const car = (await call("POST", "/vehicles", owner, { ...city, plateNumber: "51R-777.88" })).body.id;
  const minor = await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "flatTire", latitude: 10.7725, longitude: 106.6980 });
  assert.deepEqual([minor.body.garageRouting, minor.body.branch], ["not_required", null]);

  const heavy = await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "towing", latitude: 10.7725, longitude: 106.6980 });
  assert.deepEqual([heavy.body.garageRouting, heavy.body.branch.id], ["selected", "q10"]);

  const afterHoursApp = buildApp({
    db, sessionSecret, appleBundleId: "x", allowDevLogin: true,
    now: () => new Date(Date.UTC(2026, 9, 14, 15, 30)),
  });
  const q10Hours = (await db.query("select weekly_hours from branch_opening_hours where branch_id = 'q10'")).rows[0]!.weekly_hours;
  try {
    await db.query("update branch_opening_hours set weekly_hours = $1::jsonb where branch_id = 'q10'", [JSON.stringify(Array.from({ length: 7 }, () => []))]);
    const afterHours = await afterHoursApp.inject({
      method: "POST", url: "/rescue/requests", headers: { authorization: `Bearer ${owner}` },
      payload: { vehicleId: car, problem: "towing", latitude: 10.7725, longitude: 106.6980 },
    });
    assert.equal(afterHours.statusCode, 201);
    assert.deepEqual([afterHours.json().garageRouting, afterHours.json().branch], ["no_open_garage", null]);
    const alerts = await db.query("select kind from dispatch_alerts where job_id = $1", [afterHours.json().id]);
    assert.equal(alerts.rows[0]?.kind, "garage_unavailable");
  } finally {
    await db.query("update branch_opening_hours set weekly_hours = $1::jsonb where branch_id = 'q10'", [JSON.stringify(q10Hours)]);
    await afterHoursApp.close();
  }
});

test("demo role changes are honored only through the dev-login endpoint", async () => {
  const first = await call("POST", "/auth/dev", undefined, { email: "switch@example.com", role: "customer" });
  assert.equal(first.status, 200);
  assert.equal(first.body.user.role, "customer");

  const switched = await call("POST", "/auth/dev", undefined, { email: "switch@example.com", role: "warehouse" });
  assert.equal(switched.status, 200);
  assert.equal(switched.body.user.role, "warehouse");
  assert.equal((await call("GET", "/me", first.body.token)).body.role, "warehouse");

  const locked = buildApp({ db, sessionSecret, appleBundleId: "x", allowDevLogin: false });
  assert.equal((await locked.inject({ method: "POST", url: "/auth/dev", payload: { email: "switch@example.com", role: "admin" } })).statusCode, 404);
  assert.equal((await call("GET", "/me", switched.body.token)).body.role, "warehouse");
  await locked.close();
});

test("browser API access uses an exact CORS origin allowlist", async () => {
  const origin = "http://127.0.0.1:8081";
  const corsApp = buildApp({ db, sessionSecret, appleBundleId: "x", allowDevLogin: false, webOrigins: [origin] });
  const allowed = await corsApp.inject({
    method: "OPTIONS",
    url: "/auth/code",
    headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" },
  });
  assert.equal(allowed.statusCode, 204);
  assert.equal(allowed.headers["access-control-allow-origin"], origin);
  assert.match(String(allowed.headers["access-control-allow-headers"]), /Content-Type/i);

  const response = await corsApp.inject({
    method: "POST",
    url: "/auth/apple",
    headers: { origin, "content-type": "application/json" },
    payload: {},
  });
  assert.equal(response.statusCode, 400);
  assert.equal(response.headers["access-control-allow-origin"], origin);

  const denied = await corsApp.inject({
    method: "OPTIONS",
    url: "/auth/code",
    headers: { origin: "https://not-allowed.example", "access-control-request-method": "POST" },
  });
  assert.equal(denied.headers["access-control-allow-origin"], undefined);
  await corsApp.close();
});

test("vehicles: create, owner isolation, ODO only forward, primary", async () => {
  const owner = await login("owner@example.com"), stranger = await login("stranger@example.com");
  const created = await call("POST", "/vehicles", owner, city);
  assert.equal(created.status, 201);
  assert.equal(created.body.plateNumber, "51A-123.45");
  assert.equal(created.body.serviceClass, "carAB");
  assert.equal(created.body.isPrimary, true);
  const id = created.body.id;

  assert.equal((await call("GET", `/vehicles/${id}/maintenance`, stranger)).status, 404);
  assert.equal((await call("PATCH", `/vehicles/${id}`, stranger, { odometer: 30_000 })).status, 404);
  assert.equal((await call("DELETE", `/vehicles/${id}`, stranger)).status, 404);
  assert.equal((await call("GET", "/vehicles", stranger)).body.length, 0);

  assert.equal((await call("PATCH", `/vehicles/${id}`, owner, { odometer: 20_000 })).status, 422);
  assert.equal((await call("PATCH", `/vehicles/${id}`, owner, { odometer: 29_000 })).body.odometer, 29_000);
  assert.equal((await call("PATCH", `/vehicles/${id}`, owner, { carSegment: "suv" })).body.serviceClass, "carSUV");

  const bike = await call("POST", "/vehicles", owner, { plateNumber: "59X1-234.56", manufacturer: "Honda", model: "Vision", modelYear: 2024, vehicleType: "motorcycle", propulsionType: "gasoline", carSegment: "cd" });
  assert.equal(bike.body.carSegment, null); // segment ignored for motorbikes
  assert.equal(bike.body.isPrimary, false);
  assert.equal((await call("PATCH", `/vehicles/${bike.body.id}`, owner, { isPrimary: true })).body.isPrimary, true);
  const list = (await call("GET", "/vehicles", owner)).body;
  assert.deepEqual(list.map((v: any) => v.isPrimary), [true, false]);

  assert.equal((await call("POST", "/vehicles", owner, { ...city, extra: 1 })).status, 400);
  assert.equal((await call("POST", "/vehicles", owner, { ...city, odometer: -1 })).status, 400);
  assert.equal((await call("DELETE", `/vehicles/${bike.body.id}`, owner)).status, 204);
});

test("maintenance adds expense and activity and bumps ODO", async () => {
  const owner = await login("m@example.com");
  const id = (await call("POST", "/vehicles", owner, city)).body.id;
  const record = await call("POST", `/vehicles/${id}/maintenance`, owner, { title: "Dầu động cơ", performedAt: now.toISOString(), odometer: 29_000, intervalDays: 180, intervalKm: 5_000, costVnd: 650_000 });
  assert.equal(record.status, 201);
  assert.equal((await call("GET", "/vehicles", owner)).body[0].odometer, 29_000);
  assert.equal((await call("GET", `/vehicles/${id}/expenses`, owner)).body[0].amountVnd, 650_000);
  assert.equal((await call("GET", `/vehicles/${id}/activities`, owner)).body[0].title, "Dầu động cơ");
  const future = new Date(now.getTime() + 3 * 86_400_000).toISOString();
  assert.equal((await call("POST", `/vehicles/${id}/maintenance`, owner, { title: "X", performedAt: future, odometer: 1, intervalDays: 1, intervalKm: 1000 })).status, 422);
});

test("repair proposals: staff quotes, owner decides once", async () => {
  const owner = await login("p@example.com"), staff = await login("garage@example.com", "staff");
  const id = (await call("POST", "/vehicles", owner, city)).body.id;
  const quote = { component: "Bộ phanh trước", condition: "Mòn", severity: "attention", recommendation: "Thay thế", lines: [{ title: "Má phanh trước chính hãng", kind: "part", unitPriceVnd: 750_000 }, { title: "Công thay má phanh", kind: "labor", unitPriceVnd: 100_000 }, { title: "VAT 8%", kind: "tax", unitPriceVnd: 68_000 }] };
  assert.equal((await call("POST", `/vehicles/${id}/proposals`, owner, quote)).status, 403);
  const created = await call("POST", `/vehicles/${id}/proposals`, staff, quote);
  assert.equal(created.status, 201);
  assert.equal(created.body.totalVnd, 918_000);
  assert.equal((await call("POST", `/proposals/${created.body.id}/decision`, staff, { decision: "approved" })).status, 403);
  const decided = await call("POST", `/proposals/${created.body.id}/decision`, owner, { decision: "approved" });
  assert.equal(decided.body.decision, "approved");
  assert.equal((await call("POST", `/proposals/${created.body.id}/decision`, owner, { decision: "declined" })).status, 409);
  assert.equal((await call("GET", `/vehicles/${id}/activities`, owner)).body[0].title, "Đã phê duyệt");
});

test("bookings: server price, class check, slot rules, no double booking, cancel", async () => {
  const owner = await login("b@example.com");
  const car = (await call("POST", "/vehicles", owner, city)).body.id;
  const ok = await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-10k", branchId: "q10", startsAt: vnSlot(15, 9) });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.priceVnd, 1_300_000);
  assert.equal(ok.body.branchName, "iVehicle Quận 10");
  assert.match(ok.body.code, /^IV-2026-\d{6}$/);
  assert.equal((await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-5k", branchId: "q7", startsAt: vnSlot(15, 9) })).status, 409);
  assert.equal((await call("POST", "/bookings", owner, { vehicleId: car, packageId: "motorbike-oil", branchId: "q10", startsAt: vnSlot(15, 10) })).status, 422);
  assert.equal((await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-5k", branchId: "q7", startsAt: vnSlot(15, 20) })).status, 422);
  assert.equal((await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-5k", branchId: "nowhere", startsAt: vnSlot(15, 10) })).status, 422);
  const cancelled = await call("POST", `/bookings/${ok.body.id}/cancel`, owner);
  assert.equal(cancelled.body.status, "cancelled");
  assert.equal((await call("POST", `/bookings/${ok.body.id}/cancel`, owner)).status, 409);
  assert.equal((await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-5k", branchId: "q7", startsAt: vnSlot(15, 9) })).status, 201); // slot free again
  assert.equal((await call("GET", "/bookings", owner)).body.length, 2);
  assert.equal((await call("GET", "/bookings", await login("other@example.com"))).body.length, 0);
});

test("rescue: towing distance from location, request is stored", async () => {
  const owner = await login("r@example.com");
  const car = (await call("POST", "/vehicles", owner, city)).body.id;
  const quoted = await call("POST", "/rescue/quote", owner, { vehicleId: car, problem: "towing", latitude: 10.7725, longitude: 106.6980 });
  assert.deepEqual([quoted.body.branch.id, quoted.body.distanceKm, quoted.body.estimateVnd, quoted.body.afterHours], ["q10", 4.3, 550_000, false]);
  const manual = await call("POST", "/rescue/quote", owner, { vehicleId: car, problem: "accident", distanceKm: 14 });
  assert.equal(manual.body.estimateVnd, 650_000);
  assert.equal((await call("POST", "/rescue/quote", owner, { vehicleId: car, problem: "flatTire", distanceKm: 40 })).body.estimateVnd, 250_000);
  const created = await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "towing", latitude: 10.7725, longitude: 106.6980 });
  assert.equal(created.status, 201);
  assert.equal(created.body.status, "requested");
  const stored = (await db.query("select distance_m, estimate_vnd, branch_id from rescue_requests where id = $1", [created.body.id])).rows[0]!;
  assert.deepEqual([stored.distance_m, stored.estimate_vnd, stored.branch_id], [4300, 550_000, "q10"]);
  assert.equal((await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "teleport" })).status, 400);
});

test("rescue tracking: own jobs only, live updates, cancel until the technician sets off, van only while coming", async () => {
  const { owner, tech, techId, job, car } = await fieldScene("cu");
  const stranger = await login("cu-stranger@example.com");
  assert.equal(job.vehicle.plateNumber, "51A-123.45");
  assert.equal((await call("GET", `/rescue/requests/${job.id}`, stranger)).status, 404);
  assert.equal((await call("GET", "/rescue/requests", owner)).body.length, 1);
  assert.equal((await call("GET", "/rescue/requests", stranger)).body.length, 0);
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, owner, { technicianId: techId })).status, 403);

  // The van's position isn't shared until the technician is on the way.
  await call("POST", "/rescue-vehicles/mine/location", tech, { latitude: 10.78, longitude: 106.7 });
  assert.equal((await call("GET", `/rescue/requests/${job.id}`, owner)).body.rescueVehicle, null);

  // Live stream: the owner gets each change to their job; a stranger gets nothing.
  const base = await listen();
  const follow = (token: string) => fetch(`${base}/rescue/stream`, { headers: { authorization: `Bearer ${token}` } });
  const [ownerStream, strangerStream] = await Promise.all([follow(owner), follow(stranger)]);
  assert.equal(ownerStream.headers.get("content-type"), "text/event-stream");
  await call("POST", `/rescue/requests/${job.id}/accept`, tech, {});
  const [seen, unseen] = await Promise.all([readStream(ownerStream, /"status":"en_route"/), readStream(strangerStream, /data:/, 300)]);
  assert.match(seen, /"status":"en_route"/);
  assert.doesNotMatch(unseen, /data:/);

  const coming = (await call("GET", `/rescue/requests/${job.id}`, owner)).body;
  assert.deepEqual(coming.rescueVehicle, { name: "Xe kéo cu", plateNumber: "51C-CU", latitude: 10.78, longitude: 106.7, locatedAt: now.toISOString() });
  assert.equal((await call("POST", `/rescue/requests/${job.id}/cancel`, owner, {})).status, 409); // technician already on the way
  const titles = (await call("GET", `/vehicles/${car}/activities`, owner)).body.map((a: any) => a.title);
  assert.ok(titles.includes("Đã điều phối kỹ thuật viên") && titles.includes("Kỹ thuật viên đang tới"));

  // The owner can add their own scene photos; others can't.
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const upload = (token: string) => app.inject({ method: "POST", url: `/rescue/requests/${job.id}/photos`, payload: jpeg, headers: { authorization: `Bearer ${token}`, "content-type": "image/jpeg" } });
  assert.equal((await upload(stranger)).statusCode, 404);
  assert.equal((await upload(owner)).json().photos.length, 1);

  // Before anyone sets off, the owner can cancel.
  const second = (await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "battery" })).body;
  assert.equal((await call("POST", `/rescue/requests/${second.id}/cancel`, stranger, {})).status, 404);
  assert.equal((await call("POST", `/rescue/requests/${second.id}/cancel`, owner, { note: "Đã tự nổ máy được" })).body.status, "cancelled");
});

test("catalogue is public and filterable", async () => {
  const all = (await call("GET", "/catalog/packages")).body;
  const bikes = (await call("GET", "/catalog/packages?serviceClass=motorbike")).body;
  assert.ok(all.length > bikes.length && bikes.every((p: any) => p.serviceClass === "motorbike"));
  assert.equal((await call("GET", "/catalog/branches")).body.length, 5);
});

test("AI chat: grounded prompt, key stays server-side, limits and outages", async () => {
  const seen: { system: string; turns: unknown[] }[] = [];
  let fail = false;
  const aiApp = buildApp({
    db, sessionSecret: "test-secret-that-is-at-least-32-characters", appleBundleId: "x", allowDevLogin: true, now: () => now, aiHourlyLimit: 2,
    ai: async (system, turns) => { if (fail) throw new AIUnavailable("all busy"); seen.push({ system, turns }); return { text: "Bạn nên thay dầu sớm.", model: "stub", inputTokens: 10, outputTokens: 5 }; },
  });
  const ask = async (token: string, payload: unknown) => { const r = await aiApp.inject({ method: "POST", url: "/ai/chat", payload: payload as any, headers: { authorization: `Bearer ${token}` } }); return { status: r.statusCode, body: r.json() }; };
  const token = (await aiApp.inject({ method: "POST", url: "/auth/dev", payload: { email: "ai@example.com" } })).json().token;
  const car = (await aiApp.inject({ method: "POST", url: "/vehicles", payload: city, headers: { authorization: `Bearer ${token}` } })).json().id;

  const ok = await ask(token, { vehicleId: car, messages: [{ role: "user", text: "Bao giờ cần bảo dưỡng?" }] });
  assert.deepEqual([ok.status, ok.body.reply], [200, "Bạn nên thay dầu sớm."]);
  assert.match(seen[0]!.system, /Honda City RS 2022/);
  assert.match(seen[0]!.system, /Bảo dưỡng cấp nhỏ \(5\.000 km\): 650\.000 đ/); // A–B price list, not another class
  assert.doesNotMatch(seen[0]!.system, /Thay nhớt/);
  assert.match(seen[0]!.system, /bảng giá áp dụng: Ô tô hạng A–B/); // readable name, not the internal id "carAB"
  assert.equal((await ask(token, { messages: [{ role: "assistant", text: "Chào" }] })).status, 400);
  assert.equal((await ask(await login("nosy@example.com"), { vehicleId: car, messages: [{ role: "user", text: "?" }] })).status, 404);

  fail = true;
  const busy = await ask(token, { messages: [{ role: "user", text: "Còn đó không?" }] });
  assert.equal(busy.status, 503);
  assert.match(busy.body.error, /quá tải/);
  assert.equal((await ask(token, { messages: [{ role: "user", text: "?" }] })).status, 429); // 2 per hour, failures count
  const audit = (await db.query("select ok, model, input_tokens from ai_requests order by created_at, ok desc")).rows;
  assert.deepEqual(audit.map((r) => r.ok), [true, false]);
  assert.equal(JSON.stringify(audit).includes("Bao giờ"), false); // content not stored
  await aiApp.close();
});

test("AI chat without a key says it isn't configured", async () => {
  const token = await login("nokey@example.com");
  assert.equal((await call("POST", "/ai/chat", token, { messages: [{ role: "user", text: "Hi" }] })).status, 503);
});

test("account: rename, then delete removes all of the user's data", async () => {
  const token = await login("leaving@example.com");
  assert.equal((await call("PATCH", "/me", token, { displayName: "  Ngọc Anh  " })).body.displayName, "Ngọc Anh");
  const car = (await call("POST", "/vehicles", token, city)).body.id;
  await call("POST", "/bookings", token, { vehicleId: car, packageId: "carAB-5k", branchId: "q7", startsAt: vnSlot(16, 9) });
  assert.equal((await call("DELETE", "/me", token)).status, 204);
  assert.equal((await call("GET", "/me", token)).status, 401); // the token no longer maps to an account
  for (const table of ["vehicles", "bookings", "activities"]) {
    const { rows } = await db.query(`select count(*)::int as n from ${table} t ${table === "vehicles" ? "where t.id = $1" : "where t.vehicle_id = $1"}`, [car]);
    assert.equal(rows[0]!.n, 0, table);
  }
  const again = await login("leaving@example.com"); // same email can sign up fresh
  assert.equal((await call("GET", "/vehicles", again)).body.length, 0);
});

test("review: only the owner, only once, only after the job is completed", async () => {
  const { owner, tech, dispatch, job } = await fieldScene("review");
  const review = (token: string, body: unknown) => call("POST", `/rescue/requests/${job.id}/review`, token, body);
  assert.equal((await review(owner, { stars: 5 })).status, 409, "not completed yet");
  await db.query("update rescue_requests set status = 'completed' where id = $1", [job.id]); // shortcut: the full field workflow is covered in field.test.ts
  assert.equal((await review(owner, { stars: 0 })).status, 400);
  assert.equal((await review(owner, { stars: 6 })).status, 400);
  assert.equal((await review(tech, { stars: 1 })).status, 403);
  assert.equal((await review(dispatch, { stars: 1 })).status, 403);
  assert.equal((await review(await login("review-stranger@example.com"), { stars: 1 })).status, 404);
  const done = await review(owner, { stars: 4, comment: "  Tới nhanh, thay ắc quy gọn  " });
  assert.equal(done.status, 200);
  assert.deepEqual([done.body.review.stars, done.body.review.comment], [4, "Tới nhanh, thay ắc quy gọn"]);
  assert.equal((await review(owner, { stars: 1 })).status, 409, "once per job");
  assert.equal((await call("GET", `/rescue/requests/${job.id}`, dispatch)).body.review.stars, 4);
});

test("rescue activities name the problem in Vietnamese, not by its code", async () => {
  const { owner, car } = await fieldScene("activity-title"); // fieldScene files a battery job and assigns it
  const details = (await call("GET", `/vehicles/${car}/activities`, owner)).body.filter((a: any) => a.kind === "rescue").map((a: any) => a.detail);
  assert.ok(details.length >= 2);
  assert.ok(details.every((d: string) => !/\bbattery\b/.test(d)), details.join(" | "));
  assert.ok(details.some((d: string) => d.startsWith("Ắc quy")));
});
