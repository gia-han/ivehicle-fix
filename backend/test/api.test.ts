import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { AIUnavailable } from "../src/ai.ts";
import { buildApp } from "../src/app.ts";
import { connect, migrate, type Db } from "../src/db.ts";

// Wednesday 14/10/2026 09:30 in Vietnam (UTC+7).
const now = new Date(Date.UTC(2026, 9, 14, 2, 30));
const vnSlot = (day: number, hour: number) => new Date(Date.UTC(2026, 9, day, hour - 7)).toISOString();

let db: Db;
let app: ReturnType<typeof buildApp>;
let applePrivateKey: CryptoKey;

before(async () => {
  db = await connect("pglite:memory");
  await migrate(db);
  await migrate(db); // idempotent
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  applePrivateKey = privateKey;
  app = buildApp({ db, sessionSecret: "test-secret-that-is-at-least-32-characters", appleBundleId: "com.ivehicle.customer", allowDevLogin: true, appleKeys: async () => publicKey, now: () => now });
});
after(async () => { await app.close(); await db.close(); });

async function call(method: string, url: string, token?: string, payload?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: payload as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.statusCode, body: res.body ? res.json() : undefined };
}
async function login(email: string, role?: "staff") { return (await call("POST", "/auth/dev", undefined, { email, role })).body.token as string; }
const city = { plateNumber: "51a-123.45", manufacturer: "Honda", model: "City RS", modelYear: 2022, vehicleType: "car", propulsionType: "gasoline", carSegment: "ab", odometer: 28_450 };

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
  const locked = buildApp({ db, sessionSecret: "test-secret-that-is-at-least-32-characters", appleBundleId: "x", allowDevLogin: false });
  assert.equal((await locked.inject({ method: "POST", url: "/auth/dev", payload: { email: "a@b.co" } })).statusCode, 404);
  await locked.close();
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
  assert.equal((await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-5k", branchId: "q10", startsAt: vnSlot(15, 19) })).status, 422);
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
