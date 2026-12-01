// Ca trực: vào ca / hết ca, chọn xe theo ca, không hết ca khi còn việc, quản trị buộc kết thúc ca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, db, fieldScene, login } from "./helpers.ts";

test("duty: technician starts a shift with a free van, one van per technician, ends it", async () => {
  const dispatch = await login("d1-dispatch@example.com", "staff"), owner = await login("d1-owner@example.com");
  const a = await login("d1-a@example.com", "technician"), b = await login("d1-b@example.com", "technician");
  const van = (await call("POST", "/rescue-vehicles", dispatch, { name: "Xe D1", plateNumber: "51C-D1" })).body;

  assert.equal((await call("GET", "/duty", owner)).status, 403);
  const off = (await call("GET", "/duty", a)).body;
  assert.equal(off.onDutySince, null);
  assert.equal(off.freeVehicles.some((v: any) => v.id === van.id), true);

  assert.equal((await call("POST", "/duty/start", a, {})).status, 422); // a technician must pick a van
  const on = (await call("POST", "/duty/start", a, { vehicleId: van.id })).body;
  assert.notEqual(on.onDutySince, null);
  assert.equal(on.vehicle.id, van.id);
  assert.equal((await call("POST", "/duty/start", a, { vehicleId: van.id })).status, 409); // already on shift

  const taken = await call("POST", "/duty/start", b, { vehicleId: van.id });
  assert.deepEqual([taken.status, taken.body.error], [409, "Xe này đã có kỹ thuật viên khác chọn trong ca"]);
  assert.equal((await call("GET", "/duty", b)).body.freeVehicles.some((v: any) => v.id === van.id), false);

  const ended = (await call("POST", "/duty/end", a)).body;
  assert.deepEqual([ended.onDutySince, ended.vehicle], [null, null]);
  assert.equal((await call("POST", "/duty/end", a)).status, 409);
  assert.equal((await call("POST", "/duty/start", b, { vehicleId: van.id })).status, 200); // the van is free again
  const shifts = (await db.query("select ended_at from duty_shifts where vehicle_id = $1 order by started_at, ended_at nulls last", [van.id])).rows;
  assert.deepEqual(shifts.map((s) => s.ended_at === null), [false, true]);
});

test("duty: two technicians racing for the same van, only one gets it", async () => {
  const dispatch = await login("d2-dispatch@example.com", "staff");
  const techs = await Promise.all(["x", "y", "z"].map((t) => login(`d2-${t}@example.com`, "technician")));
  const van = (await call("POST", "/rescue-vehicles", dispatch, { name: "Xe D2", plateNumber: "51C-D2" })).body;
  const results = await Promise.all(techs.map((t) => call("POST", "/duty/start", t, { vehicleId: van.id })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
});

test("duty: no ending a shift with an open job; dispatch shifts need no van; admin can force-end", async () => {
  const s = await fieldScene("d3");
  const blocked = await call("POST", "/duty/end", s.tech);
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.error, /^Còn việc đang mở \(51A-123\.45\)/);

  assert.equal((await call("POST", "/duty/start", await login("d3-dispatch2@example.com", "staff"), { vehicleId: s.van.id })).status, 422);
  assert.equal((await call("GET", "/duty", s.dispatch)).body.vehicle, null); // dispatch is on shift without a van

  const admin = await login("d3-admin@example.com", "admin");
  assert.equal((await call("POST", `/admin/users/${s.techId}/end-duty`, s.dispatch)).status, 403);
  assert.equal((await call("POST", `/admin/users/${s.techId}/end-duty`, admin)).status, 204);
  assert.equal((await call("GET", "/duty", s.tech)).body.onDutySince, null);
  assert.equal((await call("GET", "/rescue-vehicles", s.dispatch)).body.find((v: any) => v.id === s.van.id).technicianId, null);
  assert.equal((await db.query("select count(*)::int as n from audit_log where action = 'duty.forceEnd'")).rows[0]!.n, 1);
});
