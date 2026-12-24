// The matches themselves, for the player's language model in the chat (1.9.3): a table of them by map, weapon, hour..., the last
// ones one a line, or one of them whole. The model writes a request ("by=map rule=tower when=season"), SPLATS counts, with the
// very code of its pages. Matches get short names ("m3"): their real keys are long and hold the player's own number.
import type { MatchRow, NormalizedMatch, Outcome, Rule } from "splats/types.ts";
import { periodStart } from "splats/analyze/weekly.ts";
import type { Figures } from "./figures.ts";
import type { Filter } from "./meaning.ts";
import type { Teller } from "./say.ts";
import type { By, Metric, ModeKey, When } from "./words.ts";

export type Args = Record<string, string>;
/** "by=map weapon=.52 Gal rule=tower": a value goes on until the next key. */
export function argsOf(s: string): { word: string; args: Args } {
  const args: Args = {}, i = s.search(/\w+\s*=/), word = (i < 0 ? s : s.slice(0, i)).trim().toLowerCase();
  if (i >= 0) for (const m of s.slice(i).matchAll(/(\w+)\s*=\s*(.*?)(?=[\s,;]+\w+\s*=|$)/g)) args[m[1].toLowerCase()] = m[2].trim().replace(/^["']|["',;]+$/g, "");
  return { word, args };
}
const MODES: Record<string, ModeKey> = { x: "x", xbattle: "x", anarchy: "anarchy", series: "anarchy_series", anarchy_series: "anarchy_series", open: "anarchy_open", anarchy_open: "anarchy_open", turf: "turf", fest: "fest", splatfest: "fest", private: "private", challenge: "challenge" };
const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams", "turf"];
const WHENS: Record<string, When> = {
  today: "day", day: "day", yesterday: "yesterday", week: "week", lastweek: "lastweek", month: "month", lastmonth: "lastmonth", season: "season", lastseason: "lastseason", session: "session", lastsession: "lastsession", year: "year",
  morning: "morning", afternoon: "afternoon", evening: "evening", night: "night", weekend: "weekend",
};
export const BYS = ["map", "rule", "mode", "weapon", "foe", "ally", "mate", "opponent", "weekday", "hour", "date", "week", "month", "session"] as const;
type ByWord = typeof BYS[number];
const OWN: Partial<Record<ByWord, By>> = { map: "map", rule: "rule", mode: "mode", weapon: "weapon", foe: "foe", ally: "ally", mate: "mate", opponent: "player", weekday: "day", hour: "hour" };
const MOST_ROWS = 26, MOST_LINES = 40;
const simple = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** `en`: the same in English, which players use in every language. */
export type Thing = { id: string; name: string; en: string };
export type Known = { maps: Thing[]; weapons: Thing[] };
type With = { t: Teller; g: Figures; now: Date; known: Known; /** A sentence of the pages, by its key. */ ui: (key: string, vars?: Record<string, unknown>) => string; match: (key: string) => (NormalizedMatch & { xpAfter: number | null }) | null; /** The match on screen. */ here: string | null };

export class Refs {
  private keys: string[] = [];
  of(key: string): string {
    let i = this.keys.indexOf(key);
    if (i < 0) i = this.keys.push(key) - 1;
    return `m${i + 1}`;
  }
  key = (ref: string): string | null => this.keys[Number(/^m(\d+)$/.exec(ref.trim().toLowerCase())?.[1] ?? 0) - 1] ?? null;
}

/** For the model, and the same in short for the player, in their language. */
export type Told = { text: string; shown: string };
const SHOWN = 10;
/** A filter SPLATS does not know: what it is told instead of a figure. */
export class Unknown extends Error {}

export class Table {
  constructor(private o: With, private refs: Refs) {}
  private mode = (m: string) => this.o.ui(`modes.${m}`) || m;

  // ---------------------------------------------------------------- the filters

  private named(list: Thing[], kind: string, v: string): string {
    const q = simple(v), by = (f: (s: string) => boolean) => list.find((x) => f(simple(x.name))) ?? list.find((x) => x.en && f(simple(x.en))), found = by((s) => s === q) ?? (q.length > 2 ? by((s) => s.startsWith(q)) ?? by((s) => s.includes(q)) : undefined);
    if (!found) throw new Unknown(`SPLATS knows no ${kind} called "${v}".${kind === "map" ? ` Maps: ${list.map((x) => x.name).join(", ")}.` : ""}`);
    return found.id;
  }
  filter(a: Args): { f: Filter; outcome: Outcome | null } {
    const f: Filter = {}, { t, known } = this.o, outcome = /^(win|won)/i.test(a.result ?? "") ? "win" : /^(loss|lost|lose)/i.test(a.result ?? "") ? "loss" : null;
    if (a.mode && a.mode !== "all") {
      f.mode = MODES[a.mode.toLowerCase().replace(/[\s-]+/g, "_")] ?? (Object.values(MODES).find((m) => simple(this.mode(m)) === simple(a.mode)) as ModeKey | undefined);
      if (!f.mode) throw new Unknown(`Unknown mode "${a.mode}". Modes: x, series, open, anarchy, turf, fest, challenge, private.`);
    }
    if (a.rule && a.rule !== "all") {
      f.rule = RULES.find((r) => r === a.rule.toLowerCase() || simple(t.rule(r)) === simple(a.rule));
      if (!f.rule) throw new Unknown(`Unknown rule "${a.rule}". Rules: ${RULES.join(", ")}.`);
    }
    if (a.map) f.map = this.named(known.maps, "map", a.map);
    for (const k of ["weapon", "foe", "ally"] as const) if (a[k]) f[k] = this.named(known.weapons, "weapon", a[k]);
    if (a.when && !/^(all|ever)$/i.test(a.when)) {
      f.when = WHENS[a.when.toLowerCase().replace(/[\s_-]+/g, "")];
      if (!f.when) throw new Unknown(`Unknown period "${a.when}". Periods: ${Object.keys(WHENS).join(", ")}, all.`);
    }
    if (/^\d+$/.test(a.after ?? "")) f.after = Math.min(9, Number(a.after));
    return { f, outcome };
  }
  private rows(a: Args): { rows: MatchRow[]; f: Filter } {
    const { f, outcome } = this.filter(a), l = this.o.g.select(f).filter((r) => !outcome || r.outcome === outcome), n = /^\d+$/.test(a.n ?? "") ? Number(a.n) : 0;
    return { rows: n > 0 ? l.slice(-n) : l, f };
  }
  /** What a request is about, in the player's language: shown while it is being counted. */
  describe(a: Args): string {
    try {
      const { f } = this.filter(a);
      return this.o.t.where(f);
    } catch {
      return "";
    }
  }

  // ---------------------------------------------------------------- tables

  private line(l: MatchRow[], who = false): string {
    const { g, t } = this.o, v = (m: Metric, agg: "avg" | null = null) => g.value(m, agg, l), wr = v("wr"), out = [`${l.length} matches`];
    if (wr) out.push(`${t.pc(wr.v)} won (${wr.w} won, ${wr.n - wr.w} lost)`);
    if (who) return out.join(", ");
    const each = ([["kill", "splats"], ["assist", "assists"], ["death", "deaths"], ["special", "specials"], ["paint", "p of turf"]] as const).flatMap(([m, name]) => {
      const x = v(m, "avg");
      return x ? [`${t.n1(x.v)} ${name}`] : [];
    });
    if (each.length) out.push(`per match ${each.join(", ")}`);
    const ko = v("koloss"), xp = l.some((r) => r.mode === "x") ? v("xp") : null;
    if (ko && ko.v) out.push(`${ko.v} lost by knockout`);
    if (xp) out.push(`X Power ${xp.v >= 0 ? "+" : ""}${t.n1(xp.v)}`);
    return out.join(", ");
  }
  /** "Tour : 14 % · 7 matchs". */
  private short(name: string, l: MatchRow[]): string {
    const { t, ui, g } = this.o, wr = g.value("wr", null, l);
    return `${name ? `${name} · ` : ""}${wr ? `${t.pc(wr.v)} · ` : ""}${ui(l.length === 1 ? "common.matchesOne" : "common.matches", { n: l.length })}`;
  }
  private groups(by: ByWord, rows: MatchRow[]): { name: string; rows: MatchRow[] }[] {
    const { g, t, now } = this.o, own = OWN[by], at = (r: MatchRow) => new Date(r.playedAt), day = (d: Date) => d.toLocaleDateString(t.lang, { weekday: "short", day: "numeric", month: "short", ...(now.getTime() - d.getTime() > 300 * 86_400_000 ? { year: "numeric" } : {}) });
    if (own) {
      const name = (id: string, dflt: string) => (own === "map" ? t.stage(id) : own === "rule" ? t.rule(id as Rule) : own === "mode" ? this.mode(id) : own === "day" ? t.weekday(Number(id)) : own === "hour" ? `${id.padStart(2, "0")}:00` : own === "mate" || own === "player" ? dflt : t.weapon(id, dflt));
      const l = g.groups(own, rows).map((x) => ({ id: x.id, name: name(x.id, x.name), rows: x.rows }));
      return own === "hour" || own === "day" ? l.sort((a, b) => Number(a.id) - Number(b.id)) : l.sort((a, b) => b.rows.length - a.rows.length);
    }
    const sessions = by === "session" ? new Map(g.sessions.flatMap((s) => s.keys.map((k) => [k, s] as const))) : null;
    const key = (r: MatchRow): [number, string] => {
      if (sessions) {
        const s = sessions.get(r.key), d = new Date(s?.start ?? r.playedAt);
        return [d.getTime(), `${day(d)} ${t.clock(d)}`];
      }
      const d = by === "date" ? new Date(at(r).getFullYear(), at(r).getMonth(), at(r).getDate()) : periodStart(at(r), by === "week" ? "week" : "month");
      return [d.getTime(), by === "month" ? d.toLocaleDateString(t.lang, { month: "long", year: "numeric" }) : day(d)];
    };
    const out = new Map<number, { name: string; rows: MatchRow[] }>();
    for (const r of rows) {
      const [k, name] = key(r);
      (out.get(k) ?? out.set(k, { name, rows: [] }).get(k)!).rows.push(r);
    }
    // The newest first.
    return [...out].sort((a, b) => b[0] - a[0]).map(([, v]) => v);
  }
  by(a: Args): Told {
    const by = BYS.find((x) => x === a.by?.toLowerCase());
    if (!by) throw new Unknown(`Unknown grouping "${a.by}". Groupings: ${BYS.join(", ")}.`);
    const { rows } = this.rows(a);
    if (!rows.length) return { text: "No match like that.", shown: "" };
    const l = this.groups(by, rows), least = by === "mate" || by === "opponent" ? 3 : 1, shown = l.filter((x) => x.rows.length >= least).slice(0, MOST_ROWS), who = ["foe", "ally", "mate", "opponent"].includes(by);
    const text = [`All of them: ${this.line(rows)}`, ...shown.map((x) => `${x.name}: ${this.line(x.rows, who)}`), ...(l.length > shown.length ? [`(${l.length - shown.length} more with fewer matches)`] : [])].join("\n");
    return { text, shown: [this.short("", rows), ...shown.slice(0, SHOWN).map((x) => this.short(x.name, x.rows)), ...(shown.length > SHOWN ? ["…"] : [])].join("\n") };
  }

  // ---------------------------------------------------------------- matches

  private score = (r: Pick<MatchRow, "myScore" | "theirScore" | "knockout" | "outcome">) => `${r.outcome === "win" ? "won" : r.outcome === "loss" ? "lost" : "not counted"}${r.myScore != null && r.theirScore != null ? ` ${r.myScore} to ${r.theirScore}` : ""}${r.knockout ? " (knockout)" : ""}`;
  private length = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  private when = (iso: string) => new Date(iso).toLocaleString(this.o.t.lang, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  list(a: Args): Told {
    const { t } = this.o, { rows } = this.rows({ ...a, n: String(Math.min(MOST_LINES, Number(a.n) || 10)) });
    if (!rows.length) return { text: "No match like that.", shown: "" };
    const l = rows.toReversed(), text = l.map((r) => [
      this.refs.of(r.key), this.when(r.playedAt), this.mode(r.mode), t.rule(r.rule), t.stage(r.stageId), t.weapon(r.weaponId, r.weaponName), this.score(r),
      r.kills == null ? "" : `${r.kills} splats, ${r.assists} assists, ${r.deaths} deaths, ${r.specials} specials`, `${r.paint} p`, this.length(r.durationSec), r.replayCode ? "has a replay code" : "",
    ].filter(Boolean).join(" · ")).join("\n"), shown = l.slice(0, SHOWN).map((r) => [this.when(r.playedAt), t.rule(r.rule), t.stage(r.stageId), this.o.ui(`outcome.${r.outcome}Long`)].join(" · "));
    return { text, shown: [...shown, ...(l.length > SHOWN ? ["…"] : [])].join("\n") };
  }
  /** Which match: "m3", "last", or the one on screen. */
  keyOf(ref: string): string | null {
    const r = ref.trim().toLowerCase();
    return this.refs.key(r) ?? (r === "here" ? this.o.here : r === "last" || !r ? this.o.g.rows.findLast((x) => x.mode !== "private")?.key ?? this.o.g.rows.at(-1)?.key ?? null : null);
  }
  one(ref: string): string {
    const key = this.keyOf(ref), m = key ? this.o.match(key) : null, { t } = this.o;
    if (!key || !m) return "SPLATS has no such match.";
    const who = (p: NormalizedMatch["players"][number]) => [
      p.isSelf ? "THE PLAYER" : p.name, t.weapon(p.weaponId, p.weaponName), p.kills == null ? "" : `${p.kills} splats, ${p.assists} assists, ${p.deaths} deaths, ${p.specials} specials`, `${p.paint} p`, p.crown ? "top 500" : "",
    ].filter(Boolean).join(" · ");
    const side = (name: string, k: string) => {
      const l = m.players.filter((p) => p.team === k);
      return l.length ? [`${name}:`, ...l.map((p) => `  ${who(p)}`)] : [];
    };
    return [
      `${this.refs.of(key)} · ${this.when(m.playedAt)} · ${this.mode(m.mode)} · ${t.rule(m.rule)} · ${t.stage(m.stageId)} · ${this.score(m)} · ${this.length(m.durationSec)}`,
      m.xpBefore != null && m.xpAfter != null ? `X Power ${t.n1(m.xpBefore)} then ${t.n1(m.xpAfter)}` : "", m.awards.length ? `Medals: ${m.awards.map((x) => `${x.name}${x.gold ? " (gold)" : ""}`).join(", ")}` : "",
      ...side("The player's team", "mine"), ...side("The other team", "other1"), ...side("The third team", "other2"),
    ].filter(Boolean).join("\n");
  }
}
