// Dispatch and admin console (/console): assigning jobs, fleet, parts and stock ledger, garage accounts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { app, call, city, db, fieldScene, listen, login, now, readStream, vnSlot } from "./helpers.ts";

test("admin persists and validates each branch's weekly opening hours", async () => {
  const admin = await login("hours-admin@example.com", "admin");
  const staff = await login("hours-staff@example.com", "staff");
  const q7 = (await call("GET", "/catalog/branches")).body.find((branch: any) => branch.id === "q7");
  const closedWeek = Array.from({ length: 7 }, () => []);
  const path = "/admin/branches/q7/hours";
  assert.equal((await call("PUT", path, staff, { weeklyHours: closedWeek })).status, 403);
  assert.equal((await call("PUT", path, admin, { weeklyHours: [[[480, 600], [540, 720]], ...closedWeek.slice(1)] })).status, 422);
  const overnightOverlap: [number, number][][] = Array.from({ length: 7 }, () => []);
  overnightOverlap[3] = [[1320, 360]];
  overnightOverlap[4] = [[300, 600]];
  assert.equal((await call("PUT", path, admin, { weeklyHours: overnightOverlap })).status, 422);
  try {
    const updated = await call("PUT", path, admin, { weeklyHours: closedWeek });
    assert.equal(updated.status, 200);
    assert.deepEqual(updated.body.weeklyHours, closedWeek);
    assert.equal(updated.body.hoursLabel, "Đóng cửa");
    const listed = (await call("GET", "/catalog/branches")).body.find((branch: any) => branch.id === "q7");
    assert.deepEqual(listed.weeklyHours, closedWeek);
  } finally {
    assert.equal((await call("PUT", path, admin, { weeklyHours: q7.weeklyHours })).status, 200);
  }
});

test("dispatch: sees every job, assigns only to technicians, reassigns until departure, cancels open jobs", async () => {
  const owner = await login("c1-owner@example.com"), dispatch = await login("c1-dispatch@example.com", "staff");
  const tech = await login("c1-tech@example.com", "technician");
  const van = (await call("POST", "/rescue-vehicles", dispatch, { name: "Xe C1", plateNumber: "51C-C1" })).body;
  const car = (await call("POST", "/vehicles", owner, city)).body.id;
  const job = (await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "towing", latitude: 10.7725, longitude: 106.6980 })).body;
  assert.equal((await call("GET", "/rescue/requests?status=requested", dispatch)).body.some((j: any) => j.id === job.id), true);

  const techs = (await call("GET", "/staff/technicians", dispatch)).body;
  const techId = techs.find((t: any) => t.email === "c1-tech@example.com").id;
  assert.equal((await call("GET", "/staff/technicians", owner)).status, 403);
  assert.equal((await call("GET", "/staff/technicians", tech)).status, 403);
  const ownerId = (await call("GET", "/me", owner)).body.id;
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: ownerId })).status, 422);
  const offShift = await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: techId });
  assert.deepEqual([offShift.status, offShift.body.error], [409, "Kỹ thuật viên này đang hết ca"]);
  assert.deepEqual((await call("GET", `/rescue/requests/${job.id}/candidates`, dispatch)).body, []);
  await call("POST", "/duty/start", tech, { vehicleId: van.id });
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: techId, note: "Xe kéo Q10" })).body.status, "assigned");
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: techId })).body.status, "assigned"); // reassign is fine
  await call("POST", `/rescue/requests/${job.id}/accept`, tech, {});
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: techId })).status, 409); // already on the way
  const cancelled = (await call("POST", `/rescue/requests/${job.id}/cancel`, dispatch, { note: "Khách hủy qua điện thoại" })).body;
  assert.equal(cancelled.status, "cancelled");
  assert.equal((await call("POST", `/rescue/requests/${job.id}/cancel`, dispatch, {})).status, 409); // finished jobs stay finished
});

