// Mastery (1.9.1): bronze to diamond for each weapon (your wins with it since the start of the game) and for each map in
// each ranked mode (your win %, over enough matches). Pure.
import type { MatchRow, Rule } from "../types.ts";
import { RANKED_RULES } from "../types.ts";
import type { Tier } from "./achievements.ts";

export const WEAPON_WINS: [Tier, number][] = [["b", 25], ["a", 100], ["o", 300], ["d", 1000]];
/** Bronze: wins. Then a win % over a number of matches. */
export const MAP_BRONZE = 5;
export const MAP_STEPS: { tier: Tier; rate: number; n: number }[] = [{ tier: "a", rate: 0.5, n: 20 }, { tier: "o", rate: 0.55, n: 30 }, { tier: "d", rate: 0.6, n: 40 }];

export type WeaponMastery = { id: string; name: string; wins: number; tier: Tier | null; next: { tier: Tier; at: number } | null; pct: number };

/** `known`: Nintendo's wins per weapon, since the start of the game. */
export function weaponMastery(rows: MatchRow[], known: { id: string; name: string; win: number }[]): WeaponMastery[] {
  const own = new Map<string, { n: number; name: string }>();
  for (const r of rows) if (r.outcome === "win") own.set(r.weaponId, { n: (own.get(r.weaponId)?.n ?? 0) + 1, name: r.weaponName });
  const all = new Map([...own].map(([id, x]) => [id, { wins: x.n, name: x.name }]));
  for (const k of known) if (k.win > 0) all.set(k.id, { wins: Math.max(k.win, all.get(k.id)?.wins ?? 0), name: k.name || all.get(k.id)?.name || "" });
  return [...all].map(([id, x]) => {
    const tier = WEAPON_WINS.filter(([, at]) => x.wins >= at).pop()?.[0] ?? null, up = WEAPON_WINS.find(([, at]) => x.wins < at);
    return { id, name: x.name, wins: x.wins, tier, next: up ? { tier: up[0], at: up[1] } : null, pct: up ? Math.floor(x.wins / up[1] * 100) : 100 };
  }).sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name));
}

export type MapCell = { rule: Rule; wins: number; n: number; rate: number | null; tier: Tier | null; next: { tier: Tier; wins?: number; rate?: number; n?: number } | null };
export type MapMastery = { id: string; name: string; cells: MapCell[]; score: number };
const RANK: Record<Tier, number> = { b: 1, a: 2, o: 3, d: 4 };

export function mapCell(rule: Rule, wins: number, n: number): MapCell {
  const rate = n ? wins / n : null;
  let tier: Tier | null = wins >= MAP_BRONZE ? "b" : null;
  for (const s of MAP_STEPS) if (n >= s.n && rate! >= s.rate) tier = s.tier;
  const up = MAP_STEPS.find((s) => RANK[s.tier] > (tier ? RANK[tier] : 0));
  return { rule, wins, n, rate, tier, next: !tier ? { tier: "b", wins: MAP_BRONZE } : up ? { tier: up.tier, rate: up.rate, n: up.n } : null };
}

/** Private battles are left out; the maps with the most colour come first. */
export function mapMastery(rows: MatchRow[]): MapMastery[] {
  const maps = new Map<string, { name: string; at: string; by: Map<Rule, { w: number; n: number }> }>();
  for (const r of rows) {
    if (r.mode === "private" || r.outcome === "excluded" || !(RANKED_RULES as Rule[]).includes(r.rule)) continue;
    const m = maps.get(r.stageId) ?? { name: r.stageName, at: r.playedAt, by: new Map() };
    maps.set(r.stageId, m);
    const c = m.by.get(r.rule) ?? { w: 0, n: 0 };
    c.n++;
    if (r.outcome === "win") c.w++;
    m.by.set(r.rule, c);
  }
  return [...maps].map(([id, m]) => {
    const cells = RANKED_RULES.map((rule) => mapCell(rule, m.by.get(rule)?.w ?? 0, m.by.get(rule)?.n ?? 0));
    return { id, name: m.name, cells, score: cells.reduce((a, c) => a + (c.tier ? RANK[c.tier] : 0) + (c.rate ?? 0) / 10, 0) };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}
