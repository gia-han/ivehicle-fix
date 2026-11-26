// Dispatch and admin console (/console): assigning jobs, fleet, parts and stock ledger, garage accounts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { app, call, city, fieldScene, listen, login, now, readStream, vnSlot } from "./helpers.ts";

test("dispatch: sees every job, assigns only to technicians, reassigns until departure, cancels open jobs", async () => {
  const owner = await login("c1-owner@example.com"), dispatch = await login("c1-dispatch@example.com", "staff");
  const tech = await login("c1-tech@example.com", "technician");
  const car = (await call("POST", "/vehicles", owner, city)).body.id;
  const job = (await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "towing", latitude: 10.7725, longitude: 106.6980 })).body;
  assert.equal((await call("GET", "/rescue/requests?status=requested", dispatch)).body.some((j: any) => j.id === job.id), true);

  const techs = (await call("GET", "/staff/technicians", dispatch)).body;
  const techId = techs.find((t: any) => t.email === "c1-tech@example.com").id;
  assert.equal((await call("GET", "/staff/technicians", owner)).status, 403);
  assert.equal((await call("GET", "/staff/technicians", tech)).status, 403);
  const ownerId = (await call("GET", "/me", owner)).body.id;
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: ownerId })).status, 422);
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: techId, note: "Xe kéo Q10" })).body.status, "assigned");
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: techId })).body.status, "assigned"); // reassign is fine
  await call("POST", `/rescue/requests/${job.id}/accept`, tech, {});
  assert.equal((await call("POST", `/rescue/requests/${job.id}/assign`, dispatch, { technicianId: techId })).status, 409); // already on the way
  const cancelled = (await call("POST", `/rescue/requests/${job.id}/cancel`, dispatch, { note: "Khách hủy qua điện thoại" })).body;
  assert.equal(cancelled.status, "cancelled");
  assert.equal((await call("POST", `/rescue/requests/${job.id}/cancel`, dispatch, {})).status, 409); // finished jobs stay finished
});

test("fleet: dispatch manages vans, each driven by a technician", async () => {
  const dispatch = await login("c2-dispatch@example.com", "staff"), owner = await login("c2-owner@example.com");
  const techId = (await call("GET", "/me", await login("c2-tech@example.com", "technician"))).body.id;
  const ownerId = (await call("GET", "/me", owner)).body.id;
  assert.equal((await call("POST", "/rescue-vehicles", owner, { name: "Xe kéo 01", plateNumber: "51C-000.01" })).status, 403);
  assert.equal((await call("POST", "/rescue-vehicles", dispatch, { name: "Xe kéo 01", plateNumber: "51C-000.01", technicianId: ownerId })).status, 422);
  const van = (await call("POST", "/rescue-vehicles", dispatch, { name: "Xe kéo 01", plateNumber: "51c-000.01", technicianId: techId })).body;
  assert.equal(van.plateNumber, "51C-000.01");
  assert.equal((await call("POST", "/rescue-vehicles", dispatch, { name: "Xe kéo 01b", plateNumber: "51C-000.01" })).status, 409); // plate already used
  assert.equal((await call("PATCH", `/rescue-vehicles/${van.id}`, dispatch, { technicianId: null })).body.technicianId, null);
  assert.equal((await call("GET", "/rescue-vehicles", owner)).status, 403);
  assert.equal((await call("GET", "/rescue-vehicles", dispatch)).body.length, 1);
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