test("fleet: dispatch adds vans; technicians pick one when their shift starts", async () => {
  const dispatch = await login("c2-dispatch@example.com", "staff"), owner = await login("c2-owner@example.com");
  assert.equal((await call("POST", "/rescue-vehicles", owner, { name: "Xe kéo 01", plateNumber: "51C-000.01" })).status, 403);
  assert.equal((await call("POST", "/rescue-vehicles", dispatch, { name: "Xe kéo 01", plateNumber: "51C-000.01", technicianId: null })).status, 400); // no fixed driver any more
  const van = (await call("POST", "/rescue-vehicles", dispatch, { name: "Xe kéo 01", plateNumber: "51c-000.01" })).body;
  assert.deepEqual([van.plateNumber, van.technicianId], ["51C-000.01", null]);
  assert.equal((await call("POST", "/rescue-vehicles", dispatch, { name: "Xe kéo 01b", plateNumber: "51C-000.01" })).status, 409); // plate already used
  assert.equal((await call("GET", "/rescue-vehicles", owner)).status, 403);
  assert.equal((await call("GET", "/rescue-vehicles", dispatch)).body.some((v: any) => v.id === van.id), true);
});

test("assign: only technicians on shift, least busy then nearest first, never two open jobs at once", async () => {
  const dispatch = await login("c5-dispatch@example.com", "staff"), other = await login("c5-dispatch2@example.com", "staff"), owner = await login("c5-owner@example.com");
  const shift = async (name: string, lat: number | null) => {
    const token = await login(`c5-${name}@example.com`, "technician");
    const van = (await call("POST", "/rescue-vehicles", dispatch, { name: `Xe ${name}`, plateNumber: `51C-C5${name}` })).body;
    await call("POST", "/duty/start", token, { vehicleId: van.id });
    if (lat != null) await call("POST", "/rescue-vehicles/mine/location", token, { latitude: lat, longitude: 106.69 });
    return { token, id: (await call("GET", "/me", token)).body.id as string };
  };
  const far = await shift("far", 10.9), near = await shift("near", 10.78), unknown = await shift("unknown", null);
  await login("c5-off@example.com", "technician"); // never starts a shift
  const request = async () => {
    const car = (await call("POST", "/vehicles", owner, { ...city, plateNumber: `51A-${Math.random().toString().slice(2, 7)}` })).body.id;
    return (await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "battery", latitude: 10.77, longitude: 106.69 })).body.id as string;
  };
  const first = await request(), second = await request();
  const mine = new Set([far.id, near.id, unknown.id]); // other tests' technicians may be on shift too
  const candidates = (await call("GET", `/rescue/requests/${first}/candidates`, dispatch)).body.filter((c: any) => mine.has(c.id));
  assert.deepEqual(candidates.map((c: any) => c.id), [near.id, far.id, unknown.id]); // nearest first, unknown position last
  assert.equal(candidates[0].distanceKm, 1.1);
  assert.deepEqual(candidates.map((c: any) => c.locationStale), [false, false, true]); // no position at all counts as stale
  await db.query("update rescue_vehicles set located_at = located_at - interval '16 minutes' where technician_id = $1", [near.id]);
  assert.equal((await call("GET", `/rescue/requests/${first}/candidates`, dispatch)).body.find((c: any) => c.id === near.id).locationStale, true);
  assert.equal((await call("GET", `/rescue/requests/${first}/candidates`, owner)).status, 403);

  // Two dispatchers give two different jobs to the same technician at the same moment: exactly one wins.
  const raced = await Promise.all([call("POST", `/rescue/requests/${first}/assign`, dispatch, { technicianId: near.id }), call("POST", `/rescue/requests/${second}/assign`, other, { technicianId: near.id })]);
  assert.deepEqual(raced.map((r) => r.status).sort(), [200, 409]);
  assert.match(raced.find((r) => r.status === 409)!.body.error, /^Kỹ thuật viên này đang có việc khác/);
  const busyOn = raced[0]!.status === 200 ? first : second, freeJob = busyOn === first ? second : first;
  assert.equal((await call("POST", `/rescue/requests/${busyOn}/assign`, dispatch, { technicianId: near.id })).status, 200); // re-assigning the same job is fine
  const ranked = (await call("GET", `/rescue/requests/${freeJob}/candidates`, dispatch)).body.filter((c: any) => mine.has(c.id));
  assert.deepEqual(ranked.map((c: any) => [c.id, c.openJobs]), [[far.id, 0], [unknown.id, 0], [near.id, 1]]); // the busy one sinks
});

