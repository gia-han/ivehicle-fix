import type { Db, Queryable } from "./db.ts";
import { classifyRescueItem } from "./inventory.ts";

const demoVans = [
  { name: "Xe cứu hộ xe máy 01", plateNumber: "51C-DEMO-01" },
  { name: "Xe cứu hộ đa năng 02", plateNumber: "51C-DEMO-02" },
  { name: "Xe cứu hộ ô tô 03", plateNumber: "51C-DEMO-03" },
  { name: "Xe cứu hộ lưu động 04", plateNumber: "51C-DEMO-04" },
];

const demoItems = [
  ["Ắc quy xe máy 12V 5Ah", 420_000],
  ["Ắc quy ô tô 12V 45Ah", 1_450_000],
  ["Bộ kích bình 12V di động", 1_250_000],
  ["Bộ vá lốp không săm", 180_000],
  ["Ruột xe máy 2.75-17", 95_000],
  ["Keo vá lốp khẩn cấp", 120_000],
  ["Máy bơm lốp mini 12V", 690_000],
  ["Can xăng khẩn cấp 5L", 95_000],
  ["Bình dầu Diesel khẩn cấp 5L", 110_000],
  ["Bộ cầu chì ô tô nhiều cỡ", 85_000],
  ["Bugi xe máy phổ thông", 75_000],
  ["Dây câu bình ắc quy 3m", 260_000],
  ["Bộ dây điện và đầu nối", 145_000],
  ["Dây kéo cứu hộ 3 tấn", 450_000],
  ["Dây chằng tăng đơ", 320_000],
  ["Móc kéo xe đa năng", 280_000],
  ["Áo phản quang cứu hộ", 160_000],
  ["Găng tay bảo hộ chống dầu", 65_000],
  ["Tam giác cảnh báo phản quang", 190_000],
  ["Hộp sơ cứu lưu động", 240_000],
  ["Bộ kích thủy lực 2 tấn", 890_000],
  ["Bộ cờ lê cứu hộ đa năng", 350_000],
  ["Đèn pin đội đầu chống nước", 210_000],
  ["Bình chữa cháy mini ô tô", 290_000],
] as const;

async function findOrCreateVan(tx: Queryable, van: typeof demoVans[number]): Promise<string> {
  const inserted = await tx.query("insert into rescue_vehicles (name, plate_number) values ($1, $2) on conflict (plate_number) do nothing returning id", [van.name, van.plateNumber]);
  if (inserted.rows[0]) return inserted.rows[0].id as string;
  const existing = await tx.query("select id from rescue_vehicles where plate_number = $1", [van.plateNumber]);
  return existing.rows[0]!.id as string;
}

export async function seedDemoRescueInventory(db: Db): Promise<boolean> {
  if ((await db.query("select 1 from parts limit 1")).rows.length) return false;

  await db.transaction(async (tx) => {
    const vanIds: string[] = [];
    for (const van of demoVans) vanIds.push(await findOrCreateVan(tx, van));
    for (const [index, [name, unitPriceVnd]] of demoItems.entries()) {
      const { skuPrefix } = classifyRescueItem(name);
      const sku = `${skuPrefix}-DEMO-${String(index + 1).padStart(3, "0")}`;
      const inserted = await tx.query("insert into parts (sku, name, unit_price_vnd) values ($1, $2, $3) on conflict (sku) do nothing returning id", [sku, name, unitPriceVnd]);
      if (!inserted.rows[0]) continue;
      const partId = inserted.rows[0].id as string;
      await tx.query("insert into stock_movements (part_id, location, quantity, reason, note) values ($1, 'branch:q10', 50, 'receive', 'Tồn kho demo ban đầu')", [partId]);
      for (const [vanIndex, vanId] of vanIds.entries()) {
        const quantity = 1 + ((index + vanIndex) % 3);
        await tx.query(
          "insert into stock_movements (part_id, location, quantity, reason, note) values ($1, 'branch:q10', $2, 'transfer', 'Cấp vật tư demo cho xe cứu hộ'), ($1, $3, $4, 'transfer', 'Cấp vật tư demo cho xe cứu hộ')",
          [partId, -quantity, `van:${vanId}`, quantity],
        );
      }
    }
  });
  return true;
}
