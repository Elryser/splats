// Builds (1.3.20, ex-Lab): what your gear changes in your game, measured on your matches. Builds one sub apart
// are one build; stats per minute show an effect long before the win %; a difference is called only when it holds.
import { buildSignature, compare, type Ability } from "./lab.ts";
import { winRate, type WinRate } from "./stats.ts";
import type { GearPiece, Mode, Outcome, Rule } from "../types.ts";

type Gear = { head: GearPiece; clothes: GearPiece; shoes: GearPiece };
export type BuildMatch = {
  key: string;
  playedAt: string;
  mode: Mode;
  rule: Rule;
  outcome: Outcome;
  durationSec: number;
  kills: number | null;
  deaths: number | null;
  specials: number | null;
  paint: number | null;
  gear: Gear;
  xpBefore: number | null;
  xpAfter: number | null;
  /** Open power after the match (Anarchy Open), and the weapon's Series power (Anarchy Series). */
  anarchyPower: number | null;
  seriesPower: number | null;
};
export type StatKey = "deaths" | "specials" | "paint";
export const STATS: StatKey[] = ["specials", "deaths", "paint"];
/** Fewer deaths is better; more specials and paint are. */
const LOWER_IS_BETTER: Record<StatKey, boolean> = { deaths: true, specials: false, paint: false };
/** Matches on each side before a stat difference can be called. */
export const MIN_STAT = 10;
/** Matches before a build's win % or a trial is worth a verdict. */
export const TRIAL_TARGET = 30;
/** A build worn fewer matches in a row than this melts into the one before on the XP band. */
export const MIN_RUN = 5;

const apMap = (gear: Gear) => new Map(buildSignature(gear).abilities.map((a) => [a.key ?? a.name, a]));

/** Same build when at most one sub (3 points) moved: half the total point difference is 3 or less. */
export function closeBuilds(a: Gear, b: Gear): boolean {
  return apDistance(apMap(a), apMap(b)) <= 3;
}
function apDistance(a: Map<string, Ability>, b: Map<string, Ability>) {
  let d = 0;
  for (const id of new Set([...a.keys(), ...b.keys()])) d += Math.abs((a.get(id)?.ap ?? 0) - (b.get(id)?.ap ?? 0));
  return d / 2;
}

export type Cluster = { id: string; abilities: Ability[]; n: number; variants: number; rows: BuildMatch[] };

/** Builds of the matches, the most played first; each match's build id in byKey. */
export function clusterBuilds(rows: BuildMatch[]): { clusters: Cluster[]; byKey: Map<string, string> } {
  const exact = new Map<string, { sig: string; abilities: Ability[]; map: Map<string, Ability>; rows: BuildMatch[] }>();
  for (const r of rows) {
    const b = buildSignature(r.gear);
    if (!b.sig) continue;
    const e = exact.get(b.sig) ?? { sig: b.sig, abilities: b.abilities, map: apMap(r.gear), rows: [] };
    e.rows.push(r);
    exact.set(b.sig, e);
  }
  const sorted = [...exact.values()].sort((a, b) => b.rows.length - a.rows.length || a.sig.localeCompare(b.sig));
  const clusters: (Cluster & { map: Map<string, Ability> })[] = [];
  for (const e of sorted) {
    const home = clusters.find((c) => apDistance(c.map, e.map) <= 3);
    if (home) {
      home.rows.push(...e.rows);
      home.variants++;
    } else clusters.push({ id: e.sig, abilities: e.abilities, map: e.map, n: 0, variants: 1, rows: [...e.rows] });
  }
  const byKey = new Map<string, string>();
  for (const c of clusters) {
    c.n = c.rows.length;
    c.rows.sort((a, b) => a.playedAt.localeCompare(b.playedAt));
    for (const r of c.rows) byKey.set(r.key, c.id);
  }
  clusters.sort((a, b) => b.n - a.n);
  return { clusters: clusters.map(({ map: _m, ...c }) => c), byKey };
}

const minutes = (r: { durationSec: number }) => Math.max(r.durationSec, 30) / 60;
type StatRow = { durationSec: number; deaths: number | null; specials: number | null; paint: number | null };
const has = (r: StatRow, s: StatKey) => r[s] != null && r.durationSec > 0;

