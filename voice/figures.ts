// The figures behind a free question (1.9.2): the matches it is about, what is counted in them, and which map, weapon, hour
// or player comes first. The same matches and the same counting as the pages. Pure.
import type { MatchRow, Mode, Rule } from "splats/types.ts";
import type { TeamRow } from "splats/analyze/performance.ts";
import { byMatch } from "splats/analyze/performance.ts";
import { buildSessions, type Session } from "splats/analyze/sessions.ts";
import { periodStart } from "splats/analyze/weekly.ts";
import { weaponClass, weaponNumber } from "splats/analyze/weapon_class.ts";
import type { Filter } from "./meaning.ts";
import type { Agg, By, Metric, ModeKey, Order } from "./words.ts";

const MODES: Record<ModeKey, Mode[]> = { x: ["x"], anarchy: ["anarchy_open", "anarchy_series"], anarchy_series: ["anarchy_series"], anarchy_open: ["anarchy_open"], turf: ["turf"], private: ["private"], fest: ["fest"], challenge: ["challenge"] };
/** Fewer matches than this are not judged. */
export const ENOUGH = 10, FEW = 4;
const DAY = 86_400_000;

export type Ground = {
  rows: MatchRow[];
  /** Everybody in the matches; only read for the questions about the others. */
  team: () => TeamRow[];
  gapMin: number;
  now: Date;
};
export type Value = { /** What was asked. */ v: number; /** On how many matches. */ n: number; w: number; row?: MatchRow };
export type Place = { id: string; name: string; v: number; n: number; w: number };

const decided = (r: MatchRow) => r.outcome === "win" || r.outcome === "loss";
const hours = (from: number, to: number) => (d: Date) => (from < to ? d.getHours() >= from && d.getHours() < to : d.getHours() >= from || d.getHours() < to);
const PART: Partial<Record<string, (d: Date) => boolean>> = { morning: hours(5, 12), afternoon: hours(12, 18), evening: hours(18, 24), night: hours(0, 5), weekend: (d) => d.getDay() === 0 || d.getDay() === 6 };
/** A weapon and its other kit are the same weapon for those who meet it; "class:charger" is any charger. */
export const sameWeapon = (a: string, b: string) => a === b || (b.startsWith("class:") ? weaponClass(a) === b.slice(6) : (weaponNumber(a) != null && Math.floor(weaponNumber(a)! / 10) === Math.floor((weaponNumber(b) ?? -1) / 10)));

