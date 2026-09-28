// The "protected today" counter. It is stored as { date, counts } so it can
// reset itself when the day changes — it used to be a bare running total that
// kept growing forever while the popup called it "today".

import type { DataType } from "@core/detector/types";

export interface DetectionStats {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  counts: Partial<Record<DataType, number>>;
}

export const STATS_KEY = "detectionsToday";

/** The local (not UTC) calendar date: "today" means the user's today. */
export function localDateKey(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function readCounts(value: unknown): Partial<Record<DataType, number>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const out: Partial<Record<DataType, number>> = {};
  for (const [key, count] of Object.entries(value)) {
    if (typeof count === "number" && Number.isFinite(count) && count >= 0) out[key as DataType] = count;
  }
  return out;
}

/**
 * The stored stats if they are for today, otherwise an empty day. Anything of
 * the wrong shape — including the old bare-counts format, which has no date —
 * counts as an earlier day and starts over.
 */
export function statsForToday(stored: unknown, now: Date): DetectionStats {
  const today = localDateKey(now);
  if (typeof stored === "object" && stored !== null && !Array.isArray(stored)) {
    const s = stored as { date?: unknown; counts?: unknown };
    if (s.date === today) return { date: today, counts: readCounts(s.counts) };
  }
  return { date: today, counts: {} };
}

export function addDetections(stored: unknown, add: Partial<Record<DataType, number>>, now: Date): DetectionStats {
  const current = statsForToday(stored, now);
  const counts = { ...current.counts };
  for (const [type, n] of Object.entries(add)) {
    counts[type as DataType] = (counts[type as DataType] ?? 0) + (n ?? 0);
  }
  return { date: current.date, counts };
}

export function totalProtected(stats: DetectionStats): number {
  return Object.values(stats.counts).reduce<number>((sum, n) => sum + (n ?? 0), 0);
}
