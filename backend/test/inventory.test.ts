import { test } from "node:test";
import assert from "node:assert/strict";
import { connect, migrate } from "../src/db.ts";
import { seedDemoRescueInventory } from "../src/demoInventory.ts";
import { classifyRescueItem } from "../src/inventory.ts";

test("rescue item classification matches Vietnamese names and falls back safely", () => {
  assert.equal(classifyRescueItem("Ắc quy xe máy 12V").category, "battery");
  assert.equal(classifyRescueItem("Bộ vá lốp không săm").skuPrefix, "TIR");
  assert.equal(classifyRescueItem("Dây kéo cứu hộ 3 tấn").category, "towing");
  assert.equal(classifyRescueItem("Vật tư chưa phân loại").category, "general");
});

test("demo rescue inventory seeds diverse stock once and leaves existing catalogs untouched", async () => {
  const db = await connect("pglite:memory");
  try {
    await migrate(db);
    assert.equal(await seedDemoRescueInventory(db), true);
    assert.equal(await seedDemoRescueInventory(db), false);
    const parts = await db.query("select sku, name from parts order by sku");
    const movements = await db.query("select count(*)::int as count from stock_movements");
    const vans = await db.query("select count(*)::int as count from rescue_vehicles");
    assert.equal(parts.rows.length, 24);
    assert.ok(new Set(parts.rows.map((part) => String(part.sku).split("-")[0])).size >= 7);
    assert.equal(movements.rows[0]!.count, 24 * 9);
    assert.equal(vans.rows[0]!.count, 4);
    const inventory = await db.query("select count(distinct location)::int as count from stock_movements");
    assert.equal(inventory.rows[0]!.count, 5);
  } finally {
    await db.close();
  }
});
