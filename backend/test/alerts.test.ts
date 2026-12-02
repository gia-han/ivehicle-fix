// Chuyển cấp cảnh báo: mô phỏng thời gian bằng cách lùi mốc thời gian trong DB (đồng hồ test đứng yên), rồi chạy một lượt quét.
import { test } from "node:test";
import assert from "node:assert/strict";
import { app, call, city, db, fieldScene, login, pushes, webPushes } from "./helpers.ts";

const subscribe = (token: string, name: string) => call("POST", "/staff/push/subscriptions", token, { endpoint: `https://push.example.com/${name}`, keys: { p256dh: "BKey", auth: "auth" } });
const settle = () => new Promise((r) => setTimeout(r, 30)); // Web Push runs in the background
const pushedTo = (name: string) => webPushes.filter((p) => p.endpoint === `https://push.example.com/${name}`);
const alertsOf = async (jobId: string) => (await db.query("select kind, level, handled_at from dispatch_alerts where job_id = $1 order by sent_at, level desc", [jobId])).rows;

// Chạy đầu tiên: lúc này chưa ai trong ca.
test("alerts: nobody on shift, a new request goes straight to the admins", async () => {
  const admin = await login("a0-admin@example.com", "admin"), owner = await login("a0-owner@example.com");
  const nativeToken = "a0".repeat(32);
  await subscribe(admin, "a0-admin");
  await call("POST", "/me/devices", admin, { token: nativeToken, environment: "sandbox" });
  const car = (await call("POST", "/vehicles", owner, city)).body.id;
  const job = (await call("POST", "/rescue/requests", owner, { vehicleId: car, problem: "battery", latitude: 10.77, longitude: 106.69 })).body;
  assert.equal(job.status, "requested"); // the customer sees a normal request
  assert.deepEqual((await alertsOf(job.id)).map((a) => [a.kind, a.level]), [["no_technician", "admin"]]);
  await settle();
  assert.match(pushedTo("a0-admin")[0]!.message.body, /không có kỹ thuật viên nào trong ca/);
  assert.deepEqual(pushes.filter((push) => push.device.token === nativeToken).map((push) => push.message.data.kind), ["no_technician"]);
  assert.equal((await call("GET", "/staff/duty", admin)).body.hotline, "0877641933");
  await call("POST", `/rescue/requests/${job.id}/cancel`, admin, { note: "Dọn test" });
});

test("alerts: unassigned after 3 minutes, once; then to the admin after the escalation delay; handled once assigned", async () => {
  const s = await fieldScene("a1");
  const admin = await login("a1-admin@example.com", "admin");
  await subscribe(s.dispatch, "a1-dispatch"); await subscribe(admin, "a1-admin");
  const car = (await call("POST", "/vehicles", s.owner, { ...city, plateNumber: "51A-111.11" })).body.id;
  const job = (await call("POST", "/rescue/requests", s.owner, { vehicleId: car, problem: "flatTire", latitude: 10.77, longitude: 106.69 })).body;
  assert.deepEqual(await alertsOf(job.id), []); // a technician is on shift: no immediate alert

  await app.runAlerts();
  assert.deepEqual(await alertsOf(job.id), []); // not 3 minutes yet
  await db.query("update rescue_requests set updated_at = updated_at - interval '3 minutes' where id = $1", [job.id]);
  await app.runAlerts(); await app.runAlerts(); // a second sweep must not send it again
  assert.deepEqual((await alertsOf(job.id)).map((a) => [a.kind, a.level]), [["unassigned", "on_call"]]);
  await settle();
  assert.deepEqual(pushedTo("a1-dispatch").map((p) => p.message.body), ["51A-111.11: chờ quá 3 phút chưa được giao"]);

  await db.query("update dispatch_alerts set sent_at = sent_at - interval '10 minutes' where job_id = $1", [job.id]);
  await app.runAlerts(); await app.runAlerts();
  assert.deepEqual((await alertsOf(job.id)).map((a) => [a.kind, a.level]), [["unassigned", "on_call"], ["unassigned", "admin"]]);
  await settle();
  assert.match(pushedTo("a1-admin").at(-1)!.message.body, /^Chưa ai xử lý sau 10 phút: 51A-111\.11/);

  // Another technician takes it: every open alert of the job is handled, nothing escalates any more.
  const other = await login("a1-tech2@example.com", "technician");
  const van = (await call("POST", "/rescue-vehicles", s.dispatch, { name: "Xe A1b", plateNumber: "51C-A1B" })).body;
  await call("POST", "/duty/start", other, { vehicleId: van.id });
  await call("POST", `/rescue/requests/${job.id}/assign`, s.dispatch, { technicianId: (await call("GET", "/me", other)).body.id });
  assert.equal((await alertsOf(job.id)).every((a) => a.handled_at !== null), true);
});

