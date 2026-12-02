// Mirrors the Swift domain tests so server and app prices stay in step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { branches, isAfterHours, isBookableSlot, isBranchOpenAt, nearestBranch, nearestOpenBranch, packages, rescueEstimate, serviceClassOf, straightLineKm, type RescueProblem, type VehicleType, type WeeklyHours } from "../src/catalog.ts";

const vn = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(Date.UTC(y, mo - 1, d, h - 7, mi));

test("rescue pricing matches the app", () => {
  const price = (km: number, vehicleType: VehicleType, problem: RescueProblem, afterHours = false) => rescueEstimate({ distanceKm: km, vehicleType, problem, afterHours });
  assert.equal(price(10, "car", "towing"), 550_000);
  assert.equal(price(14, "car", "accident"), 650_000);
  assert.equal(price(3, "motorcycle", "towing"), 175_000);
  assert.equal(price(15, "electric", "evDepleted"), 325_000);
  assert.equal(price(40, "car", "flatTire"), 250_000);
  assert.equal(price(0, "motorcycle", "flatTire"), 150_000);
  assert.equal(price(0, "car", "battery", true), 400_000);
  assert.equal(price(-5, "car", "towing"), 550_000);
  assert.equal(price(12.3, "car", "towing"), 607_500);
});

test("after-hours window is 22:00–06:00 Vietnam time", () => {
  for (const h of [22, 23, 0, 5]) assert.equal(isAfterHours(vn(2026, 10, 14, h)), true, `${h}h`);
  for (const h of [6, 12, 21]) assert.equal(isAfterHours(vn(2026, 10, 14, h)), false, `${h}h`);
  assert.equal(isAfterHours(vn(2026, 10, 14, 21, 59)), false);
});

test("service class follows the vehicle", () => {
  assert.equal(serviceClassOf({ vehicleType: "car", propulsionType: "gasoline" }), "carAB");
  assert.equal(serviceClassOf({ vehicleType: "car", propulsionType: "electric", carSegment: "suv" }), "carSUV");
  assert.equal(serviceClassOf({ vehicleType: "motorcycle", propulsionType: "gasoline" }), "motorbike");
  assert.equal(serviceClassOf({ vehicleType: "motorcycle", propulsionType: "electric" }), "electricMotorbike");
  assert.equal(serviceClassOf({ vehicleType: "electric", propulsionType: "electric" }), "electricMotorbike");
});

test("every class has packages and ids are unique", () => {
  assert.equal(new Set(packages.map((p) => p.id)).size, packages.length);
  for (const c of ["motorbike", "electricMotorbike", "carAB", "carCD", "carSUV"]) assert.ok(packages.some((p) => p.serviceClass === c), c);
});

test("nearest branch from Bến Thành is Quận 10, ~4.3 km by road", () => {
  const { branch, roadKm } = nearestBranch(10.7725, 106.6980);
  assert.equal(branch.id, "q10");
  assert.equal(roadKm, 4.3);
  assert.ok(Math.abs(straightLineKm(10.734, 106.7215, 10.734, 106.7215)) < 1e-9);
});

test("rescue routing only selects the nearest branch while it is open", () => {
  const location = { latitude: 10.7725, longitude: 106.6980 };
  assert.equal(nearestOpenBranch(location.latitude, location.longitude, vn(2026, 10, 14, 8))?.branch.id, "q10");
  assert.equal(nearestOpenBranch(location.latitude, location.longitude, vn(2026, 10, 14, 17, 59))?.branch.id, "q10");
  assert.equal(nearestOpenBranch(location.latitude, location.longitude, vn(2026, 10, 14, 23))?.branch.id, "q10");
  assert.equal(nearestOpenBranch(location.latitude, location.longitude, vn(2026, 10, 14, 7, 59))?.branch.id, "q10");
});

test("weekly garage schedules support closed days, overnight hours and 24/24", () => {
  const binhTan = branches.find((branch) => branch.id === "binh-tan")!;
  assert.equal(isBranchOpenAt(binhTan.weeklyHours, vn(2026, 10, 18, 12)), false); // Sunday
  assert.equal(isBranchOpenAt(binhTan.weeklyHours, vn(2026, 10, 19, 8)), true); // Monday
  const q10 = branches.find((branch) => branch.id === "q10")!;
  assert.equal(isBranchOpenAt(q10.weeklyHours, vn(2026, 10, 14, 2)), true);

  const overnight: WeeklyHours = Array.from({ length: 7 }, () => []);
  overnight[3] = [[22 * 60, 6 * 60]];
  assert.equal(isBranchOpenAt(overnight, vn(2026, 10, 14, 23)), true);
  assert.equal(isBranchOpenAt(overnight, vn(2026, 10, 15, 5, 59)), true);
  assert.equal(isBranchOpenAt(overnight, vn(2026, 10, 15, 6)), false);
});

test("bookable slots: on the hour, inside opening hours, future, within 30 days", () => {
  const branch = branches[0]!;
  const now = vn(2026, 10, 14, 10, 30);
  assert.equal(isBookableSlot(vn(2026, 10, 14, 11), branch, now), true);
  assert.equal(isBookableSlot(vn(2026, 10, 14, 10), branch, now), false);  // past
  assert.equal(isBookableSlot(vn(2026, 10, 14, 20), branch, now), false);  // closed
  assert.equal(isBookableSlot(vn(2026, 10, 15, 7), branch, now), false);   // before opening
  assert.equal(isBookableSlot(vn(2026, 10, 15, 9, 30), branch, now), false); // not on the hour
  assert.equal(isBookableSlot(vn(2026, 11, 20, 9), branch, now), false);   // too far ahead
});
