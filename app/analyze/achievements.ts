// Achievements (1.9; 50 more lines in 1.9.9): 103 lines of 4, from bronze to diamond (the game's own badges since 1.9.1). Everything is counted from what SPLATS keeps (matches,
// sets, reviews, goals) and from what Nintendo tells since the start of the game (wins per weapon, best rank, best X
// Power): what was done before SPLATS counts too, only its date is unknown. Pure: the caller reads the database, and
// app/coach/achievements.ts decides what is announced.
import type { MatchRow, Rule } from "../types.ts";
import { RANKED_RULES } from "../types.ts";
import type { TeamRow } from "./performance.ts";
import { buildSessions } from "./sessions.ts";
import { xSetList } from "./set_stakes.ts";
import { anarchySeries } from "./anarchy_series.ts";
import { medalsOf } from "./medals.ts";
import { seasonOf } from "./seasons.ts";
import { RANK_NAMES } from "./rank_points.ts";
import { weaponClass } from "./weapon_class.ts";
import { type GoalEntry, goalProgress, goalsAt } from "./session_goal.ts";
import type { DeathReviews } from "./deaths.ts";
import type { Goals } from "./goals.ts";
import { buildSets, playerId, SET_GAP_MIN } from "../team/sets.ts";

export const TIERS = ["b", "a", "o", "d"] as const;
export type Tier = typeof TIERS[number];
export const POINTS: Record<Tier, number> = { b: 10, a: 20, o: 40, d: 100 };
export const FAMILIES = ["feats", "x", "anarchy", "places", "sessions", "team", "revenge", "more", "secret"] as const;
export type Family = typeof FAMILIES[number];

/** What Nintendo knows since the start of the game; every part can be missing. */
export type GameTotals = {
  wins?: number | null;
  /** Best Anarchy rank ever reached. */
  rankMax?: string | null;
  /** Best X Power and best X Ranking position, per rule. */
  xMax?: Partial<Record<Rule, { power?: number | null; rank?: number | null }>>;
  seriesPower?: number | null;
  /** Wins per weapon id. */
  weapons?: { id: string; win: number }[];
  /** "stageId|rule" where a match was won. */
  places?: string[];
  /** The game's badges you have, and the stars of each weapon (1.9.1). */
  badges?: number;
  stars?: number[];
};
export type AchInput = {
  rows: MatchRow[];
  /** The 8 players of every match. */
  team: TeamRow[];
  now: Date;
  gapMin: number;
  /** Medal name → award id. */
  medals: Map<string, string>;
  reviews: DeathReviews;
  journal: { target: string; at: string }[];
  xpGoals: Goals;
  goals: GoalEntry[];
  game: GameTotals;
};

/** Where a number stands, with the moment it reached each value: it only goes up. */
export class Meter {
  private own = 0;
  private known = 0;
  private log: { v: number; at: string; key?: string }[] = [];
  up(v: number | null | undefined, at: string, key?: string) {
    if (v == null || !(v > this.own)) return;
    this.own = v;
    this.log.push({ v, at, key });
  }
  add(at: string, key?: string) {
    this.up(this.own + 1, at, key);
  }
  /** What Nintendo tells: reached, at a date nobody knows. */
  base(v: number | null | undefined) {
    if (v != null && v > this.known) this.known = v;
    return this;
  }
  get value() {
    return Math.max(this.own, this.known);
  }
  /** How many times it went up between two moments: the season's own share (1.9.1). */
  during(from: string, to: string) {
    return this.log.filter((x) => x.at >= from && x.at < to).length;
  }
  reach(target: number): { at: string | null; key?: string } | null {
    const hit = this.log.find((x) => x.v >= target);
    return hit ? { at: hit.at, key: hit.key } : this.known >= target ? { at: null } : null;
  }
}
type Four = [Meter, Meter, Meter, Meter];
type Meters = Record<string, Meter | Four>;

export type Line = {
  id: string;
  fam: Family;
  /** What each badge shows: the number to beat. */
  marks: [string, string, string, string];
  targets: [number, number, number, number];
  /** What the sentence says in place of the target ("1:30", "S+10"). */
  say?: [string | number, string | number, string | number, string | number];
  /** Progress starts from the step before, not from zero: 2000 to 2200 is the way, not 0 to 2200. */
  from?: number;
};
const nums = (...n: [number, number, number, number]) => n.map(String) as Line["marks"];
const line = (id: string, fam: Family, targets: Line["targets"], marks: Line["marks"] = nums(...targets), more: Partial<Line> = {}): Line => ({ id, fam, targets, marks, ...more });
const X4 = [1600, 1800, 2000, 2200] as const, KO = [180, 120, 90, 60] as const;