/** The stat per minute over the matches, weighted by their length. */
export function perMin(rows: StatRow[], s: StatKey): number | null {
  const ok = rows.filter((r) => has(r, s));
  const min = ok.reduce((t, r) => t + minutes(r), 0);
  return min ? Math.round((ok.reduce((t, r) => t + (r[s] as number), 0) / min) * 100) / 100 : null;
}
const rates = (rows: StatRow[], s: StatKey) => rows.filter((r) => has(r, s)).map((r) => (r[s] as number) / minutes(r));
function meanVar(x: number[]) {
  const mu = x.reduce((a, b) => a + b, 0) / x.length;
  return { mu, v: x.length > 1 ? x.reduce((a, b) => a + (b - mu) ** 2, 0) / (x.length - 1) : 0 };
}

export type StatVerdict = "better" | "worse" | "same" | "few";
export type StatCompare = { a: number | null; b: number | null; delta: number | null; verdict: StatVerdict };

/** a against b on one stat: Welch's test on the matches' per-minute values, with MIN_STAT matches on each side. */
export function compareStat(a: StatRow[], b: StatRow[], s: StatKey): StatCompare {
  const va = perMin(a, s), vb = perMin(b, s);
  const delta = va != null && vb ? Math.round(((va - vb) / vb) * 100) / 100 : null;
  const ra = rates(a, s), rb = rates(b, s);
  if (ra.length < MIN_STAT || rb.length < MIN_STAT) return { a: va, b: vb, delta, verdict: "few" };
  const x = meanVar(ra), y = meanVar(rb);
  const diff = x.mu - y.mu;
  const se = Math.sqrt(x.v / ra.length + y.v / rb.length);
  const sure = se ? Math.abs(diff / se) >= 1.96 : diff !== 0;
  const good = LOWER_IS_BETTER[s] ? diff < 0 : diff > 0;
  return { a: va, b: vb, delta, verdict: !sure ? "same" : good ? "better" : "worse" };
}

const statsOf = (a: StatRow[], b: StatRow[]) =>
  Object.fromEntries(STATS.map((s) => [s, compareStat(a, b, s)])) as Record<StatKey, StatCompare>;

/** The win % of a against b: "few" under TRIAL_TARGET on a side, else better / worse / same. */
export function wrVerdict(a: WinRate, b: WinRate): StatVerdict {
  if (a.n < TRIAL_TARGET || b.n < TRIAL_TARGET) return "few";
  const c = compare(a, b);
  return !c.significant ? "same" : (c.diff ?? 0) > 0 ? "better" : "worse";
}

/** The abilities that differ from `from` to `to`, biggest change first, gains before losses. */
export function abilityDiff(from: Ability[], to: Ability[]): Ability[] {
  const a = new Map(from.map((x) => [x.key ?? x.name, x])), b = new Map(to.map((x) => [x.key ?? x.name, x]));
  const out: Ability[] = [];
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const d = (b.get(id)?.ap ?? 0) - (a.get(id)?.ap ?? 0);
    const x = b.get(id) ?? a.get(id)!;
    if (d) out.push({ key: x.key, name: x.name, ap: d });
  }
  return out.sort((x, y) => Math.abs(y.ap) - Math.abs(x.ap) || y.ap - x.ap || x.name.localeCompare(y.name));
}

/** Each build of the weapon: its stats against the weapon's other matches. */
export function buildRows(rows: BuildMatch[]) {
  const { clusters } = clusterBuilds(rows);
  return clusters.map((c) => {
    const keys = new Set(c.rows.map((r) => r.key));
    const rest = rows.filter((r) => !keys.has(r.key));
    const wr = winRate(c.rows);
    return {
      id: c.id, abilities: c.abilities, n: c.n, variants: c.variants, wr,
      wrVerdict: wrVerdict(wr, winRate(rest)),
      stats: statsOf(c.rows, rest),
      first: c.rows[0]?.playedAt ?? null,
      last: c.rows.at(-1)?.playedAt ?? null,
      recent: c.rows.slice(-10).reverse().map((r) => ({ key: r.key, playedAt: r.playedAt, outcome: r.outcome, rule: r.rule, mode: r.mode })),
    };
  });
}

