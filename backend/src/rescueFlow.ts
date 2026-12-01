// The rescue job state machine and the small calculations around it (distance, arrival radius, ETA, quote totals). Pure: no database.
import { TECH_ACCEPT_TIMEOUT_MIN } from "./dutyConfig.ts";

export const jobStatuses = ["requested", "assigned", "en_route", "on_site", "quote_review", "quote_sent", "in_progress", "awaiting_acceptance", "completed", "unresolved", "cancelled"] as const;
export type JobStatus = (typeof jobStatuses)[number];
export const finalStatuses: JobStatus[] = ["completed", "unresolved", "cancelled"];

/** Every allowed move, the one table both the routes and the tests use. Cancelling is listed separately: who may cancel depends on the role. */
export const transitions: Record<JobStatus, JobStatus[]> = {
  requested: ["assigned"],
  assigned: ["assigned", "requested", "en_route"],    // reassign; declined or timed out; accepted and setting off
  en_route: ["on_site"],
  on_site: ["quote_review", "unresolved"],            // quote after diagnosis; no contact / out of scope
  quote_review: ["quote_sent", "on_site", "in_progress"], // dispatch sends it on, or returns it (to where work stood)
  quote_sent: ["in_progress", "on_site"],             // customer approves, or rejects (back to where work stood)
  in_progress: ["quote_review", "awaiting_acceptance"], // extra cost needs a new quote; work handed over
  awaiting_acceptance: ["completed", "in_progress"],  // customer accepts, or reports a problem
  completed: [], unresolved: [], cancelled: [],
};
/** The owner can cancel until the technician sets off; dispatch can cancel any open job. */
export const ownerCancellable: JobStatus[] = ["requested", "assigned"];
export const staffCancellable = jobStatuses.filter((s) => !finalStatuses.includes(s));

export function canMove(from: string, to: string): boolean {
  return (transitions[from as JobStatus] ?? []).includes(to as JobStatus);
}

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180, earth = 6_371_000;
  const dLat = (b.latitude - a.latitude) * rad, dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(h));
}

/** "Đã đến" without a reason only within this radius of the scene. */
export const ARRIVAL_RADIUS_M = 100;
/** A technician who does not accept an assigned job within this time loses it back to the dispatch queue. */
export const ACCEPT_TIMEOUT_MS = TECH_ACCEPT_TIMEOUT_MIN * 60_000;
// shortcut: straight-line distance at a city average speed, no traffic; switch to a routing API if ETAs prove too optimistic.
const CITY_SPEED_KMH = 25, ROAD_FACTOR = 1.3;
export function etaMinutes(van: { latitude: number; longitude: number }, scene: { latitude: number; longitude: number }): number {
  const km = (distanceMeters(van, scene) / 1000) * ROAD_FACTOR;
  return Math.max(1, Math.round((km / CITY_SPEED_KMH) * 60));
}

export type QuoteLine = { kind: "labor" | "part" | "travel" | "towing"; title: string; quantity: number; unitPriceVnd: number };
export const quoteTotal = (lines: QuoteLine[]) => lines.reduce((sum, l) => sum + l.quantity * l.unitPriceVnd, 0);
export const quotePartsTotal = (lines: QuoteLine[]) => quoteTotal(lines.filter((l) => l.kind === "part"));

/** Paid in full, still owed, or more than owed (needs a check). */
export function paymentStatus(dueVnd: number, paidVnd: number): "none" | "pending" | "paid" | "over" {
  if (paidVnd === 0) return dueVnd === 0 ? "paid" : "none";
  return paidVnd < dueVnd ? "pending" : paidVnd === dueVnd ? "paid" : "over";
}
