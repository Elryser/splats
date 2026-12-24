// The answer to a free question, in words (1.9.2): the figure, whether it is usual, and a word on what it is worth.
import type { Mood, Part } from "splats/coach/voice.ts";
import { spell } from "./answers.ts";
import { ENOUGH, type Figures, type Place, type Value } from "./figures.ts";
import type { Filter, Frame } from "./meaning.ts";
import { tell } from "./langs.ts";
import type { Teller } from "./say.ts";
import type { Metric } from "./words.ts";

/** Whether more is better. */
const GOOD: Partial<Record<Metric, 1 | -1>> = { wr: 1, kill: 1, assist: 1, ka: 1, death: -1, special: 1, paint: 1, kd: 1 };
/** Smaller gaps with the usual figure are not worth a word. */
const GAP: Partial<Record<Metric, number>> = { wr: 0.04, kd: 0.12 };
const DIGITS: Partial<Record<Metric, number>> = { paint: 0, duration: 0 };
const empty = (f: Filter) => !Object.keys(f).length;
/** What is usual for a question about some matches: the same without what makes it special. */
const usualOf = (f: Filter): Filter => (f.foe || f.ally || f.after ? { ...f, foe: undefined, ally: undefined, after: undefined } : f.map ? { ...f, map: undefined } : f.when || f.n ? { ...f, when: undefined, n: undefined } : f.rule || f.mode ? { weapon: f.weapon } : {});

export class FigureTalk {
  constructor(private t: Teller, private g: Figures) {}
  private number = (m: Metric, v: number) => (DIGITS[m] === 0 ? this.t.n0(v) : this.t.n1(v));

  answer(frame: Frame, f: Filter, or: Filter | null): Part[] {
    if (frame.kind === "rank") return this.first(frame, f);
    return or ? this.versus(frame, f, or) : this.one(frame, f);
  }

