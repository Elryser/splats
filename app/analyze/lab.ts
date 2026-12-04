// Build lab (spec §4.2 screen 7): builds detected from the gear of every match, journal tags,
// and a comparison that says when the sample is enough to conclude.
import { winRate, type WinRate } from "./stats.ts";
import type { GearPiece, Outcome, Power } from "../types.ts";

type Gear = { head: GearPiece; clothes: GearPiece; shoes: GearPiece };
export type LabRow = { key: string; outcome: Outcome; weaponId: string; weaponName: string; gear: Gear };
export type Ability = { key: string | null; name: string; ap: number };

const MAIN_AP = 10, SUB_AP = 3;
/** Fewest matches on each side before a comparison can conclude. */
export const MIN_SIDE = 20;

/** The build as ability points (main 10, sub 3): the same abilities on other pieces are the same build. */
export function buildSignature(gear: Gear): { sig: string; abilities: Ability[] } {
  const m = new Map<string, Ability>();
  const add = (p: Power, ap: number) => {
    const id = p.key ?? p.name;
    if (!id) return;
    const a = m.get(id) ?? { key: p.key, name: p.name, ap: 0 };
    a.ap += ap;
    m.set(id, a);
  };
  for (const g of [gear.head, gear.clothes, gear.shoes]) {
    add(g.main, MAIN_AP);
    for (const s of g.subs) add(s, SUB_AP);
  }
  const abilities = [...m.values()].sort((a, b) => b.ap - a.ap || a.name.localeCompare(b.name));
  const sig = [...m].map(([id, a]) => `${id}:${a.ap}`).sort().join("|");
  return { sig, abilities };
}

export function buildLab(rows: LabRow[]) {
  const m = new Map<string, { weaponId: string; weaponName: string; sig: string; abilities: Ability[]; rows: LabRow[] }>();
  for (const r of rows) {
    const b = buildSignature(r.gear);
    if (!b.sig) continue;
    const id = `${r.weaponId}/${b.sig}`;
    const e = m.get(id) ?? { weaponId: r.weaponId, weaponName: r.weaponName, sig: b.sig, abilities: b.abilities, rows: [] };
    e.rows.push(r);
    m.set(id, e);
  }
  const builds = [...m.values()].map((e) => {
    const wr = winRate(e.rows);
    return { id: `${e.weaponId}/${e.sig}`, weaponId: e.weaponId, weaponName: e.weaponName, abilities: e.abilities, n: wr.n, wr };
  }).filter((b) => b.n > 0).sort((a, b) => b.n - a.n);
  return { builds };
}

/** Two-proportion z-test. Concludes only with at least MIN_SIDE matches on each side. */
export function compare(a: WinRate, b: WinRate) {
  const diff = a.rate != null && b.rate != null ? a.rate - b.rate : null;
  const enough = a.n >= MIN_SIDE && b.n >= MIN_SIDE;
  let z: number | null = null;
  if (diff != null && a.n && b.n) {
    const p = (a.wins + b.wins) / (a.n + b.n);
    const se = Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n));
    z = se ? diff / se : 0;
  }
  return { diff, z, enough, significant: enough && z != null && Math.abs(z) >= 1.96 };
}

export const normTag = (t: string) => t.trim().toLowerCase();

/** Each journal tag set on matches: matches with it against the other matches of the filter. */
export function tagLab(rows: { key: string; outcome: Outcome }[], journal: { target: string; tag: string | null }[]) {
  const tags = new Map<string, Set<string>>();
  for (const j of journal) {
    if (!j.target.startsWith("match:") || !j.tag || !normTag(j.tag)) continue;
    const t = normTag(j.tag);
    tags.set(t, (tags.get(t) ?? new Set()).add(j.target.slice(6)));
  }
  return [...tags].map(([tag, keys]) => {
    const w = winRate(rows.filter((r) => keys.has(r.key)));
    const wo = winRate(rows.filter((r) => !keys.has(r.key)));
    return { tag, with: w, without: wo, verdict: compare(w, wo) };
  }).filter((t) => t.with.n > 0).sort((a, b) => b.with.n - a.with.n);
}
