// Prices, branches and rules shared with the iOS app (iVehicle/Domain, iVehicle/App/AppStore.swift).
// Sources and ranges: docs/PRICING_SOURCES.md. The server is the authority; the app only shows estimates.

export type VehicleType = "car" | "motorcycle" | "electric";
export type Propulsion = "gasoline" | "diesel" | "hybrid" | "electric";
export type CarSegment = "ab" | "cd" | "suv";
export type ServiceClass = "motorbike" | "electricMotorbike" | "carAB" | "carCD" | "carSUV";
export type RescueProblem = "wontStart" | "battery" | "flatTire" | "outOfFuel" | "evDepleted" | "accident" | "towing" | "locked" | "other";
export type OpeningInterval = [number, number];
/** Vietnam weekday order: Sunday (0) through Saturday (6); interval values are minutes after midnight. */
export type WeeklyHours = OpeningInterval[][];
export const rescueProblems: RescueProblem[] = ["wontStart", "battery", "flatTire", "outOfFuel", "evDepleted", "accident", "towing", "locked", "other"];
/** Customer-facing names, same wording as the iOS app's RescueProblem. */
export const rescueProblemTitle: Record<RescueProblem, string> = {
  wontStart: "Xe không khởi động", battery: "Ắc quy", flatTire: "Lốp xịt", outOfFuel: "Hết nhiên liệu", evDepleted: "Hết pin EV",
  accident: "Tai nạn", towing: "Kéo xe", locked: "Khóa xe", other: "Khác",
};

/** Same wording as ServiceClass.title in the app. */
export const serviceClassTitle: Record<ServiceClass, string> = { motorbike: "Xe máy xăng", electricMotorbike: "Xe máy điện", carAB: "Ô tô hạng A–B", carCD: "Ô tô hạng C–D", carSUV: "SUV & xe sang" };
export interface ServicePackage { id: string; title: string; detail: string; priceVnd: number; serviceClass: ServiceClass }
export interface Branch {
  id: string; name: string; address: string; openingHour: number; closingHour: number;
  latitude: number; longitude: number; weeklyHours: WeeklyHours; hoursLabel?: string;
}

export function serviceClassOf(v: { vehicleType: VehicleType; propulsionType: Propulsion; carSegment?: CarSegment | null }): ServiceClass {
  if (v.vehicleType === "car") return ({ ab: "carAB", cd: "carCD", suv: "carSUV" } as const)[v.carSegment ?? "ab"];
  if (v.vehicleType === "motorcycle" && v.propulsionType !== "electric") return "motorbike";
  return "electricMotorbike"; // "electric" is an electric two-wheeler
}

const levels = [
  ["5k", "Bảo dưỡng cấp nhỏ (5.000 km)", "Thay dầu động cơ; kiểm tra phanh, lốp, ắc quy, đèn và các mức dầu, nước. Áp dụng cho mốc 5.000, 15.000, 25.000 km…"],
  ["10k", "Bảo dưỡng cấp trung bình (10.000 km)", "Thay dầu và lọc dầu động cơ, vệ sinh lọc gió, kiểm tra tổng quát. Áp dụng cho mốc 10.000, 30.000, 50.000 km…"],
  ["20k", "Bảo dưỡng cấp trung bình lớn (20.000 km)", "Thay dầu, lọc dầu, lọc gió động cơ và lọc gió điều hòa. Áp dụng cho mốc 20.000, 60.000, 100.000 km."],
  ["40k", "Bảo dưỡng cấp lớn (40.000 km)", "Như cấp trung bình lớn, thêm dầu hộp số, dầu phanh, lọc nhiên liệu và kiểm tra dây curoa. Áp dụng cho mốc 40.000, 80.000 km."],
] as const;
const carPrices: [ServiceClass, number[]][] = [
  ["carAB", [650_000, 1_300_000, 1_750_000, 5_250_000]],
  ["carCD", [1_200_000, 1_700_000, 3_400_000, 5_650_000]],
  ["carSUV", [2_600_000, 3_800_000, 7_550_000, 12_750_000]],
];