/** A against B: the abilities that change, each stat, the win %, and the win % by rule (10 matches a side). */
export function compareBuilds(a: BuildMatch[], b: BuildMatch[], aAb: Ability[], bAb: Ability[]) {
  const wa = winRate(a), wb = winRate(b);
  const rules = [...new Set([...a, ...b].map((r) => r.rule))];
  return {
    diff: abilityDiff(aAb, bAb),
    stats: statsOf(b, a), // read as "B against A"
    wr: { a: wa, b: wb, verdict: wrVerdict(wb, wa) },
    byRule: rules.map((rule) => {
      const ra = winRate(a.filter((r) => r.rule === rule)), rb = winRate(b.filter((r) => r.rule === rule));
      return { rule, a: ra.n >= MIN_STAT ? ra : null, b: rb.n >= MIN_STAT ? rb : null, verdict: wrVerdict(rb, ra) };
    }).sort((x, y) => (y.a?.n ?? 0) + (y.b?.n ?? 0) - (x.a?.n ?? 0) - (x.b?.n ?? 0)),
  };
}

/**
 * The build being tried: the one of the latest match, when it has fewer than TRIAL_TARGET matches and another build
 * (the usual one, the most played) has at least MIN_STAT. Its stats against the usual build's.
 */
export function currentTrial(rows: BuildMatch[]) {
  const sorted = [...rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const last = sorted.at(-1);
  if (!last) return null;
  const { clusters, byKey } = clusterBuilds(sorted);
  const cur = clusters.find((c) => c.id === byKey.get(last.key));
  const usual = clusters.find((c) => c.id !== cur?.id && c.n >= MIN_STAT);
  if (!cur || !usual || cur.n >= TRIAL_TARGET) return null;
  const wr = winRate(cur.rows);
  return {
    id: cur.id, abilities: cur.abilities, usualId: usual.id, usual: usual.abilities,
    n: cur.n, target: TRIAL_TARGET, since: cur.rows[0].playedAt, wins: wr.wins, losses: wr.losses,
    diff: abilityDiff(usual.abilities, cur.abilities),
    stats: statsOf(cur.rows, usual.rows),
    wrVerdict: wrVerdict(wr, winRate(usual.rows)),
  };
}

export type OtherRow = StatRow & { gear: Gear; outcome: Outcome };

/** The other players of the weapon in your matches, grouped by their two main abilities (points, then name). */
export function otherBuilds(rows: OtherRow[]) {
  const groups = new Map<string, { abilities: Ability[][]; rows: OtherRow[] }>();
  for (const r of rows) {
    const ab = buildSignature(r.gear).abilities.filter((a) => a.ap > 0).slice(0, 2);
    if (ab.length < 2) continue;
    const id = ab.map((a) => a.key ?? a.name).join("+");
    const g = groups.get(id) ?? { abilities: [], rows: [] };
    g.abilities.push(ab);
    g.rows.push(r);
    groups.set(id, g);
  }
  const n = [...groups.values()].reduce((t, g) => t + g.rows.length, 0);
  const median = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor((x.length - 1) / 2)];
  return {
    n,
    groups: [...groups].map(([id, g]) => ({
      id,
      abilities: g.abilities[0].map((a, i) => ({ key: a.key, name: a.name, ap: median(g.abilities.map((x) => x[i].ap)) })),
      n: g.rows.length,
      share: n ? g.rows.length / n : 0,
      wr: winRate(g.rows),
      specials: perMin(g.rows, "specials"),
      deaths: perMin(g.rows, "deaths"),
      paint: perMin(g.rows, "paint"),
      rows: g.rows,
    })).sort((a, b) => b.n - a.n),
  };
}

/** The two main abilities of a build, as otherBuilds keys them. */
export const topTwoId = (abilities: Ability[]) => abilities.filter((a) => a.ap > 0).slice(0, 2).map((a) => a.key ?? a.name).join("+");

export type Effect = { key: string | null; name: string; verdict: "effect" | "none" | "flat"; stat: StatKey | null; perTen: number | null; better: boolean | null };

/**
 * What 10 points of each ability change, over your matches with the weapon: the slope of each stat per minute on
 * the ability's points, the stat with the strongest sure slope. "flat" when the ability never varied (at least two
 * levels with MIN_STAT matches each are needed). Abilities changed together mix: the page says so.
 */