export const LINES: Line[] = [
  line("kills", "feats", [10, 15, 20, 25]),
  line("alive", "feats", [1, 1, 1, 5], ["3", "1", "0", "0×5"]),
  line("assists", "feats", [5, 8, 11, 15], ["+5", "+8", "+11", "+15"]),
  line("specials", "feats", [4, 5, 7, 9], ["4 SP", "5 SP", "7 SP", "9 SP"]),
  line("paint", "feats", [1200, 1500, 1700, 2000]),
  line("ko", "feats", [1, 1, 1, 1], ["3:00", "2:00", "1:30", "1:00"], { say: ["3:00", "2:00", "1:30", "1:00"] }),
  line("first", "feats", [1, 10, 50, 150]),
  line("medals", "feats", [1, 1, 100, 500], ["3", "3/3", "100", "500"]),
  line("objective", "feats", [10, 50, 150, 400]),

  line("xp", "x", [1800, 2000, 2200, 2400], undefined, { from: 1500, say: ["1800", "2000", "2200", "2400"] }),
  line("x4", "x", [4, 4, 4, 4], ["4×1.6k", "4×1.8k", "4×2k", "4×2.2k"], { say: ["1600", "1800", "2000", "2200"] }),
  line("clean", "x", [1, 10, 30, 80], ["3–0", "10", "30", "80"]),
  line("comeback", "x", [1, 1, 5, 15], ["0–1", "0–2", "5", "15"]),
  line("decisive", "x", [1, 10, 40, 100], ["2–2", "10", "40", "100"]),
  line("setrun", "x", [2, 3, 6, 9]),
  line("xpday", "x", [20, 50, 100, 150], ["+20", "+50", "+100", "+150"]),
  line("crown", "x", [1, 1, 10, 30], ["T500", "TOP", "10", "30"]),
  line("summit", "x", [1, 1, 1, 1], ["XP", "100%", "MAX", "500"]),

  line("rank", "anarchy", [1, 1, 10, 50], ["S", "S+", "S+10", "S+50"], { say: ["S", "S+", "S+10", "S+50"] }),
  line("series", "anarchy", [1, 10, 50, 150], ["5", "10", "50", "150"]),
  line("flawless", "anarchy", [1, 1, 1, 5], ["5–2", "5–1", "5–0", "5–0×5"]),
  line("power", "anarchy", [1800, 2000, 2200, 2400], undefined, { from: 1500, say: ["1800", "2000", "2200", "2400"] }),

  line("maps", "places", [10, 20, 25, 100]), // the 25 maps, and the 4 ranked modes on each
  line("home", "places", [1, 3, 8, 15], ["60%", "3×60", "8×60", "15×60"]),
  line("weapons", "places", [10, 25, 50, 100]),
  line("main", "places", [50, 200, 500, 1000]),
  line("classes", "places", [3, 6, 11, 11], ["3", "6", "11", "20"]),
  line("modes", "places", [1, 5, 20, 60], ["4/4", "5", "20", "60"]),
  line("nemesis", "places", [5, 20, 50, 100]),

  line("streak", "sessions", [3, 6, 10, 15]),
  line("net", "sessions", [4, 8, 12, 16], ["+4", "+8", "+12", "+16"]),
  line("stop", "sessions", [1, 5, 20, 50], ["STOP", "5", "20", "50"]),
  line("rebound", "sessions", [1, 1, 5, 15], ["−3", "+1", "5", "15"]),
  line("green", "sessions", [2, 4, 7, 12]),
  line("promise", "sessions", [1, 10, 30, 100]),

  line("scrims", "team", [1, 10, 50, 150]),
  line("bo", "team", [1, 1, 1, 10], ["BO3", "BO5", "BO7", "10×7"], { say: ["3", "5", "7", "7"] }),
  line("fight", "team", [1, 1, 1, 5], ["0–1", "2–2", "0–2", "×5"]),
  line("crew", "team", [5, 20, 50, 100]),
  line("mvp", "team", [1, 5, 20, 50], ["MVP", "5", "20", "50"]),

  line("revenge", "revenge", [1, 3, 6, 10]),
  line("review", "revenge", [1, 10, 30, 100]),
  line("fewer", "revenge", [0.3, 0.5, 1, 1.5], ["−0.3", "−0.5", "−1", "−1.5"]),
  line("progress", "revenge", [10, 1, 2, 4], ["10", "+", "++", "4×+"]),

  line("fest", "more", [1, 10, 3, 100]),
  line("weeks", "more", [4, 8, 26, 52]),
  line("wins", "more", [100, 500, 1500, 5000]),
  line("badges", "more", [50, 150, 300, 600]),
  line("stars5", "places", [1, 5, 15, 40], ["5★", "5×5★", "15×5★", "40×5★"]),
  line("stars10", "places", [1, 2, 4, 8], ["10★", "2×10★", "4×10★", "8×10★"]),

  // 1.9.9: 50 more lines. They add up over time, where the first ones reward one feat.
  line("sumk", "feats", [1000, 5000, 15000, 40000], ["1k", "5k", "15k", "40k"]),
  line("suma", "feats", [500, 2000, 6000, 15000], ["500", "2k", "6k", "15k"]),
  line("sums", "feats", [300, 1500, 5000, 12000], ["300", "1.5k", "5k", "12k"]),
  line("sump", "feats", [100_000, 500_000, 2_000_000, 5_000_000], ["100k", "500k", "2M", "5M"]),
  line("few", "feats", [5, 25, 80, 200]),
  line("calm", "feats", [3, 6, 10, 20]),
  line("tenk", "feats", [10, 50, 200, 500]),
  line("ratio", "feats", [10, 50, 150, 400]),
  line("kos", "feats", [10, 50, 200, 500]),
  line("tripleg", "feats", [3, 10, 30, 80]),
  line("topk", "feats", [5, 25, 100, 300]),
  line("topp", "feats", [5, 25, 100, 300]),
  line("tops", "feats", [5, 25, 100, 300]),

  line("xwins", "x", [50, 200, 600, 1500]),
  line("xsets", "x", [10, 50, 150, 400]),
  line("xmodes", "x", [2, 5, 15, 40]),
  line("xpnew", "x", [5, 20, 60, 150]),
  line("xdays", "x", [5, 25, 80, 200]),

  line("openw", "anarchy", [25, 100, 300, 800]),
  line("seriesw", "anarchy", [25, 100, 300, 800]),
  line("rankpts", "anarchy", [200, 1000, 3000, 8000], ["+200", "+1k", "+3k", "+8k"]),
  line("openrun", "anarchy", [3, 5, 8, 12]),
  line("seriesrun", "anarchy", [2, 4, 7, 12]),

  line("zonesw", "places", [25, 100, 300, 800]),
  line("towerw", "places", [25, 100, 300, 800]),
  line("rainw", "places", [25, 100, 300, 800]),
  line("clamsw", "places", [25, 100, 300, 800]),
  line("stagew", "places", [10, 40, 100, 250]),
  line("tenmaps", "places", [3, 8, 15, 25]),
  line("deep", "places", [2, 5, 10, 20]),
  line("spec", "places", [5, 9, 13, 18]),
  line("foew", "places", [30, 60, 90, 120]),

  line("days", "sessions", [10, 50, 150, 365]),
  line("wstart", "sessions", [5, 25, 80, 200]),
  line("wend", "sessions", [5, 25, 80, 200]),
  line("posi", "sessions", [5, 25, 80, 200]),
  line("strong", "sessions", [2, 10, 30, 80]),
  line("unbeaten", "sessions", [2, 5, 12, 30]),
  line("weekend", "sessions", [10, 50, 200, 500]),
  line("morning", "sessions", [5, 20, 60, 150]),

  line("privw", "team", [5, 30, 100, 300]),
  line("setsw", "team", [2, 10, 40, 120]),
  line("swept", "team", [2, 8, 25, 60]),
  line("mate", "team", [5, 30, 100, 300]),
  line("faces", "team", [100, 500, 2000, 5000]),

  line("back", "revenge", [10, 50, 200, 600]),
  line("close", "revenge", [3, 15, 50, 150]),
  line("same", "revenge", [3, 15, 50, 120]),

  line("turfw", "more", [25, 100, 300, 800]),
  line("over", "more", [3, 15, 50, 120]),

  line("s1", "secret", [1, 1, 1, 1], ["?", "?", "?", "?"]),
  line("s2", "secret", [1, 1, 1, 1], ["?", "?", "?", "?"]),
  line("s3", "secret", [1, 1, 1, 1], ["?", "?", "?", "?"]),
];