export class Figures {
  /** Oldest first. */
  readonly rows: MatchRow[];
  private cut: Session[] | null = null;
  constructor(readonly g: Ground) {
    this.rows = [...g.rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  }
  /** Newest first. */
  get sessions(): Session[] {
    return this.cut ??= buildSessions(this.rows, this.g.gapMin, this.g.now);
  }

  private span(when: Filter["when"]): (r: MatchRow) => boolean {
    const { now } = this.g, at = (r: MatchRow) => Date.parse(r.playedAt), from = (p: "day" | "week" | "month" | "season", back = 0) => periodStart(now, p, back).getTime();
    const between = (a: number, b = Infinity) => (r: MatchRow) => at(r) >= a && at(r) < b, part = when && PART[when];
    if (part) return (r) => part(new Date(r.playedAt));
    // A day of the week, or a month: the last one of that name.
    const named = when?.match(/^(wd|mo)(\d+)$/), k = Number(named?.[2]);
    if (named) return (r) => (named[1] === "wd" ? new Date(r.playedAt).getDay() === k : new Date(r.playedAt).getMonth() === k && at(r) > now.getTime() - 360 * DAY);
    if (when === "session" || when === "lastsession") {
      const s = when === "session" ? this.sessions[0] : this.sessions[this.sessions[0]?.current ? 1 : 0], keys = new Set(s?.keys);
      return (r) => keys.has(r.key);
    }
    return when === "day" ? between(from("day")) : when === "yesterday" ? between(from("day", 1), from("day")) : when === "week" ? between(from("week")) : when === "lastweek" ? between(from("week", 1), from("week"))
      : when === "month" ? between(from("month")) : when === "lastmonth" ? between(from("month", 1), from("month")) : when === "season" ? between(from("season")) : when === "lastseason" ? between(from("season", 1), from("season"))
      : when === "year" ? between(now.getTime() - 365 * DAY) : () => true;
  }
  /** The matches a question is about, oldest first. Private ones only when they are asked for. */
  select(f: Filter): MatchRow[] {
    const modes = f.mode ? MODES[f.mode] : null, inTime = this.span(f.when);
    let l = this.rows.filter((r) => (modes ? modes.includes(r.mode) : r.mode !== "private") && (!f.rule || r.rule === f.rule) && (!f.map || r.stageId === f.map) && (!f.weapon || r.weaponId === f.weapon || (f.weapon.startsWith("class:") && sameWeapon(r.weaponId, f.weapon))) && inTime(r));
    if (f.foe || f.ally) {
      const keys = new Set(byMatch(this.g.team()).filter((m) => (!f.foe || m.enemies.some((r) => sameWeapon(r.weaponId, f.foe!))) && (!f.ally || m.mates.some((r) => sameWeapon(r.weaponId, f.ally!)))).map((m) => m.self.key));
      l = l.filter((r) => keys.has(r.key));
    }
    if (f.after) {
      const keys = this.afterLosses(f.after);
      l = l.filter((r) => keys.has(r.key));
    }
    return f.n ? l.slice(-f.n) : l;
  }
  /** The matches played after n losses in a row or more, in the same session. */
  private afterLosses(n: number): Set<string> {
    const by = new Map(this.rows.map((r) => [r.key, r])), out = new Set<string>();
    for (const s of this.sessions) {
      let run = 0;
      for (const k of s.keys) {
        if (run >= n) out.add(k);
        const o = by.get(k)!.outcome;
        run = o === "loss" ? run + 1 : o === "win" ? 0 : run;
      }
    }
    return out;
  }

  /** One figure on some matches; null: none of them has it. */
  value(metric: Metric, agg: Agg | null, l: MatchRow[]): Value | null {
    const done = l.filter(decided), w = done.filter((r) => r.outcome === "win").length, n = l.length, last = l.at(-1);
    if (!n) return null;
    const of = PER_MATCH[metric];
    if (of) {
      const all = l.filter((r) => of(r) != null), sum = all.reduce((a, r) => a + of(r)!, 0), base = { n: all.length, w };
      if (!all.length) return null;
      if (agg === "max" || agg === "low") {
        const row = all.reduce((a, r) => ((agg === "max" ? of(r)! >= of(a)! : of(r)! <= of(a)!) ? r : a));
        return { v: of(row)!, ...base, row };
      }
      if (agg === "last" || agg === "prev") {
        const row = agg === "last" ? last! : l.at(-2);
        return row && of(row) != null ? { v: of(row)!, n: 1, w: Number(row.outcome === "win"), row } : null;
      }
      if (agg === "min") {
        const min = all.reduce((a, r) => a + r.durationSec, 0) / 60;
        return min ? { v: sum / min, ...base } : null;
      }
      return { v: agg === "total" ? sum : sum / all.length, ...base };
    }
    if (metric === "wr") return done.length ? { v: w / done.length, n: done.length, w } : null;
    if (metric === "win") return { v: w, n: done.length, w };
    if (metric === "loss") return { v: done.length - w, n: done.length, w };
    if (metric === "game") return { v: n, n: done.length, w };
    if (metric === "ko" || metric === "koloss") return { v: l.filter((r) => r.knockout === (metric === "ko" ? "win" : "loss")).length, n: metric === "ko" ? w : done.length - w, w };
    if (metric === "kd") {
      const all = l.filter((r) => r.kills != null && r.deaths != null), k = all.reduce((a, r) => a + r.kills!, 0), d = all.reduce((a, r) => a + r.deaths!, 0);
      return all.length ? { v: k / Math.max(1, d), n: all.length, w } : null;
    }
    if (metric === "xp") {
      const all = l.filter((r) => r.xpBefore != null && r.xpAfter != null);
      return all.length ? { v: all.reduce((a, r) => a + r.xpAfter! - r.xpBefore!, 0), n: all.length, w } : null;
    }
    if (metric === "time") return { v: this.played(l), n, w };
    if (metric === "medal") return { v: l.reduce((a, r) => a + r.awards.length, 0), n, w: l.reduce((a, r) => a + r.awards.filter((x) => x.gold).length, 0) };
    if (metric === "winrun" || metric === "lossrun") {
      const want = metric === "winrun" ? "win" : "loss";
      let run = 0, top = 0;
      for (const r of done) top = Math.max(top, run = r.outcome === want ? run + 1 : 0);
      return { v: agg === "max" ? top : run, n: done.length, w: top };
    }
    return null;
  }
  /** How many of these matches have at least that much of something. */
  atLeast = (metric: Metric, least: number, l: MatchRow[]): number => l.filter((r) => (PER_MATCH[metric]?.(r) ?? -1) >= least).length;
  /** Minutes: whole sessions when all their matches count, else the matches alone. */
  private played(l: MatchRow[]): number {
    const keys = new Set(l.map((r) => r.key));
    let min = 0;
    for (const s of this.sessions) {
      const here = s.keys.filter((k) => keys.has(k)).length;
      if (here === s.keys.length) min += s.minutes, s.keys.forEach((k) => keys.delete(k));
    }
    return min + l.filter((r) => keys.has(r.key)).reduce((a, r) => a + r.durationSec, 0) / 60;
  }

  /**
   * Which one comes first: groups with enough matches (ten; four when none has ten), ranked by their win %, their number of
   * matches or a figure per match.
   */
  rank(by: By, metric: Metric, order: Order, f: Filter): { list: Place[]; few: boolean } {
    const l = this.select(f), groups = this.groups(by, l), down = order === "best" || order === "most";
    // XP is where a mode stands, not a figure per match.
    if (by === "rule" && metric === "xp") return { list: groups.flatMap((g): Place[] => {
      const v = this.select({ mode: "x", when: "season" }).findLast((r) => r.rule === g.id && r.xpAfter != null)?.xpAfter;
      return v == null ? [] : [{ id: g.id, name: g.name, v, n: ENOUGH, w: 0 }];
    }).sort((a, b) => (down ? b.v - a.v : a.v - b.v)), few: false };
    const each = groups.flatMap((g): Place[] => {
      const x = this.value(metric, metric === "wr" || metric === "game" || metric === "xp" ? null : "avg", g.rows);
      return x ? [{ id: g.id, name: g.name, v: x.v, n: metric === "game" ? x.v : x.n, w: x.w }] : [];
    });
    const min = metric === "game" ? 1 : each.some((x) => x.n >= ENOUGH) ? ENOUGH : FEW, list = each.filter((x) => x.n >= min).sort((a, b) => (down ? b.v - a.v : a.v - b.v) || b.n - a.n);
    return { list, few: min === FEW };
  }
  private groups(by: By, l: MatchRow[]): { id: string; name: string; rows: MatchRow[] }[] {
    const key = (id: (r: MatchRow) => string, name: (r: MatchRow) => string = id) => [...Map.groupBy(l, id)].map(([k, rows]) => ({ id: k, name: name(rows.at(-1)!), rows }));
    if (by === "map") return key((r) => r.stageId, (r) => r.stageName);
    if (by === "weapon") return key((r) => r.weaponId, (r) => r.weaponName);
    if (by === "rule") return key((r) => r.rule);
    if (by === "mode") return key((r) => r.mode);
    if (by === "hour") return key((r) => String(new Date(r.playedAt).getHours()));
    if (by === "day") return key((r) => String(new Date(r.playedAt).getDay()));
    // The others: each one once per match, whichever side they are on.
    const rows = new Map(l.map((r) => [r.key, r])), side = by === "foe" || by === "player" ? "enemies" : "mates", person = by === "player" || by === "mate", out = new Map<string, { id: string; name: string; rows: MatchRow[] }>();
    for (const m of byMatch(this.g.team())) {
      const r = rows.get(m.self.key);
      if (!r || (by === "mate" && !["anarchy_open", "challenge", "private", "turf"].includes(r.mode))) continue;
      const seen = new Set<string>();
      for (const p of m[side]) {
        const id = person ? p.uid ?? `n:${p.name}#${p.nameId ?? ""}` : p.weaponId;
        if (seen.has(id)) continue;
        seen.add(id);
        (out.get(id) ?? out.set(id, { id, name: person ? p.name : p.weaponName, rows: [] }).get(id)!).rows.push(r);
      }
    }
    return [...out.values()];
  }
}

const PER_MATCH: Partial<Record<Metric, (r: MatchRow) => number | null>> = {
  kill: (r) => r.kills, assist: (r) => r.assists, death: (r) => r.deaths, special: (r) => r.specials, paint: (r) => r.paint, duration: (r) => r.durationSec,
  ka: (r) => (r.kills == null ? null : r.kills + (r.assists ?? 0)),
};
export type { Rule };