test("stock ledger: receive, transfer, write off, never below zero, every change logged", async () => {
  const { dispatch, tech, keeper, van } = await fieldScene("c3");
  assert.equal((await call("POST", "/parts", dispatch, { sku: "x", name: "x", unitPriceVnd: 1 })).status, 403); // dispatch reads stock, the warehouse changes it
  const battery = (await call("POST", "/parts", keeper, { sku: "bat-45ah", name: "Ắc quy 45Ah", unitPriceVnd: 1_500_000 })).body;
  assert.equal(battery.sku, "BAT-45AH");
  assert.equal((await call("POST", "/parts", tech, { sku: "x", name: "x", unitPriceVnd: 1 })).status, 403);
  assert.equal((await call("POST", "/stock/movements", keeper, { partId: battery.id, quantity: 5, to: "branch:q10" })).status, 201);
  assert.equal((await call("POST", "/stock/movements", keeper, { partId: battery.id, quantity: 6, from: "branch:q10", to: `van:${van.id}` })).status, 409);
  assert.equal((await call("POST", "/stock/movements", keeper, { partId: battery.id, quantity: 1, to: "branch:nowhere" })).status, 422);
  assert.equal((await call("POST", "/stock/movements", keeper, { partId: battery.id, quantity: 2 })).status, 400); // needs from or to
  assert.equal((await call("POST", "/stock/movements", tech, { partId: battery.id, quantity: 1, to: "branch:q10" })).status, 403);
  assert.equal((await call("POST", "/stock/movements", keeper, { partId: battery.id, quantity: 2, from: "branch:q10", to: `van:${van.id}` })).status, 201);
  assert.equal((await call("POST", "/stock/movements", keeper, { partId: battery.id, quantity: 1, from: "branch:q10", note: "Vỡ vỏ" })).status, 201);
  const stock = (await call("GET", "/stock", keeper)).body;
  assert.deepEqual(stock.map((s: any) => [s.location, s.onHand]), [["branch:q10", 2], [`van:${van.id}`, 2]]);
  assert.deepEqual((await call("GET", `/stock?location=branch:q10`, keeper)).body.map((s: any) => s.onHand), [2]);
  assert.deepEqual((await call("GET", "/stock/movements", keeper)).body.map((m: any) => m.reason), ["writeOff", "transfer", "transfer", "receive"]);
  assert.equal((await call("GET", "/stock/movements", tech)).status, 403);
  assert.equal((await call("GET", "/rescue-vehicles", keeper)).body.length > 0, true); // vans are stock locations
  assert.equal((await call("GET", "/rescue/requests", keeper)).body.length, 0); // but jobs are dispatch's
});

test("rescue stock automatically categorizes items and creates unique prefixed SKUs and QR payloads", async () => {
  const keeper = await login("inventory-auto-keeper@example.com", "warehouse");
  const first = await call("POST", "/parts", keeper, { name: "Bộ vá lốp không săm", unitPriceVnd: 180_000 });
  const second = await call("POST", "/parts", keeper, { name: "Bộ vá lốp không săm", unitPriceVnd: 180_000 });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.match(first.body.sku, /^TIR-[A-F0-9]{8}$/);
  assert.notEqual(first.body.sku, second.body.sku);
  assert.deepEqual([first.body.category, first.body.categoryLabel, first.body.icon], ["tire", "Lốp & vá nhanh", "🛞"]);
  assert.equal(first.body.qrValue, `ivehicle://inventory/${first.body.sku}`);
  assert.equal((await call("POST", "/parts", keeper, { name: "Vật tư không rõ nhóm", unitPriceVnd: 1, sku: first.body.sku })).status, 409);
});

