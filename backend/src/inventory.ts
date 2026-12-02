export type RescueItemCategory = "battery" | "tire" | "fuel" | "electrical" | "towing" | "safety" | "tools" | "general";

export interface RescueItemClassification {
  category: RescueItemCategory;
  categoryLabel: string;
  skuPrefix: string;
  icon: string;
}

const categories: (RescueItemClassification & { keywords: string[] })[] = [
  { category: "battery", categoryLabel: "Nguồn điện & ắc quy", skuPrefix: "BAT", icon: "🔋", keywords: ["ac quy", "battery", "kich binh", "jump starter", "bo kich binh", "day cau binh", "pin"] },
  { category: "tire", categoryLabel: "Lốp & vá nhanh", skuPrefix: "TIR", icon: "🛞", keywords: ["lop", "vo xe", "ruot xe", "va lop", "keo va", "bom lop", "tire", "inner tube"] },
  { category: "fuel", categoryLabel: "Nhiên liệu khẩn cấp", skuPrefix: "FUEL", icon: "⛽", keywords: ["xang", "dau diesel", "nhien lieu", "fuel", "can dau", "can xang"] },
  { category: "towing", categoryLabel: "Kéo & cố định xe", skuPrefix: "TOW", icon: "🪝", keywords: ["day keo", "day chang", "cap keo", "moc keo", "tow strap", "ratchet", "day cau"] },
  { category: "safety", categoryLabel: "An toàn cứu hộ", skuPrefix: "SAFE", icon: "🦺", keywords: ["phan quang", "bao ho", "gang tay", "kinh bao ho", "mu bao ho", "tam canh bao", "co tieu", "so cuu", "chua chay", "first aid"] },
  { category: "electrical", categoryLabel: "Điện & khởi động", skuPrefix: "ELEC", icon: "⚡", keywords: ["cau chi", "bugi", "relay", "day dien", "day noi", "den xe", "bong den", "spark plug", "fuse"] },
  { category: "tools", categoryLabel: "Dụng cụ cứu hộ", skuPrefix: "TOOL", icon: "🧰", keywords: ["dung cu", "co le", "tua vit", "kim", "con doi", "kich thuy luc", "den pin", "bua ", "pliers", "wrench", "tool"] },
];

function normalizeName(name: string): string {
  return name.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

export function classifyRescueItem(name: string): RescueItemClassification {
  const normalized = normalizeName(name);
  const match = categories.find((category) => category.keywords.some((keyword) => normalized.includes(keyword)));
  return match
    ? { category: match.category, categoryLabel: match.categoryLabel, skuPrefix: match.skuPrefix, icon: match.icon }
    : { category: "general", categoryLabel: "Vật tư cứu hộ khác", skuPrefix: "RESC", icon: "📦" };
}