export type Achievement = {
  id: string;
  line: string;
  fam: Family;
  tier: Tier;
  mark: string;
  say: string | number;
  value: number;
  max: number;
  /** 0 to 100, for the outline of the badge. */
  pct: number;
  done: boolean;
  /** When it was reached; null when only Nintendo's totals say so. */
  at: string | null;
  /** The match that did it, when it is one. */
  key: string | null;
};
export const achId = (line: string, tier: Tier) => `${line}.${tier}`;
export const ACH_IDS = LINES.flatMap((l) => TIERS.map((t) => achId(l.id, t)));

/** Lines whose four steps are different deeds. */
const STEPS = new Set(["alive", "ko", "medals", "x4", "comeback", "crown", "summit", "rank", "flawless", "maps", "classes", "rebound", "bo", "fight", "progress", "fest", "s1", "s2", "s3"]);
const DAY = 86_400_000;
/** The PC's own day, as a number. */
const dayNo = (iso: string) => {
  const d = new Date(iso);
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / DAY);
};
/** Weeks start on a Monday (1970-01-01 was a Thursday). */
const weekNo = (iso: string) => Math.floor((dayNo(iso) + 3) / 7);
const r1 = (v: number) => Math.round(v * 10) / 10;
const ranked = (r: Rule) => (RANKED_RULES as Rule[]).includes(r);
/** A map is a weak spot from this many matches, this far under your average; taken back over as many again. */
const WEAK_MIN = 12, WEAK_GAP = 0.1, BACK_MIN = 10;
const RULE_LINES: Partial<Record<Rule, string>> = { zones: "zonesw", tower: "towerw", rainmaker: "rainw", clams: "clamsw" };
const MODE_LINES: Partial<Record<MatchRow["mode"], string>> = { x: "xwins", anarchy_open: "openw", anarchy_series: "seriesw", private: "privw", turf: "turfw" };
/** Fewer deaths: the last matches against all the ones before them. */
const FEWER = 50;