  private one(x: Extract<Frame, { kind: "stat" }>, f0: Filter): Part[] {
    const { t, g } = this, { metric: m } = x;
    let { agg } = x, f = f0;
    // "Combien de morts au dernier match": the last one of those the question is about.
    const one = agg === "last" || agg === "prev";
    // XP moves with the matches of a time: the session's when none is said.
    if (m === "xp" && !f.when && !f.n) f = { ...f, when: g.sessions[0]?.current ? "session" : "week" };
    if (x.least) {
      const l = g.select(f), k = g.atLeast(m, x.least, l);
      return [t.part(k && GOOD[m] === 1 ? "up" : "even", "fig.least", { where: t.where(f), v: k, k: x.least, what: this.what(m, x.least), m: l.length })];
    }
    if (["kill", "assist", "ka", "death", "special", "paint"].includes(m) && !agg) agg = x.count && (f.when === "day" || f.when === "yesterday" || f.when === "session" || f.when === "lastsession") ? "total" : "avg";
    const l = g.select(f), v = g.value(m, agg, l), where = t.where(f);
    if (!v || (m === "wr" && !v.n)) return [t.part("even", "fig.none", { where })];
    const n = v.n, w = v.w, rough = !one && n < ENOUGH && agg !== "max" && agg !== "total" && !["game", "time", "win", "loss"].includes(m), out: Part[] = [];
    const few = () => rough && out.push(t.part("even", "fig.few", { n }));
    const usual = this.usual(m, agg, f, v), mood: Mood = usual?.mood ?? "even", vars = { where, v: v.v, n, w, x: this.number(m, v.v), what: "" };
    if (t.has(`u.${m}`)) vars.what = t.l.say[`u.${m}`];
    const say = (key: string, more: Record<string, unknown> = {}, md: Mood = mood) => out.push(t.part(md, key, { ...vars, ...more }));

    if (m === "wr") say("fig.wr", { p: t.pct(v.v) });
    else if (m === "win" || m === "loss") say(f.n ? `fig.${m}N` : `fig.${m}`);
    else if (m === "game") say("fig.game");
    else if (m === "kd") say("fig.kd");
    else if (m === "ko" || m === "koloss") say(`fig.${m}`);
    else if (m === "time") return [t.part("even", "fig.time", { ...vars, left: spell(t.lang, v.v * 60_000), n: l.length })];
    else if (m === "duration") return [t.part("even", one ? "fig.durationLast" : agg === "max" && v.row ? "fig.longest" : agg === "low" && v.row ? "fig.shortest" : "fig.duration", { ...vars, left: spell(t.lang, v.v * 1000), ...(v.row ? { map: t.stage(v.row.stageId), date: t.day(new Date(v.row.playedAt), g.g.now) } : {}) })];
    else if (m === "xp") {
      const p = Math.round(v.v);
      return [t.part(p > 0 ? "up" : p < 0 ? "soft" : "even", Math.abs(p) < 2 ? "fig.xpEven" : p > 0 ? "fig.xpUp" : "fig.xpDown", { ...vars, v: Math.abs(p) })];
    } else if (m === "medal") return [t.part("up", "fig.medal", { ...vars, g: v.w })];
    else if (m === "winrun" || m === "lossrun") return [t.part(m === "winrun" ? "up" : "soft", agg === "max" || !v.v ? `fig.${m}Max` : `fig.${m}`, { ...vars, v: agg === "max" ? v.v : v.v || v.w })];
    else if (agg === "max") return [t.part("up", "fig.max", { ...vars, what: this.what(m, v.v), map: t.stage(v.row!.stageId), date: t.day(new Date(v.row!.playedAt), g.g.now) })];
    else if (one) say(agg === "last" ? "fig.last" : "fig.prev", { what: this.what(m, v.v) });
    else if (agg === "min") say("fig.min", { what: this.what(m, v.v) });
    else if (agg === "total") say("fig.total", { what: this.what(m, v.v), n: l.length });
    else say("fig.avg", { what: this.what(m, v.v) });
    if (few()) return out;
    // "Mes stats": what a match looks like, too.
    if (x.sum) {
      const [k, d, s] = (["kill", "death", "special"] as const).map((y) => g.value(y, "avg", l)?.v);
      if (k != null && d != null && s != null) return [...out, t.part("even", "fig.sum", { k: t.n1(k), d: t.n1(d), s: t.n1(s) })];
    }
    if (usual?.part) out.push(usual.part);
    else if (m === "wr" && n >= 20 && (v.v >= 0.6 || v.v <= 0.4)) out.push(t.part(v.v >= 0.6 ? "up" : "even", v.v >= 0.6 ? "fig.good" : "fig.bad"));
    return out;
  }
  /** "Deaths", in the form that goes with the figure as it is shown: 5.03 is said "5". */
  private what = (m: Metric, v: number) => (this.t.has(`u.${m}`) ? tell(this.t.lang, this.t.l.say[`u.${m}`], { v: DIGITS[m] === 0 ? Math.round(Math.abs(v)) : Math.round(Math.abs(v) * 10) / 10 }) : "");

  /** How it compares with what is usual, when both are known well enough. */
  private usual(m: Metric, agg: string | null, f: Filter, v: Value): { mood: Mood; part: Part | null } | null {
    const { t, g } = this, dir = GOOD[m];
    if (!dir || empty(f) || agg === "total" || agg === "max") return null;
    const one = agg === "last" || agg === "prev", ref = one ? {} : usualOf(f), l = g.select(ref).slice(one ? -51 : 0, one ? -1 : undefined), u = g.value(m, one ? "avg" : agg as "avg" | null, l);
    if (!u || u.n < 20 || (!one && (v.n < ENOUGH || v.n >= u.n * 0.9))) return null;
    const gap = v.v - u.v, least = GAP[m] ?? Math.max(0.4, u.v * (one ? 0.3 : 0.08)), text = m === "wr" ? t.pc(u.v) : this.number(m, u.v);
    if (Math.abs(gap) < least) return { mood: "even", part: t.part("even", "fig.same") };
    const good = gap * dir > 0;
    return { mood: good ? "up" : "soft", part: t.part(good ? "up" : "even", good ? "fig.better" : "fig.worse", { u: text }) };
  }