// shortcut: catalogue lives in code like the app's demo data; move to a table once garages edit prices themselves
export const packages: ServicePackage[] = [
  ...carPrices.flatMap(([serviceClass, prices]) => [
    ...levels.map(([key, title, detail], i) => ({ id: `${serviceClass}-${key}`, title, detail, priceVnd: prices[i]!, serviceClass })),
    // shortcut: no Vietnamese market price found for a diagnostic scan; placeholder until a branch quotes it
    { id: `${serviceClass}-engine`, title: "Kiểm tra động cơ", detail: "Đọc lỗi bằng máy chẩn đoán, kiểm tra hệ thống đánh lửa và nhiên liệu.", priceVnd: 450_000, serviceClass },
  ]),
  { id: "motorbike-oil", title: "Thay nhớt", detail: "Thay nhớt động cơ (đã gồm nhớt phổ thông), kiểm tra nhanh phanh, lốp, đèn. Nên làm mỗi 1.500–2.000 km.", priceVnd: 200_000, serviceClass: "motorbike" },
  { id: "motorbike-basic", title: "Bảo dưỡng cơ bản", detail: "Thay nhớt, vệ sinh lọc gió, chỉnh phanh và xích/dây curoa, kiểm tra bugi, ắc quy.", priceVnd: 400_000, serviceClass: "motorbike" },
  { id: "motorbike-full", title: "Bảo dưỡng tổng quát", detail: "Bảo dưỡng 14 bước: vệ sinh kim phun/bình xăng con, nồi (xe ga), họng ga, thay nhớt và kiểm tra toàn bộ.", priceVnd: 650_000, serviceClass: "motorbike" },
  { id: "e-motorbike-check", title: "Kiểm tra định kỳ xe điện", detail: "Kiểm tra pin, động cơ, phanh, lốp và hệ thống điện. Chưa gồm phụ tùng thay thế (má phanh, lốp…).", priceVnd: 60_000, serviceClass: "electricMotorbike" },
];

const dailyHours = (openMinute: number, closeMinute: number): WeeklyHours =>
  Array.from({ length: 7 }, (): OpeningInterval[] => [[openMinute, closeMinute]]);
const mondayToSaturdayHours = (openMinute: number, closeMinute: number): WeeklyHours =>
  Array.from({ length: 7 }, (_, day): OpeningInterval[] => day === 0 ? [] : [[openMinute, closeMinute]]);
const weekdayHours = (openMinute: number, closeMinute: number, weekend: OpeningInterval[]): WeeklyHours =>
  Array.from({ length: 7 }, (_, day): OpeningInterval[] =>
    day === 0 || day === 6 ? weekend.map((interval) => [...interval] as OpeningInterval) : [[openMinute, closeMinute]]);

// Demo branches near each district centre; schedules are initialized in the database and editable by admins.
export const branches: Branch[] = [
  { id: "q7", name: "iVehicle Quận 7", address: "Quận 7, TP.HCM", openingHour: 8, closingHour: 20, latitude: 10.7340, longitude: 106.7215, weeklyHours: dailyHours(480, 1200) },
  { id: "q10", name: "iVehicle Quận 10", address: "Quận 10, TP.HCM", openingHour: 0, closingHour: 24, latitude: 10.7726, longitude: 106.6680, weeklyHours: dailyHours(0, 1440) },
  { id: "binh-tan", name: "iVehicle Bình Tân", address: "Quận Bình Tân, TP.HCM", openingHour: 8, closingHour: 18, latitude: 10.7652, longitude: 106.6039, weeklyHours: mondayToSaturdayHours(480, 1080) },
  { id: "phu-nhuan", name: "iVehicle Phú Nhuận", address: "Quận Phú Nhuận, TP.HCM", openingHour: 7, closingHour: 22, latitude: 10.7995, longitude: 106.6804, weeklyHours: dailyHours(420, 1320) },
  { id: "thu-duc", name: "iVehicle Thủ Đức", address: "TP. Thủ Đức, TP.HCM", openingHour: 9, closingHour: 21, latitude: 10.8500, longitude: 106.7718, weeklyHours: weekdayHours(540, 1260, [[480, 1320]]) },
];

