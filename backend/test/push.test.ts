// Push notifications: the APNs request itself, and who gets a push for what.
import assert from "node:assert/strict";
import { createServer, type ServerHttp2Session } from "node:http2";
import { test } from "node:test";
import { decodeProtectedHeader, exportPKCS8, generateKeyPair } from "jose";
import { apns } from "../src/push.ts";
import { call, city, db, fieldScene, login, pushes, vnSlot } from "./helpers.ts";

const token = (c: string) => c.repeat(64);
const settle = () => new Promise((r) => setTimeout(r, 50)); // pushes are sent in the background

test("APNs: token-auth HTTP/2 request with topic and alert; 410 means the token is gone", async () => {
  const seen: { headers: Record<string, any>; body: string }[] = [];
  const sessions: ServerHttp2Session[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      seen.push({ headers: req.headers, body });
      if (req.url.endsWith(token("d"))) { res.writeHead(410, { "content-type": "application/json" }); res.end(JSON.stringify({ reason: "Unregistered" })); }
      else if (req.url.endsWith(token("e"))) { res.writeHead(400); res.end(JSON.stringify({ reason: "TopicDisallowed" })); }
      else { res.writeHead(200); res.end(); }
    });
  });
  server.on("session", (session) => sessions.push(session));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  const send = apns({ keyPem: await exportPKCS8(privateKey), keyId: "KEY1234567", teamId: "TEAM123456", topic: "com.ivehicle.customer", origin: () => `http://127.0.0.1:${(server.address() as any).port}` });
  const message = { title: "Cứu hộ · 51A-123.45", body: "Kỹ thuật viên đang tới", data: { kind: "rescue", jobId: "j1" } };

  try {
    assert.equal(await send({ token: token("a"), environment: "sandbox" }, message), "sent");
    assert.equal(await send({ token: token("d"), environment: "sandbox" }, message), "gone");
    assert.equal(await send({ token: token("e"), environment: "sandbox" }, message), "failed");
    const first = seen[0]!;
    assert.equal(first.headers[":path"], `/3/device/${token("a")}`);
    assert.deepEqual([first.headers["apns-topic"], first.headers["apns-push-type"]], ["com.ivehicle.customer", "alert"]);
    assert.deepEqual(decodeProtectedHeader(first.headers.authorization.replace("bearer ", "")), { alg: "ES256", kid: "KEY1234567" });
    assert.deepEqual(JSON.parse(first.body), { aps: { alert: { title: message.title, body: message.body }, sound: "default" }, kind: "rescue", jobId: "j1" });
    assert.equal(seen[1]!.headers.authorization, first.headers.authorization); // the signed token is reused, not re-signed per push
  } finally {
    for (const session of sessions) session.destroy();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("push: the owner hears the garage's and the technician's changes, not their own; dead tokens are dropped", async () => {
  const { owner, dispatch, tech, job } = await fieldScene("p1");
  const register = (t: string, device: string) => call("POST", "/me/devices", t, { token: device, environment: "sandbox" });
  assert.equal((await register(owner, "not-hex")).status, 400);
  assert.equal((await register(owner, token("a"))).status, 204);
  assert.equal((await register(owner, token("a"))).status, 204); // registering again is fine
  assert.equal((await register(owner, `dead${token("b").slice(4)}`)).status, 204);

  pushes.length = 0;
  await call("POST", `/rescue/requests/${job.id}/accept`, tech, {});
  await settle();
  const toOwner = pushes.filter((p) => p.device.token === token("a"));
  assert.equal(toOwner.length, 1);
  assert.equal(toOwner[0]!.message.title, "Cứu hộ · 51A-123.45");
  assert.match(toOwner[0]!.message.body, /Kỹ thuật viên đang tới: /);
  assert.deepEqual(toOwner[0]!.message.data, { kind: "rescue", jobId: job.id });
  assert.equal((await db.query("select count(*)::int as n from push_devices where token like 'dead%'")).rows[0].n, 0); // gone, so forgotten

  // A booking: the owner's own action pushes nothing; the garage confirming it does.
  const car = (await call("POST", "/vehicles", owner, { ...city, plateNumber: "51K-111.22" })).body.id;
  pushes.length = 0;
  const booking = (await call("POST", "/bookings", owner, { vehicleId: car, packageId: "carAB-10k", branchId: "q10", startsAt: vnSlot(19, 9) })).body;
  await settle();
  assert.equal(pushes.length, 0);
  await call("POST", `/staff/bookings/${booking.id}/status`, dispatch, { status: "confirmed" });
  await settle();
  assert.deepEqual(pushes.map((p) => [p.device.token, p.message.title, p.message.data.kind]), [[token("a"), "Lịch hẹn · 51K-111.22", "booking"]]);

  // Sign-out on that phone: no more pushes there. Another account can't remove someone else's token.
  const stranger = await login("p1-stranger@example.com");
  assert.equal((await call("DELETE", `/me/devices/${token("a")}`, stranger)).status, 204);
  assert.equal((await db.query("select count(*)::int as n from push_devices where token = $1", [token("a")])).rows[0].n, 1);
  assert.equal((await call("DELETE", `/me/devices/${token("a")}`, owner)).status, 204);
  pushes.length = 0;
  await call("POST", `/rescue/requests/${job.id}/status`, tech, { status: "on_site" });
  await settle();
  assert.equal(pushes.length, 0);
});
