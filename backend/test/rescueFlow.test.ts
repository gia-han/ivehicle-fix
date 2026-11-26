// The rescue state machine and its calculations, without the database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canMove, distanceMeters, etaMinutes, finalStatuses, jobStatuses, paymentStatus, quotePartsTotal, quoteTotal, staffCancellable, transitions } from "../src/rescueFlow.ts";

test("state machine: the happy path is allowed, skipping steps is not", () => {
  const path = ["requested", "assigned", "en_route", "on_site", "quote_review", "quote_sent", "in_progress", "awaiting_acceptance", "completed"];
  for (let i = 1; i < path.length; i++) assert.ok(canMove(path[i - 1]!, path[i]!), `${path[i - 1]} -> ${path[i]}`);
  assert.ok(!canMove("assigned", "on_site"));
  assert.ok(!canMove("on_site", "in_progress"));         // no paid work without an approved quote
  assert.ok(!canMove("quote_review", "completed"));
  assert.ok(!canMove("in_progress", "completed"));       // the customer accepts, not the technician
  assert.ok(!canMove("completed", "in_progress"));
  assert.ok(!canMove("nonsense", "assigned"));
});

test("state machine: every status is reachable from requested and only final statuses are dead ends", () => {
  const seen = new Set(["requested"]), queue = ["requested"];
  while (queue.length) for (const next of transitions[queue.shift() as keyof typeof transitions]) if (!seen.has(next)) { seen.add(next); queue.push(next); }
  for (const s of staffCancellable) seen.add("cancelled");
  assert.deepEqual([...seen].sort(), [...jobStatuses].sort());
  for (const s of jobStatuses) assert.equal(transitions[s].length === 0, finalStatuses.includes(s), s);
});

test("distance, ETA, quote totals, payment status", () => {
  const benThanh = { latitude: 10.7725, longitude: 106.698 }, nearby = { latitude: 10.7734, longitude: 106.698 };
  assert.ok(Math.abs(distanceMeters(benThanh, nearby) - 100) < 2);
  assert.equal(distanceMeters(benThanh, benThanh), 0);
  assert.equal(etaMinutes(benThanh, benThanh), 1);
  assert.equal(etaMinutes(benThanh, { latitude: 10.8231, longitude: 106.6297 }), 29); // ~9.3 km to Tân Bình
  const lines = [{ kind: "labor" as const, title: "Công", quantity: 1, unitPriceVnd: 200_000 }, { kind: "part" as const, title: "Ắc quy", quantity: 2, unitPriceVnd: 1_500_000 }];
  assert.deepEqual([quoteTotal(lines), quotePartsTotal(lines)], [3_200_000, 3_000_000]);
  assert.deepEqual([paymentStatus(100, 0), paymentStatus(100, 50), paymentStatus(100, 100), paymentStatus(100, 120), paymentStatus(0, 0)], ["none", "pending", "paid", "over", "paid"]);
});