test("garage accounts: admin invites with a one-time sign-in code, and can revoke", async () => {
  const admin = await login("boss@example.com", "admin"), staff = await login("desk@example.com", "staff");
  const customer = await login("buyer@example.com");
  assert.equal((await call("POST", "/admin/users", staff, { email: "new-tech@example.com", role: "technician" })).status, 403);
  assert.equal((await call("POST", "/admin/users", admin, { email: "buyer@example.com", role: "technician" })).status, 409); // can't take over a customer
  const invite = (await call("POST", "/admin/users", admin, { email: "New-Tech@example.com", displayName: "Huy", role: "technician" })).body;
  assert.match(invite.signInCode, /^[A-Z2-9]{10}$/);
  assert.equal(invite.user.role, "technician");

  const signIn = (code: string) => call("POST", "/auth/code", undefined, { email: "new-tech@example.com", code });
  assert.equal((await signIn("WRONGCODE2")).status, 401);
  const session = await signIn(invite.signInCode.toLowerCase().replace(/(.{5})/, "$1-")); // typed loosely
  assert.deepEqual([session.status, session.body.user.displayName], [200, "Huy"]);
  assert.equal((await signIn(invite.signInCode)).status, 401); // single use

  // Five wrong tries burn a code, even the right one after that.
  const retry = (await call("POST", "/admin/users", admin, { email: "new-tech@example.com", role: "technician" })).body.signInCode;
  for (let i = 0; i < 5; i++) await signIn("WRONGCODE2");
  assert.equal((await signIn(retry)).status, 401);

  const techToken = session.body.token as string, techId = session.body.user.id as string;
  assert.ok((await call("GET", "/admin/users", admin)).body.some((u: any) => u.id === techId));
  assert.equal((await call("POST", `/admin/users/${(await call("GET", "/me", admin)).body.id}/revoke`, admin)).status, 422);
  assert.equal((await call("POST", `/admin/users/${techId}/revoke`, admin)).body.role, "customer");
  assert.equal((await call("GET", "/stock", techToken)).status, 403); // the old session no longer has technician rights
  assert.equal((await call("GET", "/admin/users", customer)).status, 403);

  const keeper = (await call("POST", "/admin/users", admin, { email: "kho@example.com", role: "warehouse" })).body.user;
  assert.equal(keeper.role, "warehouse");
  const log = (await call("GET", "/admin/audit", admin)).body;
  assert.deepEqual(log.slice(0, 2).map((e: any) => [e.action, e.target]), [["account.invite", "kho@example.com"], ["account.revoke", "new-tech@example.com"]]);
  assert.equal((await call("GET", "/admin/audit", staff)).status, 403);
});

