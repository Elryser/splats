// Balance patches (spec §4.2 screen 5 and the common "patch" filter): a table of versions and dates.
import { winRate } from "./stats.ts";
import type { Outcome } from "../types.ts";

export type Patch = { version: string; date: string };

/** Ver. 12.0.0 was released on 17 November 2026 (Nintendo support page). 12.0.1 only fixed Series matchmaking. */
export const DEFAULT_PATCHES: Patch[] = [{ version: "12.0.0", date: "2026-11-17" }];

const VERSION_RE = /^\d{1,2}\.\d{1,2}\.\d{1,2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function cleanPatches(raw: unknown): Patch[] {
  if (!Array.isArray(raw)) return DEFAULT_PATCHES;
  const seen = new Set<string>();
  return raw
    .map((p) => ({ version: String(p?.version ?? "").trim(), date: String(p?.date ?? "").trim() }))
    .filter((p) => VERSION_RE.test(p.version) && DATE_RE.test(p.date) && !isNaN(Date.parse(p.date)))
    .filter((p) => !seen.has(p.version) && !!seen.add(p.version))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 40);
}

const iso = (d: string) => new Date(`${d}T00:00:00Z`).toISOString();

/** From the patch's date (UTC) up to the next patch's date. */
export function patchRange(patches: Patch[], version: string): { from: string; to?: string } | null {
  const i = patches.findIndex((p) => p.version === version);
  if (i < 0) return null;
  const next = patches[i + 1];
  return next ? { from: iso(patches[i].date), to: iso(next.date) } : { from: iso(patches[i].date) };
}

/** Win % per patch period; `version: null` is everything before the first patch of the table. */
export function byPatch(rows: { playedAt: string; outcome: Outcome }[], patches: Patch[]) {
  const bounds = [{ version: null as string | null, from: "" }, ...patches.map((p) => ({ version: p.version as string | null, from: iso(p.date) }))];
  return bounds.map((b, i) => {
    const to = bounds[i + 1]?.from;
    const inside = rows.filter((r) => {
      const t = new Date(r.playedAt).toISOString();
      return t >= b.from && (!to || t < to);
    });
    return { version: b.version, from: b.from || null, wr: winRate(inside) };
  }).filter((b) => b.wr.n > 0);
}