/** Vietnam has no DST, so local time is always UTC+7. */
const vnOffsetHours = 7;
export const vnHour = (date: Date) => (date.getUTCHours() + vnOffsetHours) % 24;
function vnDayAndMinute(date: Date): { day: number; minute: number } {
  const local = new Date(date.getTime() + vnOffsetHours * 60 * 60_000);
  return { day: local.getUTCDay(), minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** Returns the open periods effective on this Vietnam calendar day, including overnight periods from the previous day. */
export function intervalsForDate(hours: WeeklyHours, date: Date): OpeningInterval[] {
  const { day } = vnDayAndMinute(date), current = hours[day] ?? [], previous = hours[(day + 6) % 7] ?? [];
  const intervals: OpeningInterval[] = [];
  for (const [open, close] of current) {
    if (open < close) intervals.push([open, close]);
    else intervals.push([open, 1440]);
  }
  for (const [open, close] of previous) {
    if (open > close && close > 0) intervals.push([0, close]);
  }
  return intervals.sort((a, b) => a[0] - b[0]);
}

export function isBranchOpenAt(hours: WeeklyHours, date: Date): boolean {
  const { minute } = vnDayAndMinute(date);
  return intervalsForDate(hours, date).some(([open, close]) => minute >= open && minute < close);
}

const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
export function branchHoursLabel(hours: WeeklyHours, date: Date): string {
  const intervals = intervalsForDate(hours, date);
  if (intervals.length === 0) return "Đóng cửa";
  if (intervals.length === 1 && intervals[0]![0] === 0 && intervals[0]![1] === 1440) return "24/24";
  return intervals.map(([open, close]) => `${clock(open)}–${clock(close)}`).join(", ");
}

export function branchWithHours(branch: Branch, weeklyHours: WeeklyHours, date: Date): Branch {
  const intervals = intervalsForDate(weeklyHours, date);
  return {
    ...branch,
    weeklyHours,
    openingHour: intervals.length ? Math.floor(intervals[0]![0] / 60) : 0,
    closingHour: intervals.length ? Math.ceil(intervals[intervals.length - 1]![1] / 60) : 0,
    hoursLabel: branchHoursLabel(weeklyHours, date),
  };
}

/** Night surcharge window 22:00–06:00 Vietnam time. */
export const isAfterHours = (date: Date) => { const h = vnHour(date); return h >= 22 || h < 6; };

export const needsTowing = (problem: RescueProblem) => problem === "towing" || problem === "accident" || problem === "evDepleted";

export function rescueEstimate(input: { distanceKm: number; vehicleType: VehicleType; problem: RescueProblem; afterHours: boolean }): number {
  const car = input.vehicleType === "car";
  const km = Math.max(0, input.distanceKm);
  let price: number;
  if (needsTowing(input.problem)) {
    price = car ? 550_000 + Math.max(0, km - 10) * 25_000 : 175_000 + Math.max(0, km - 5) * 15_000;
  } else if (car) {
    price = ({ battery: 200_000, wontStart: 200_000, flatTire: 250_000, outOfFuel: 125_000, locked: 425_000 } as Partial<Record<RescueProblem, number>>)[input.problem] ?? 200_000;
  } else {
    price = 75_000 + (({ battery: 100_000, flatTire: 75_000, wontStart: 150_000 } as Partial<Record<RescueProblem, number>>)[input.problem] ?? 100_000);
  }
  return Math.round(price + (input.afterHours ? (car ? 200_000 : 100_000) : 0));
}

// shortcut: straight line x 1.3 for road distance; switch to a routing API once branch coordinates are exact
export const roadFactor = 1.3;

export function straightLineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Nearest branch and estimated road km, rounded up to 0.1 km like the app. */
export function nearestBranch(latitude: number, longitude: number): { branch: Branch; roadKm: number } {
  const [best] = branches.map((branch) => ({ branch, roadKm: Math.ceil(straightLineKm(latitude, longitude, branch.latitude, branch.longitude) * roadFactor * 10) / 10 }))
    .sort((a, b) => a.roadKm - b.roadKm);
  return best!;
}

export function nearestOpenBranch(latitude: number, longitude: number, now = new Date(), availableBranches: Branch[] = branches): { branch: Branch; roadKm: number } | undefined {
  const openBranches = availableBranches.filter((branch) => isBranchOpenAt(branch.weeklyHours, now));
  const [best] = openBranches.map((branch) => ({ branch, roadKm: Math.ceil(straightLineKm(latitude, longitude, branch.latitude, branch.longitude) * roadFactor * 10) / 10 }))
    .sort((a, b) => a.roadKm - b.roadKm);
  return best;
}

/** A booking must start on the hour, inside opening hours (Vietnam time), in the future and within 30 days. */
export function isBookableSlot(startsAt: Date, branch: Branch, now = new Date()): boolean {
  return startsAt.getUTCMinutes() === 0 && startsAt.getUTCSeconds() === 0 && startsAt.getUTCMilliseconds() === 0
    && isBranchOpenAt(branch.weeklyHours, startsAt)
    && startsAt > now && startsAt.getTime() - now.getTime() <= 30 * 86_400_000;
}