test("alerts: a decline and an offer timeout reach the dispatcher on shift at once", async () => {
  const s = await fieldScene("a2");
  await subscribe(s.dispatch, "a2-dispatch");
  await call("POST", `/rescue/requests/${s.job.id}/decline`, s.tech, { reason: "Xe hỏng" });
  await settle();
  assert.deepEqual(pushedTo("a2-dispatch").map((p) => p.message.data.kind), ["declined"]);

  await call("POST", `/rescue/requests/${s.job.id}/assign`, s.dispatch, { technicianId: s.techId });
  assert.equal((await alertsOf(s.job.id)).every((a) => a.handled_at !== null), true); // reassigning handled the decline alert
  await db.query("update rescue_requests set updated_at = updated_at - interval '6 minutes' where id = $1", [s.job.id]);
  assert.equal(await app.expireOffers(), 1);
  await settle();
  assert.deepEqual(pushedTo("a2-dispatch").map((p) => p.message.data.kind), ["declined", "accept_timeout"]);
  assert.match(pushedTo("a2-dispatch")[1]!.message.body, /quá 5 phút kỹ thuật viên không nhận/);
});

test("alerts: SOS goes out immediately and is handled when dispatch resolves it; dead subscriptions are dropped", async () => {
  const s = await fieldScene("a3");
  await subscribe(s.dispatch, "a3-dispatch"); await subscribe(s.dispatch, "a3-dead");
  const sos = (await call("POST", "/rescue-vehicles/mine/sos", s.tech, { note: "Bị chặn xe" })).body;
  await settle();
  assert.deepEqual(pushedTo("a3-dispatch").map((p) => [p.message.title, p.message.data.kind]), [["SOS", "sos"]]);
  assert.equal((await db.query("select count(*)::int as n from web_push_subscriptions where endpoint like '%a3-dead'")).rows[0]!.n, 0);
  await call("POST", `/staff/sos/${sos.id}/resolve`, s.dispatch, { note: "Đã gọi" });
  assert.notEqual((await db.query("select handled_at from dispatch_alerts where sos_id = $1", [sos.id])).rows[0]!.handled_at, null);
});

test("push subscriptions: dispatch and admins only, https endpoints only", async () => {
  const tech = await login("a4-tech@example.com", "technician"), dispatch = await login("a4-dispatch@example.com", "staff");
  assert.equal((await call("GET", "/staff/push/key", dispatch)).body.publicKey, "test-vapid-public-key");
  assert.equal((await subscribe(tech, "a4-tech")).status, 403);
  assert.equal((await call("POST", "/staff/push/subscriptions", dispatch, { endpoint: "http://insecure.example.com/x", keys: { p256dh: "k", auth: "a" } })).status, 400);
  assert.equal((await subscribe(dispatch, "a4")).status, 204);
  assert.equal((await call("DELETE", "/staff/push/subscriptions", dispatch, { endpoint: "https://push.example.com/a4" })).status, 204);
});