export function abilityEffects(rows: BuildMatch[]): Effect[] {
  const maps = rows.map((r) => ({ r, ap: apMap(r.gear) }));
  const all = new Map<string, Ability>();
  for (const { ap } of maps) for (const [id, a] of ap) if (!all.has(id)) all.set(id, a);
  const out: Effect[] = [];
  for (const [id, a] of all) {
    const levels = new Map<number, number>();
    for (const { ap } of maps) {
      const v = ap.get(id)?.ap ?? 0;
      levels.set(v, (levels.get(v) ?? 0) + 1);
    }
    const base = { key: a.key, name: a.name };
    if ([...levels.values()].filter((c) => c >= MIN_STAT).length < 2) {
      out.push({ ...base, verdict: "flat", stat: null, perTen: null, better: null });
      continue;
    }
    let best: Effect | null = null, bestT = 0;
    for (const s of STATS) {
      const pts = maps.filter(({ r }) => has(r, s)).map(({ r, ap }) => ({ x: ap.get(id)?.ap ?? 0, y: (r[s] as number) / minutes(r) }));
      if (pts.length < 2 * MIN_STAT) continue;
      const mx = pts.reduce((t, p) => t + p.x, 0) / pts.length, my = pts.reduce((t, p) => t + p.y, 0) / pts.length;
      const sxx = pts.reduce((t, p) => t + (p.x - mx) ** 2, 0);
      if (!sxx) continue;
      const slope = pts.reduce((t, p) => t + (p.x - mx) * (p.y - my), 0) / sxx;
      const resid = pts.reduce((t, p) => t + (p.y - my - slope * (p.x - mx)) ** 2, 0) / Math.max(1, pts.length - 2);
      const se = Math.sqrt(resid / sxx);
      const tStat = se ? Math.abs(slope / se) : slope ? Infinity : 0;
      if (tStat >= 1.96 && tStat > bestT) {
        bestT = tStat;
        const perTen = Math.round(slope * 10 * (s === "paint" ? 1 : 100)) / (s === "paint" ? 1 : 100);
        best = { ...base, verdict: "effect", stat: s, perTen, better: LOWER_IS_BETTER[s] ? slope < 0 : slope > 0 };
      }
    }
    out.push(best ?? { ...base, verdict: "none", stat: null, perTen: null, better: null });
  }
  const order = { effect: 0, none: 1, flat: 2 };
  return out.sort((a, b) => order[a.verdict] - order[b.verdict] || a.name.localeCompare(b.name));
}

export type CurveMetric = "xp" | "series" | "open" | "net";
const X_RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];

/**
 * The line under which the band of builds is drawn (1.3.21), by the Analysis page's mode: X → XP of one rule;
 * Anarchy → Series power (the weapon's own) or Open power; All → the running win-loss over X and Anarchy
 * (+1 a win, −1 a loss), Turf and Private left out; Turf or Private alone → no curve.
 */
export function buildCurve(rows: BuildMatch[], byKey: Map<string, string>, q: { group?: string | null; curve?: string | null; rule?: string | null }) {
  const pt = (r: BuildMatch, v: number) => ({ key: r.key, at: r.playedAt, xp: v, build: byKey.get(r.key) ?? null });
  const group = q.group ?? "all";
  if (group === "x") {
    const xRows = rows.filter((r) => r.mode === "x" && (r.xpAfter ?? r.xpBefore) != null);
    const rules = X_RULES.filter((r) => xRows.some((x) => x.rule === r));
    const count = (r: Rule) => xRows.filter((x) => x.rule === r).length;
    const rule = rules.includes(q.rule as Rule) ? q.rule as Rule : [...rules].sort((a, b) => count(b) - count(a))[0] ?? null;
    return { metric: "xp" as CurveMetric, choices: [], rules, rule, points: xRows.filter((r) => r.rule === rule).map((r) => pt(r, (r.xpAfter ?? r.xpBefore)!)) };
  }
  if (group === "anarchy") {
    const metric: CurveMetric = q.curve === "open" ? "open" : "series";
    const pts = metric === "series"
      ? rows.filter((r) => r.mode === "anarchy_series" && r.seriesPower != null).map((r) => pt(r, r.seriesPower!))
      : rows.filter((r) => r.mode === "anarchy_open" && r.anarchyPower != null).map((r) => pt(r, r.anarchyPower!));
    return { metric, choices: ["series", "open"], rules: [], rule: null, points: pts };
  }
  if (group === "all") {
    let net = 0;
    const pts = rows.filter((r) => ["x", "anarchy_open", "anarchy_series"].includes(r.mode) && r.outcome !== "excluded")
      .map((r) => pt(r, (net += r.outcome === "win" ? 1 : -1)));
    return { metric: "net" as CurveMetric, choices: [], rules: [], rule: null, points: pts };
  }
  return { metric: null, choices: [], rules: [], rule: null, points: [] };
}

export type { Ability };