export function measure(d: AchInput): Meters {
  const { now, gapMin, game } = d;
  const all = [...d.rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const ok = all.filter((r) => r.outcome === "win" || r.outcome === "loss");
  const won = (r: MatchRow) => r.outcome === "win";
  /** Matches whose numbers mean something: not cut short. */
  const real = (r: MatchRow) => r.durationSec >= 60 && r.kills != null && r.deaths != null;
  // One number per line, or one per step when the four steps are different deeds.
  const m: Meters = Object.fromEntries(LINES.map((l) => [l.id, STEPS.has(l.id) ? [new Meter(), new Meter(), new Meter(), new Meter()] : new Meter()]));
  const one = (id: string) => m[id] as Meter, many = (id: string) => m[id] as Four;
  const byMatch = new Map<string, TeamRow[]>();
  for (const p of d.team) {
    const l = byMatch.get(p.key);
    if (l) l.push(p);
    else byMatch.set(p.key, [p]);
  }

  // ---------- one match
  let run = 0, prev: MatchRow | null = null, prev2: MatchRow | null = null;
  const winsOf = { weapon: new Map<string, number>(), cls: new Map<string, number>() }, classes20 = new Set<string>();
  const stages = new Set<string>(), places = new Set<string>(), weapons = new Set<string>(), classes = new Set<string>();
  const days = new Map<number, Set<Rule>>(), peak: Partial<Record<Rule, number>> = {};
  const [alive, ko, medals, crown, rank, rebound, fest] = ["alive", "ko", "medals", "crown", "rank", "rebound", "fest"].map(many);
  const [s1, s2, s3, summit, x4] = ["s1", "s2", "s3", "summit", "x4"].map(many);
  const rankS = RANK_NAMES.indexOf("S"), rankAt = (name: string | null | undefined, at: string | null, key?: string) => {
    if (!name) return;
    const i = RANK_NAMES.indexOf(name === "S+" ? "S+0" : name);
    if (i < 0) return;
    const set = (x: Meter, v: number) => (at ? x.up(v, at, key) : x.base(v));
    if (i >= rankS) set(rank[0], 1);
    if (i > rankS) {
      set(rank[1], 1);
      for (const x of [rank[2], rank[3]]) set(x, i - rankS - 1);
    }
  };
  const seasonPeak = new Map<Rule, { season: string; now: number; before: number | null }>();
  const crossing: Partial<Record<Rule, boolean>> = {}, season = seasonOf(now).id;
  let weeks: [number, number] = [-9, 0]; // the last week played, and how many in a row
  const sums = { k: 0, a: 0, s: 0, p: 0, r: 0 }, tally = { stage: new Map<string, number>(), weapon: new Map<string, number>(), mate: new Map<string, number>() };
  const played = new Set<number>(), xDays = new Map<number, Set<Rule>>(), xTop = new Map<Rule, number>(), faces = new Set<string>(), specials = new Set<string>(), beaten = new Set<string>();
  let calm = 0, openRun = 0;
  for (const r of ok) {
    const at = r.playedAt, k = r.key, w = won(r);
    one("kills").up(r.kills, at, k);
    one("assists").up(r.assists, at, k);
    one("specials").up(r.specials, at, k);
    one("paint").up(r.paint, at, k);
    one("power").up(r.seriesPower, at, k);
    const md = medalsOf(r.awards ?? [], d.medals), gold = (r.awards ?? []).filter((a) => a.gold).length;
    if ((r.awards ?? []).length >= 3) medals[0].up(1, at, k);
    if (gold >= 3) medals[1].up(1, at, k);
    for (let i = 0; i < gold; i++) for (const x of medals.slice(2)) x.add(at, k);
    if (md.objective) one("objective").add(at, k);
    rankAt(r.anarchyRank, at, k);
    rankAt(r.seriesEnd?.rankAfter, at, k);
    // The 7 enemies' crowns, and yours.
    const players = byMatch.get(k) ?? [], crowns = players.filter((p) => p.team !== "mine" && p.crown).length;
    if (crowns) crown[0].up(1, at, k);
    if (players.some((p) => p.isSelf && p.crown)) summit[3].up(1, at, k);
    // X Power: the best of each rule, and the season before.
    if (r.mode === "x" && ranked(r.rule)) {
      const id = seasonOf(new Date(at)).id;
      for (const v of [r.xpBefore, r.xpAfter]) {
        if (v == null) continue;
        one("xp").up(v, at, k);
        const p = seasonPeak.get(r.rule);
        if (!p) seasonPeak.set(r.rule, { season: id, now: v, before: null });
        else if (p.season !== id) seasonPeak.set(r.rule, { season: id, now: v, before: Math.max(p.now, p.before ?? 0) });
        else p.now = Math.max(p.now, v);
        const q = seasonPeak.get(r.rule)!;
        if (q.before != null && v > q.before) summit[2].up(1, at, k);
        const goal = d.xpGoals[r.rule];
        if (goal != null && id === season) {
          if (v < goal) crossing[r.rule] = true;
          else if (crossing[r.rule]) summit[1].up(1, at, k);
        }
        if (v > 0 && Math.abs(v / 100 - Math.round(v / 100)) < 1e-9) s3[1].up(1, at, k);
        peak[r.rule] = Math.max(peak[r.rule] ?? 0, v);
      }
      X4.forEach((min, i) => x4[i].up(RANKED_RULES.filter((x) => (peak[x] ?? 0) >= min).length, at, k));
    }
    const week = weekNo(at);
    const [lw, lr] = weeks;
    if (week !== lw) {
      weeks = [week, week === lw + 1 ? lr + 1 : 1];
      one("weeks").up(weeks[1], at, k);
    }
    // ---------- 1.9.9: what adds up over time. `last`: the match before this one, whatever its mode.
    const last = prev;
    sums.k += r.kills ?? 0, sums.a += r.assists ?? 0, sums.s += r.specials ?? 0, sums.p += r.paint;
    one("sumk").up(sums.k, at, k), one("suma").up(sums.a, at, k), one("sums").up(sums.s, at, k), one("sump").up(sums.p, at, k);
    if (gold >= 3) one("tripleg").add(at, k);
    if (real(r)) {
      one("calm").up(calm = r.deaths! <= 5 ? calm + 1 : 0, at, k);
      if (r.kills! >= 10) one("tenk").add(at, k);
      if (r.kills! >= 5 && r.kills! >= 2 * r.deaths!) one("ratio").add(at, k);
      const self = players.find((p) => p.isSelf), rest = players.filter((p) => !p.isSelf);
      if (self && rest.length >= 7 && r.rule !== "tricolor") {
        for (const [id, stat] of [["topk", "kills"], ["topp", "paint"], ["tops", "specials"]] as const) {
          const mine = self[stat] ?? 0;
          if (mine > 0 && rest.every((p) => (p[stat] ?? 0) < mine)) one(id).add(at, k);
        }
      }
    }
    const today = dayNo(at);
    if (!played.has(today)) played.add(today), one("days").add(at, k);
    for (const p of players) if (p.team !== "mine") faces.add(playerId(p));
    one("faces").up(faces.size, at, k);
    if (r.mode === "x") {
      if (!xDays.has(today)) xDays.set(today, new Set()), one("xdays").add(at, k);
      const seen = xDays.get(today)!;
      if (ranked(r.rule) && seen.size < 4 && seen.add(r.rule).size === 4) one("xmodes").add(at, k);
      if (r.xpAfter != null && ranked(r.rule)) {
        const top = xTop.get(r.rule);
        if (top != null && r.xpAfter > top) one("xpnew").add(at, k);
        xTop.set(r.rule, Math.max(top ?? 0, r.xpAfter));
      }
    }
    if (r.mode === "anarchy_open") {
      one("openrun").up(openRun = w ? openRun + 1 : 0, at, k);
      if ((r.anarchyPointsDelta ?? 0) > 0) one("rankpts").up(sums.r += r.anarchyPointsDelta!, at, k);
    }
    if (w) {
      if (last?.outcome === "loss") {
        one("back").add(at, k);
        if (last.stageId === r.stageId) one("same").add(at, k);
      }
      if (r.knockout === "win") one("kos").add(at, k);
      if (real(r) && r.deaths! <= 2) one("few").add(at, k);
      if (ranked(r.rule) && r.knockout == null && r.myScore != null && r.theirScore != null && Math.abs(r.myScore - r.theirScore) <= 5) one("close").add(at, k);
      if (ranked(r.rule) && r.durationSec > 300) one("over").add(at, k);
      if (RULE_LINES[r.rule]) one(RULE_LINES[r.rule]!).add(at, k);
      if (MODE_LINES[r.mode]) one(MODE_LINES[r.mode]!).add(at, k);
      const here = (tally.stage.get(r.stageId) ?? 0) + 1, armed = (tally.weapon.get(r.weaponId) ?? 0) + 1;
      tally.stage.set(r.stageId, here), tally.weapon.set(r.weaponId, armed);
      one("stagew").up(here, at, k);
      if (here === 10) one("tenmaps").add(at, k);
      if (armed === 20) one("deep").add(at, k);
      for (const p of players) {
        if (p.isSelf && p.specialId) specials.add(p.specialId);
        if (p.team !== "mine") beaten.add(p.weaponId);
        else if (!p.isSelf) {
          const id = playerId(p), n = (tally.mate.get(id) ?? 0) + 1;
          tally.mate.set(id, n);
          one("mate").up(n, at, k);
        }
      }
      one("spec").up(specials.size, at, k), one("foew").up(beaten.size, at, k);
      const when = new Date(at);
      if (when.getDay() % 6 === 0) one("weekend").add(at, k);
      if (when.getHours() >= 5 && when.getHours() < 12) one("morning").add(at, k);
    }
    // Three times the same map; a crushing defeat, then a KO.
    if (prev && prev2 && prev.stageId === r.stageId && prev2.stageId === r.stageId) s1[0].up(1, at, k);
    if (w && r.knockout === "win" && prev && prev.outcome === "loss" && prev.knockout === "loss" && prev.myScore === 0) s2[2].up(1, at, k);
    [prev2, prev] = [prev, r];
    if (!w) {
      run = Math.min(run, 0) - 1;
      continue;
    }

    // ---------- won
    if (run <= -3) rebound[0].up(1, at, k);
    run = Math.max(run, 0) + 1;
    one("streak").up(run, at, k);
    one("wins").add(at, k);
    if (md.firstKo) one("first").add(at, k);
    if (r.knockout === "win") KO.forEach((max, i) => r.durationSec < max && ko[i].up(1, at, k));
    if (crowns) for (const x of crown.slice(1)) x.add(at, k);
    if (crowns >= 4) s1[3].up(1, at, k);
    if (r.mode === "fest") for (const x of [fest[0], fest[1], fest[3]]) x.add(at, k);
    if (r.rule === "tricolor") fest[2].add(at, k);
    if (real(r)) {
      const dead = r.deaths!, kills = r.kills!;
      if (dead <= 3) alive[0].up(1, at, k);
      if (dead <= 1) alive[1].up(1, at, k);
      if (!dead) for (const x of [alive[2], alive[3]]) x.add(at, k);
      if (dead >= 15) s1[1].up(1, at, k);
      if (!dead && !kills) s1[2].up(1, at, k);
      if (!kills) s2[1].up(1, at, k);
      if (!dead && kills >= 15) s2[3].up(1, at, k);
    }
    const date = new Date(at);
    if (date.getDay() === 5 && date.getDate() === 13) s2[0].up(1, at, k);
    if (date.getMonth() === 11 && date.getDate() === 25) s3[0].up(1, at, k);
    // Where, with what.
    stages.add(r.stageId);
    many("maps").slice(0, 3).forEach((x) => x.up(stages.size, at, k));
    if (ranked(r.rule)) {
      places.add(`${r.stageId}|${r.rule}`);
      many("maps")[3].up(places.size, at, k);
      const day = dayNo(at), seen = days.get(day) ?? new Set<Rule>();
      if (seen.size < 4 && seen.add(r.rule).size === 4) one("modes").add(at, k);
      days.set(day, seen);
    }
    weapons.add(r.weaponId);
    one("weapons").up(weapons.size, at, k);
    const nw = (winsOf.weapon.get(r.weaponId) ?? 0) + 1, cls = weaponClass(r.weaponId);
    winsOf.weapon.set(r.weaponId, nw);
    one("main").up(nw, at, k);
    if (cls !== "unknown") {
      const nc = (winsOf.cls.get(cls) ?? 0) + 1;
      winsOf.cls.set(cls, nc);
      classes.add(cls);
      many("classes").slice(0, 3).forEach((x) => x.up(classes.size, at, k));
      if (nc >= 20) many("classes")[3].up(classes20.add(cls).size, at, k);
    }
  }

  // ---------- the weapon that beats you most (private battles left out), and your weak maps
  const open = ok.filter((r) => r.mode !== "private");
  const lostTo = new Map<string, number>();
  const against = (r: MatchRow) => new Set((byMatch.get(r.key) ?? []).filter((p) => p.team !== "mine").map((p) => p.weaponId));
  for (const r of open) if (!won(r)) for (const w of against(r)) lostTo.set(w, (lostTo.get(w) ?? 0) + 1);
  const worst = [...lostTo].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (worst && worst[1] >= 5) for (const r of open) if (won(r) && against(r).has(worst[0])) one("nemesis").add(r.playedAt, r.key);
  const spots = new Map<string, { w: number; n: number; weak: { w: number; n: number } | null; back: boolean }>();
  let w = 0, n = 0;
  for (const r of open) {
    const x = spots.get(r.stageId) ?? { w: 0, n: 0, weak: null, back: false };
    spots.set(r.stageId, x);
    const win = won(r) ? 1 : 0;
    w += win, n++, x.w += win, x.n++;
    if (x.weak) x.weak.w += win, x.weak.n++;
    const avg = w / n;
    if (!x.weak && !x.back && n >= 40 && x.n >= WEAK_MIN && x.w / x.n <= avg - WEAK_GAP) x.weak = { w: 0, n: 0 };
    else if (x.weak && x.weak.n >= BACK_MIN && x.weak.w / x.weak.n >= avg) {
      x.weak = null, x.back = true;
      one("revenge").add(r.playedAt, r.key);
    }
    if (win) one("home").up([...spots.values()].filter((s) => s.n >= 20 && s.w / s.n >= 0.6).length, r.playedAt, r.key);
  }
  const dead = open.filter(real), sum = [0];
  for (const r of dead) sum.push(sum[sum.length - 1] + r.deaths!);
  for (let i = FEWER * 2; i <= dead.length; i++) {
    const before = sum[i - FEWER] / (i - FEWER), last = (sum[i] - sum[i - FEWER]) / FEWER;
    one("fewer").up(Math.floor((before - last) * 10 + 1e-9) / 10, dead[i - 1].playedAt, dead[i - 1].key);
  }

  // ---------- X sets, Anarchy Series
  const sets = xSetList(ok).filter((s) => !s.placement && s.won != null), comeback = many("comeback");
  let setRun = 0, seriesRun = 0;
  for (const s of sets) {
    const last = s.matches[s.matches.length - 1].key, [mine, theirs] = s.score.split("-").map(Number);
    setRun = s.won ? setRun + 1 : 0;
    one("setrun").up(setRun, s.at, last);
    if (!s.won) continue;
    one("xsets").add(s.at, last);
    if (theirs === 0) one("clean").add(s.at, last);
    if (theirs === mine - 1) one("decisive").add(s.at, last);
    if (!s.whole || s.matches[0].outcome !== "loss") continue;
    comeback[0].up(1, s.at, last);
    if (s.matches[1].outcome !== "loss") continue;
    for (const x of comeback.slice(1)) x.add(s.at, last);
  }
  const flawless = many("flawless");
  for (const s of [...anarchySeries(ok).items].reverse()) {
    if (s.won === false) seriesRun = 0;
    if (!s.won) continue;
    const last = s.keys[s.keys.length - 1];
    one("seriesrun").up(++seriesRun, s.end, last);
    one("series").add(s.end, last);
    if (s.losses === 2) flawless[0].up(1, s.end, last);
    if (s.losses === 1) flawless[1].up(1, s.end, last);
    if (!s.losses) for (const x of flawless.slice(2)) x.add(s.end, last);
  }

  // ---------- sessions
  const byKey = new Map(ok.map((r) => [r.key, r]));
  let green = 0;
  for (const s of buildSessions(all, gapMin, now).reverse()) {
    const ms = s.keys.map((k) => byKey.get(k)).filter((r): r is MatchRow => !!r);
    let net = 0, xp = 0, cut = false;
    const badStart = ms.length > 3 && ms.slice(0, 3).every((r) => !won(r));
    for (const r of ms) {
      net += won(r) ? 1 : -1;
      one("net").up(net, r.playedAt, r.key);
      if (r.xpBefore != null && r.xpAfter != null) one("xpday").up(r1(xp += r.xpAfter - r.xpBefore), r.playedAt, r.key);
      if (badStart && net > 0 && !cut) {
        cut = true;
        for (const x of rebound.slice(1)) x.add(r.playedAt, r.key);
      }
    }
    const three = sets.filter((x) => x.won && x.score.endsWith("-0") && x.start >= s.start && x.at <= s.end);
    if (three.length >= 3) s3[3].up(1, three[2].at);
    if (s.current || ms.length < 3) continue; // over, and long enough to say something
    if (s.streak === -2) one("stop").add(s.end);
    if (won(ms[0])) one("wstart").add(s.end);
    if (won(ms[ms.length - 1])) one("wend").add(s.end);
    if (s.wins > s.losses) one("posi").add(s.end);
    if (ms.length >= 5 && s.wins / ms.length >= 0.7) one("strong").add(s.end);
    if (!s.losses) one("unbeaten").add(s.end);
    green = s.wins > s.losses ? green + 1 : 0;
    one("green").up(green, s.end);
    for (const g of goalsAt(d.goals, s.start)) if (goalProgress(g, ms).met) one("promise").add(s.end);
  }

  // ---------- private battles, set by set; the last one only once it is over
  const scrims = buildSets(d.team.filter((p) => p.mode === "private")).filter((s, i, l) => s.wins + s.losses >= 2 && s.mine.length >= 3 &&
    (i < l.length - 1 || now.getTime() - Date.parse(s.end) > SET_GAP_MIN * 60_000));
  const bo = many("bo"), fight = many("fight"), crews = new Map<string, number>(), lost: string[][] = [];
  for (const s of scrims) {
    const ms = s.matches.filter((x) => x.outcome === "win" || x.outcome === "loss"), last = ms[ms.length - 1], at = last.playedAt;
    one("scrims").add(at, last.key);
    if (s.mine.length === 3) {
      const id = [...s.mine].sort().join("+"), c = (crews.get(id) ?? 0) + 1;
      crews.set(id, c);
      one("crew").up(c, at, last.key);
    }
    const them = s.theirs.slice(0, 4);
    if (s.result === "loss") lost.push(them);
    if (s.result !== "win") continue;
    one("setsw").add(at, last.key);
    if (!s.losses) one("swept").add(at, last.key);
    if (lost.some((l) => l.filter((id) => them.includes(id)).length >= 3)) s3[2].up(1, at, last.key);
    if (s.wins >= 2 && s.wins <= 4) {
      bo[s.wins - 2].up(1, at, last.key);
      if (s.wins === 4) bo[3].add(at, last.key);
      if (ms[0].outcome === "loss") fight[0].up(1, at, last.key);
      if (s.wins === 3 && s.losses === 2) {
        fight[1].up(1, at, last.key);
        if (ms[0].outcome === "loss" && ms[1].outcome === "loss") for (const x of fight.slice(2)) x.add(at, last.key);
      }
    }
    const kills = new Map<string, number>();
    let me = "";
    for (const p of s.rows) {
      const id = p.isSelf ? (me = "me") : playerId(p);
      kills.set(id, (kills.get(id) ?? 0) + (p.kills ?? 0));
    }
    if (me && [...kills].every(([id, v]) => id === me || v < kills.get(me)!)) one("mvp").add(at, last.key);
  }

  // ---------- what you do in SPLATS, season after season
  Object.values(d.reviews).filter((x) => x.c?.length).sort((a, b) => a.at.localeCompare(b.at)).forEach((x) => one("review").add(x.at));
  const progress = many("progress");
  d.journal.filter((j) => j.target.startsWith("match:")).sort((a, b) => a.at.localeCompare(b.at)).forEach((j) => progress[0].add(j.at));
  if (Object.keys(d.xpGoals).length) summit[0].base(1);
  const ends = new Map<number, { end: Date; xp: Partial<Record<Rule, number>> }>();
  for (const r of ok) {
    const v = r.mode === "x" ? r.xpAfter ?? r.xpBefore : null;
    if (v == null) continue;
    const s = seasonOf(new Date(r.playedAt)), id = s.start.getUTCFullYear() * 4 + Math.floor(s.start.getUTCMonth() / 3);
    if (!ends.has(id)) ends.set(id, { end: s.end, xp: {} });
    ends.get(id)!.xp[r.rule] = v;
  }
  let up = 0;
  for (const [id, s] of [...ends].sort((a, b) => a[0] - b[0])) {
    if (s.end > now) break;
    const before = ends.get(id - 1)?.xp ?? {}, both = (Object.keys(s.xp) as Rule[]).filter((x) => before[x] != null);
    up = both.length && both.reduce((a, x) => a + s.xp[x]! - before[x]!, 0) > 0 ? up + 1 : 0;
    // Told at the first match of the next season.
    const next = ok.find((r) => r.playedAt >= s.end.toISOString());
    for (const x of progress.slice(1)) x.up(up, next?.playedAt ?? s.end.toISOString());
  }

  // ---------- before SPLATS: Nintendo's own totals
  const best = (rule: Rule) => Math.max(peak[rule] ?? 0, game.xMax?.[rule]?.power ?? 0);
  one("wins").base(game.wins);
  one("power").base(game.seriesPower);
  rankAt(game.rankMax, null);
  one("xp").base(Math.max(0, ...RANKED_RULES.map(best)));
  X4.forEach((min, i) => x4[i].base(RANKED_RULES.filter((x) => best(x) >= min).length));
  if (RANKED_RULES.some((x) => (game.xMax?.[x]?.rank ?? Infinity) <= 500)) summit[3].base(1);
  for (const p of game.places ?? []) {
    stages.add(p.split("|")[0]);
    if (ranked(p.split("|")[1] as Rule)) places.add(p);
  }
  many("maps").forEach((x, i) => x.base(i < 3 ? stages.size : places.size));
  const total = new Map<string, number>(), perClass = new Map<string, number>();
  for (const [id, v] of winsOf.weapon) total.set(id, v);
  for (const x of game.weapons ?? []) if (x.win > 0) total.set(x.id, Math.max(total.get(x.id) ?? 0, x.win));
  for (const [id, v] of total) {
    const c = weaponClass(id);
    if (c !== "unknown") perClass.set(c, (perClass.get(c) ?? 0) + v);
  }
  one("badges").base(game.badges);
  one("stars5").base((game.stars ?? []).filter((x) => x >= 5).length);
  one("stars10").base((game.stars ?? []).filter((x) => x >= 10).length);
  one("weapons").base(total.size);
  one("main").base(Math.max(0, ...total.values()));
  many("classes").forEach((x, i) => x.base(i < 3 ? perClass.size : [...perClass.values()].filter((v) => v >= 20).length));
  return m;
}

/** The achievements as they stand. */
export function achievements(d: AchInput): Achievement[] {
  const meters = measure(d);
  // X Power the four rules bring to each step of "in the 4 modes": the step before counts as the start.
  const best = RANKED_RULES.map((r) => Math.max(d.game.xMax?.[r]?.power ?? 0, ...d.rows.filter((x) => x.mode === "x" && x.rule === r).map((x) => Math.max(x.xpBefore ?? 0, x.xpAfter ?? 0))));
  return LINES.flatMap((l) => {
    const m = meters[l.id];
    return TIERS.map((tier, i) => {
      const x = Array.isArray(m) ? m[i] : m;
      const max = l.targets[i], hit = x.reach(max), value = Math.min(x.value, max), from = l.from == null ? 0 : i ? l.targets[i - 1] : l.from;
      const part = l.id === "x4" ? best.reduce((a, v) => a + Math.min(1, Math.max(0, (v - X4[i] + 200) / 200)), 0) / 4 : (value - from) / (max - from);
      return {
        id: achId(l.id, tier), line: l.id, fam: l.fam, tier, mark: l.marks[i], say: l.say?.[i] ?? max, value, max,
        pct: hit ? 100 : Math.max(0, Math.min(99, Math.floor(part * 100))), done: !!hit, at: hit?.at ?? null, key: hit?.key ?? null,
      };
    });
  });
}
