import type { Queryable } from "./db.ts";
import { branchWithHours, branches, type Branch, type OpeningInterval, type WeeklyHours } from "./catalog.ts";

/** Reject malformed, overlapping, or out-of-range intervals before storing a weekly schedule. */
export function normalizeWeeklyHours(value: unknown): WeeklyHours | undefined {
  if (!Array.isArray(value) || value.length !== 7) return undefined;
  const result: WeeklyHours = [];
  const toSegments = (intervals: OpeningInterval[]) => intervals.flatMap(([open, close]) =>
    open < close ? [[open, close]] : [[open, 1440], ...(close > 0 ? [[0, close]] : [])]);
  for (const day of value) {
    if (!Array.isArray(day) || day.length > 8) return undefined;
    const intervals: OpeningInterval[] = [];
    for (const interval of day) {
      if (!Array.isArray(interval) || interval.length !== 2) return undefined;
      const [open, close] = interval;
      if (!Number.isInteger(open) || !Number.isInteger(close) || open < 0 || open >= 1440 || close < 0 || close > 1440 || open === close) return undefined;
      intervals.push([open, close]);
    }
    const segments = toSegments(intervals);
    segments.sort((a, b) => a[0]! - b[0]!);
    if (segments.some((segment, index) => index > 0 && segment[0]! < segments[index - 1]![1]!)) return undefined;
    result.push(intervals);
  }
  for (let day = 0; day < 7; day += 1) {
    const currentSegments = toSegments(result[day]!);
    const overnightCarry = result[(day + 6) % 7]!.filter(([open, close]) => open > close && close > 0).map(([, close]) => [0, close]);
    if (overnightCarry.some(([open, close]) => currentSegments.some(([start, end]) => start < close! && end! > open!))) return undefined;
  }
  return result;
}

function storedHours(value: unknown, branchId: string): WeeklyHours {
  let decoded = value;
  if (typeof value === "string") {
    try { decoded = JSON.parse(value); } catch { throw new Error(`Invalid stored opening hours for branch ${branchId}`); }
  }
  const hours = normalizeWeeklyHours(decoded);
  if (!hours) throw new Error(`Invalid stored opening hours for branch ${branchId}`);
  return hours;
}

export async function listBranches(queryable: Queryable, now: Date): Promise<Branch[]> {
  const { rows } = await queryable.query<{ branch_id: string; weekly_hours: unknown }>("select branch_id, weekly_hours from branch_opening_hours for share");
  const schedules = new Map(rows.map((row) => [row.branch_id, storedHours(row.weekly_hours, row.branch_id)]));
  return branches.map((branch) => {
    const hours = schedules.get(branch.id);
    if (!hours) throw new Error(`Missing opening hours for branch ${branch.id}`);
    return branchWithHours(branch, hours, now);
  });
}

export async function getBranch(queryable: Queryable, branchId: string, now: Date): Promise<Branch | undefined> {
  const branch = branches.find((item) => item.id === branchId);
  if (!branch) return undefined;
  const { rows } = await queryable.query<{ weekly_hours: unknown }>("select weekly_hours from branch_opening_hours where branch_id = $1 for share", [branchId]);
  if (!rows[0]) throw new Error(`Missing opening hours for branch ${branchId}`);
  return branchWithHours(branch, storedHours(rows[0].weekly_hours, branchId), now);
}