test("customers' data from the app: dispatch finds vehicles, reads their history, manages bookings", async () => {
  const owner = await login("c5-owner@example.com"), dispatch = await login("c5-dispatch@example.com", "staff"), keeper = await login("c5-keeper@example.com", "warehouse");
  const car = (await call("POST", "/vehicles", owner, { ...city, plateNumber: "51F-555.66" })).body.id;
  assert.deepEqual((await call("GET", "/staff/vehicles?q=51f55566", dispatch)).body.map((v: any) => [v.id, v.owner.email]), [[car, "c5-owner@example.com"]]); // separators ignored
  assert.equal((await call("GET", "/staff/vehicles?q=c5-owner", dispatch)).body[0].id, car);
  assert.equal((await call("GET", "/staff/vehicles", keeper)).status, 403);
  assert.equal((await call("GET", "/staff/vehicles", owner)).status, 403);
  // The garage logs a service the app then shows.
  assert.equal((await call("POST", `/vehicles/${car}/maintenance`, dispatch, { title: "Thay dầu", performedAt: now.toISOString(), odometer: 30_000, intervalDays: 180, intervalKm: 5000, costVnd: 450_000 })).status, 201);
  assert.equal((await call("GET", `/vehicles/${car}/maintenance`, owner)).body[0].title, "Thay dầu");

  const booking = (await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-10k", branchId: "q10", startsAt: vnSlot(16, 9) })).body;
  const list = (await call("GET", "/staff/bookings?branchId=q10", dispatch)).body;
  assert.deepEqual(list.filter((b: any) => b.id === booking.id).map((b: any) => [b.vehicle.plateNumber, b.owner.email]), [["51F-555.66", "c5-owner@example.com"]]);
  assert.equal((await call("GET", "/staff/bookings?branchId=q7", dispatch)).body.some((b: any) => b.id === booking.id), false);
  const setStatus = (status: string, token = dispatch) => call("POST", `/staff/bookings/${booking.id}/status`, token, { status, note: "Hẹn 9h" });
  assert.equal((await setStatus("confirmed", owner)).status, 403);
  assert.equal((await setStatus("confirmed")).body.status, "confirmed");
  assert.equal((await setStatus("confirmed")).status, 409);
  assert.equal((await setStatus("completed")).body.status, "completed");
  assert.equal((await setStatus("cancelled")).status, 409); // done is done
  assert.equal((await call("GET", "/bookings", owner)).body[0].status, "completed"); // the app sees it
  assert.match((await call("GET", `/vehicles/${car}/activities`, owner)).body[0].title, /Đã hoàn tất lịch/);
});

test("live notices: the app hears about the garage's changes and the console about the customer's, never the actor's own", async () => {
  const owner = await login("c6-owner@example.com"), dispatch = await login("c6-dispatch@example.com", "staff"), stranger = await login("c6-stranger@example.com");
  const car = (await call("POST", "/vehicles", owner, { ...city, plateNumber: "51G-666.77" })).body.id;
  const base = await listen();
  const follow = (token: string) => fetch(`${base}/rescue/stream`, { headers: { authorization: `Bearer ${token}` } });

  let [ownerStream, dispatchStream, strangerStream] = await Promise.all([follow(owner), follow(dispatch), follow(stranger)]);
  const booking = (await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-10k", branchId: "q10", startsAt: vnSlot(17, 9) })).body;
  const [toDispatch, toOwner, toStranger] = await Promise.all([readStream(dispatchStream, /"notice"/), readStream(ownerStream, /"notice"/, 300), readStream(strangerStream, /"notice"/, 300)]);
  assert.match(toDispatch, new RegExp(`"notice":"booking","vehicleId":"${car}"`));
  assert.doesNotMatch(toOwner, /"notice"/); // they made the change themselves
  assert.doesNotMatch(toStranger, /"notice"/);

  [ownerStream, strangerStream] = await Promise.all([follow(owner), follow(stranger)]);
  await call("POST", `/staff/bookings/${booking.id}/status`, dispatch, { status: "confirmed" });
  const [seen, unseen] = await Promise.all([readStream(ownerStream, /"notice"/), readStream(strangerStream, /"notice"/, 300)]);
  assert.match(seen, /"notice":"booking".*Gara đã xác nhận lịch/);
  assert.doesNotMatch(unseen, /"notice"/);
});

test("console page and its shared assets are served", async () => {
  const page = await app.inject({ method: "GET", url: "/console" });
  assert.equal(page.statusCode, 200);
  assert.match(page.headers["content-security-policy"] as string, /frame-ancestors 'none'/);
  assert.match(page.body, /<title>iVehicle Gara<\/title>/);
  for (const file of ["shared.js", "shared.css", "console.css"]) assert.equal((await app.inject({ method: "GET", url: `/web/${file}` })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/web/..%2Fsrc%2Fapp.ts" })).statusCode, 400); // only the listed assets
  const font = await app.inject({ method: "GET", url: "/web/fonts/BeVietnamPro-Regular.ttf" });
  assert.deepEqual([font.statusCode, font.headers["content-type"], font.rawPayload.subarray(0, 4).toString("hex")], [200, "font/ttf", "00010000"]); // served as bytes, not text
});

test("live: SOS and jobs needing a decision reach dispatch only", async () => {
  const s = await fieldScene("c9");
  const base = await listen();
  const follow = (token: string) => fetch(`${base}/rescue/stream`, { headers: { authorization: `Bearer ${token}` } });
  let [dispatchStream, ownerStream] = await Promise.all([follow(s.dispatch), follow(s.owner)]);
  await call("POST", "/rescue-vehicles/mine/sos", s.tech, { note: "Tai nạn" });
  const [toDispatch, toOwner] = await Promise.all([readStream(dispatchStream, /"notice":"sos"/), readStream(ownerStream, /"notice"/, 300)]);
  assert.match(toDispatch, /"notice":"sos","vehicleId":null,"text":"SOS từ c9-tech@example.com: Tai nạn"/);
  assert.doesNotMatch(toOwner, /"notice"/);

  await call("POST", `/rescue/requests/${s.job.id}/accept`, s.tech, {});
  await call("POST", `/rescue/requests/${s.job.id}/status`, s.tech, { status: "on_site", note: "Khách đổi chỗ" });
  dispatchStream = await follow(s.dispatch);
  await call("POST", `/rescue/requests/${s.job.id}/diagnosis`, s.tech, { category: "accident", note: "Gãy trục", resolution: "tow", plateConfirmed: true });
  assert.match(await readStream(dispatchStream, /"notice":"dispatch"/), /"text":"[^"]*: cần kéo xe"/);
});