  /** "En Zones ou en Tour?": both, and the better one. */
  private versus(x: Extract<Frame, { kind: "stat" }>, f: Filter, or: Filter): Part[] {
    const { t, g } = this, m = x.metric, agg = GOOD[m] && m !== "wr" && m !== "kd" ? "avg" : null, a = g.value(m, agg, g.select(f)), b = g.value(m, agg, g.select(or));
    // Only what differs is named.
    const only = (p: Filter, q: Filter) => t.where(Object.fromEntries(Object.entries(p).filter(([k, v]) => q[k as keyof Filter] !== v)) as Filter), A = only(f, or), B = only(or, f);
    if (!a || !b) return [t.part("even", "fig.none", { where: a ? B : A })];
    const text = (v: Value) => (m === "wr" ? t.pc(v.v) : `${this.number(m, v.v)} ${this.what(m, v.v)}`.trim()), gap = a.v - b.v, dir = GOOD[m] ?? 1;
    const out = [t.part("even", "fig.or", { a: A, x: text(a), b: B, y: text(b) })];
    if (a.n < ENOUGH || b.n < ENOUGH) return [...out, t.part("even", "fig.few", { n: Math.min(a.n, b.n) })];
    return [...out, Math.abs(gap) < (GAP[m] ?? Math.max(0.4, b.v * 0.08)) ? t.part("even", "fig.orEven") : t.part("up", "fig.orBest", { a: gap * dir > 0 ? A : B })];
  }

  /** Which one comes first, and the next one (as many as asked). `skip`: "another one". */
  first(x: Extract<Frame, { kind: "rank" }>, f: Filter, skip = 0): Part[] {
    const { t, g } = this, { list, few } = g.rank(x.by, x.metric, x.order, f), a = list[skip], after = skip ? [] : list.slice(1, x.top ?? 2), where = t.where(f);
    if (!a || (list.length < 2 && !skip && x.metric !== "game")) return [t.part("even", "rank.none", { where })];
    const name = (p: Place) => (x.by === "map" ? t.stage(p.id) : x.by === "weapon" || x.by === "foe" || x.by === "ally" ? t.weapon(p.id, p.name) : x.by === "rule" ? t.rule(p.id as never) : x.by === "day" ? t.weekday(Number(p.id)) : x.by === "hour" ? t.hour(Number(p.id)) : p.name);
    const vars = { where, name: name(a), n: a.n, w: a.w, p: t.pct(a.v), v: a.v, x: this.number(x.metric, a.v), what: this.what(x.metric, a.v) }, own = `rank.${x.by}.${x.order}`;
    const mood: Mood = x.order === "worst" ? "even" : "up";
    const key = x.metric === "xp" && x.by === "rule" ? "rank.xp" : x.metric === "wr" ? (t.has(own) ? own : `rank.${x.order === "worst" || x.order === "least" ? "worst" : "best"}`) : x.metric === "game" ? (t.has(own) ? own : `rank.${x.order === "least" ? "least" : "most"}`) : "rank.value";
    const out = [t.part(mood, key, vars)];
    if (few && x.metric === "wr") return [...out, t.part("even", "fig.few", { n: a.n })];
    for (const b of after) out.push(t.part("even", t.has(`rank.${x.by}.next`) ? `rank.${x.by}.next` : x.metric === "game" ? "rank.nextN" : "rank.next", { name: name(b), x: x.metric === "wr" ? t.pc(b.v) : x.metric === "game" ? this.t.n0(b.v) : this.number(x.metric, b.v) }));
    return out;
  }
}
