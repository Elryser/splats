// The coach (1.9.2): what the player's matches show now, said at the right moment. A piece of advice comes with an answer
// about the same thing ("your win % in Tower Control" → what costs it), after a match, or when it is asked for. Nothing is
// made up: each one rests on a calculation of the pages, with enough matches. It keeps a few lines about its last pieces of
// advice (a fixed number, in the database), to vary them and to see later whether they worked.
import type { App } from "splats/app.ts";
import type { MatchRow, Rule } from "splats/types.ts";
import type { Mood, Part, Pick } from "splats/coach/voice.ts";
import { buildDecisive } from "splats/analyze/decisive.ts";
import { buildFatigue, pauseGain } from "splats/analyze/fatigue.ts";
import { cueKey, deathsKey, deathSummary, readDeaths, toReview } from "splats/analyze/deaths.ts";
import { goalsPayload } from "splats/analyze/analysis_api.ts";
import { insightsPayload } from "splats/analyze/insights_api.ts";
import { lossProfile } from "splats/analyze/loss_profile.ts";
import { sameWeaponBenchmark } from "splats/analyze/benchmark.ts";
import { weaponClass } from "splats/analyze/weapon_class.ts";
import { weaponsForRotation } from "splats/analyze/rotation_weapons.ts";
import { winFactors } from "splats/analyze/factors.ts";
import { winRate } from "splats/analyze/stats.ts";
import { ghosts } from "splats/analyze/ghost.ts";
import { trialNow } from "splats/analyze/builds_api.ts";
import { sessionForm } from "splats/coach/coach_api.ts";
import { weekPayload } from "splats/coach/challenges.ts";
import { ENOUGH, type Figures } from "./figures.ts";
import type { Filter } from "./meaning.ts";
import type { Teller } from "./say.ts";
import type { Metric } from "./words.ts";

export type Topic = "map" | "rule" | "weapon" | "foe" | "loss" | "session" | "fatigue" | "xp" | "build" | "stats" | "review" | "challenge" | "rotation" | "luck";
/** What the player has just asked about: the advice is about the same thing. */
export type About = { topics?: Topic[]; metric?: Metric; f?: Filter; /** A moment of the match, or a skill: `pro.<this>`. */ pro?: string };
/** Checked later: the figure it wants to change, and what it was. */
type Aim = { metric: "wr" | "death" | "kill" | "special" | "paint"; f: Filter; base: number; up: boolean };
export type Remark = {
  id: string;
  topics: Topic[];
  metric?: Metric;
  f?: Filter;
  /** How much it matters, 0 to 1. */
  weight: number;
  mood: Mood;
  /** `coach.<key>` says it; `how.<how>` says how to do it. */
  key: string;
  how: string;
  vars: Record<string, unknown>;
  aim?: Aim;
  /** True for what is only worth saying during a session. */
  live?: boolean;
};
type Note = { id: string; key: string; how: string; at: string; n: number; vars: Record<string, unknown>; aim?: Aim };
/** Never more lines than this: the notes stay a few KB for ever. */
const NOTES = 24, REST_MS = 3 * 86_400_000, CHECK = 10;
export const notesKey = (id: string) => `coach:${id}`;

const RANKED: Rule[] = ["zones", "tower", "rainmaker", "clams"];
const decided = (r: MatchRow) => r.mode !== "private" && (r.outcome === "win" || r.outcome === "loss");
const mean = (l: (number | null)[]) => {
  const v = l.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0;
};

export class Coach {
  constructor(private o: { app: App; id: string; t: Teller; g: Figures; now: Date; pick: Pick }) {}

  // ---------------------------------------------------------------- what the matches show

  private all: Remark[] | null = null;
  /** Everything worth saying now, whatever the question. */
  get remarks(): Remark[] {
    return this.all ??= this.look();
  }
  private look(): Remark[] {
    const { app, id, t, g, now } = this.o, rows = g.rows, st = app.settings(), out: Remark[] = [], p = t.pct;
    const add = (r: Omit<Remark, "how"> & { how?: string }) => out.push({ how: r.id, ...r });
    const safe = (f: () => void) => {
      try {
        f();
      } catch (e) {
        app.log.debug("micro: a remark was left out", e);
      }
    };
    const ranked = rows.filter((r) => decided(r) && RANKED.includes(r.rule)), usual = winRate(ranked).rate ?? 0.5, cur = g.sessions[0]?.current ? g.sessions[0] : null;
    if (ranked.length < ENOUGH) return out;
    const recent = ranked.slice(-200), last = rows.at(-1)!, wrAim = (f: Filter, base: number): Aim => ({ metric: "wr", f, base, up: true });

    // Maps, weapons in front, tilt, length, warm-up: the findings of Analysis.
    safe(() => {
      for (const x of insightsPayload(app.repo, { accountId: id }, t.loc, st.sessionGapMin, now).findings) {
        if (x.kind === "trial" || x.verdict === "unsure" || x.wr.rate == null) continue;
        const worse = x.verdict === "worse", vars = { p: p(x.wr.rate), map: x.stageName, rule: x.rule ? t.rule(x.rule) : "", name: x.weaponName, n: x.length ?? x.first }, f: Filter = { ...(x.rule ? { rule: x.rule } : {}), ...(x.stageId ? { map: x.stageId } : {}), ...(x.weaponId ? { foe: x.weaponId } : {}) };
        const topics: Topic[] = x.kind === "map" ? ["map", "rule"] : x.kind === "enemy" ? ["foe"] : ["session", "fatigue"];
        add({ id: `${x.kind}.${x.verdict}`, topics, f, weight: Math.min(1, 0.55 + Math.abs(x.impact) / 30), mood: worse ? "even" : "up", key: `${x.kind}.${x.verdict}`, how: x.kind === "enemy" && worse ? `foe.${weaponClass(x.weaponId ?? "")}` : `${x.kind}.${x.verdict}`, vars, ...(worse && (x.kind === "map" || x.kind === "enemy") ? { aim: wrAim(f, x.wr.rate) } : {}) });
      }
    });
    // How the losses come, in each rule.
    safe(() => {
      const h = lossProfile(recent).headline;
      if (h) add({ id: `loss.${h.kind}`, topics: ["loss", "rule"], f: { rule: h.rule }, weight: 0.8, mood: "even", key: `loss.${h.kind}`, vars: { rule: t.rule(h.rule), k: h.n, n: h.of }, aim: wrAim({ rule: h.rule }, winRate(recent.filter((r) => r.rule === h.rule)).rate ?? usual) });
    });
    // The rule that costs the most.
    safe(() => {
      const l = RANKED.map((rule) => ({ rule, w: winRate(recent.filter((r) => r.rule === rule)) })).filter((x) => x.w.n >= ENOUGH * 1.5).sort((a, b) => a.w.rate! - b.w.rate!), a = l[0], b = l.at(-1);
      if (!a || !b || a === b || b.w.rate! - a.w.rate! < 0.08) return;
      add({ id: "rule.worst", topics: ["rule", "map"], f: { rule: a.rule }, weight: 0.6, mood: "even", key: "rule.worst", how: `rule.${a.rule}`, vars: { rule: t.rule(a.rule), p: p(a.w.rate!), best: t.rule(b.rule), q: p(b.w.rate!) }, aim: wrAim({ rule: a.rule }, a.w.rate!) });
    });
    // Breaks, and the length of the sessions.
    safe(() => {
      const fat = buildFatigue(rows, st.sessionGapMin), gain = pauseGain(fat);
      if (gain && gain.pause > gain.direct + 0.04) add({ id: "pause", topics: ["fatigue", "session", "loss"], weight: 0.7, mood: "even", key: "pause", vars: { pause: p(gain.pause), direct: p(gain.direct) } });
      if (fat.ideal && cur && cur.keys.length >= fat.ideal.length - 2) add({ id: "ideal", topics: ["fatigue", "session"], weight: 0.95, mood: "even", key: "ideal", vars: { n: fat.ideal.length, k: cur.keys.length, p: p(fat.ideal.after) }, live: true });
      const h = fat.bestHours[0], at = h == null ? null : fat.byHour.find((x) => x.label === h || Number.parseInt(x.label) === Number(h));
      if (at?.wr.rate) add({ id: "hour", topics: ["fatigue", "session"], weight: 0.45, mood: "up", key: "hour", vars: { h: t.hour(Number.parseInt(h)), p: p(at.wr.rate) } });
    });
    // The matches where the set is decided.
    safe(() => {
      for (const d of buildDecisive(rows)) {
        const a = d.kinds.matchPoint, b = d.kinds.elimination, other = d.kinds.other.rate;
        if (other == null) continue;
        if (a.n >= ENOUGH && a.rate! < other - 0.07) add({ id: "matchpoint", topics: ["loss", "xp"], weight: 0.7, mood: "even", key: "matchpoint", vars: { p: p(a.rate!), q: p(other) } });
        if (b.n >= ENOUGH && Math.abs(b.rate! - other) >= 0.07) add({ id: b.rate! < other ? "edge" : "edge.better", topics: ["loss", "xp"], weight: b.rate! < other ? 0.7 : 0.45, mood: b.rate! < other ? "even" : "up", key: b.rate! < other ? "edge" : "edge.better", vars: { p: p(b.rate!), q: p(other) } });
      }
    });
    // What changes when the player wins.
    safe(() => {
      const f = winFactors(app.repo.teamRows({ accountId: id }).filter((r) => RANKED.includes(r.rule)).slice(-2400)).factors.find((x) => x.lo > 0 || x.hi < 0), metric = f && ({ kills: "kill", deaths: "death", specials: "special", paint: "paint" } as Record<string, Metric>)[f.stat];
      if (!f || !metric || (metric === "death") !== (f.coef < 0)) return;
      const of = (l: MatchRow[]) => mean(l.map((r) => r[f.stat as "kills"])), w = of(recent.filter((r) => r.outcome === "win")), l = of(recent.filter((r) => r.outcome === "loss"));
      // The two averages must say what the factor says: "you die less when you win" is not "5 when you win, 4.5 when you lose".
      if (Math.abs(w - l) / Math.max(1, l) > 0.08 && w > l === (metric !== "death")) add({ id: `factor.${metric}`, topics: ["stats", "loss"], metric, weight: 0.75, mood: "even", key: `factor.${metric}`, how: `stat.${metric}`, vars: { x: t.n1(w), y: t.n1(l) }, aim: { metric: metric as Aim["metric"], f: {}, base: (w + l) / 2, up: metric !== "death" } });
    });
    // The session against the usual, and the level against the luck.
    safe(() => {
      if (!cur || cur.keys.length < 4) return;
      const keys = new Set(cur.keys), here = rows.filter((r) => keys.has(r.key) && decided(r)), before = rows.filter((r) => !keys.has(r.key) && decided(r) && r.weaponId === last.weaponId).slice(-80);
      if (here.length < 4 || before.length < 20) return;
      const gap = (k: "deaths" | "kills" | "specials" | "paint") => {
        const x = mean(here.map((r) => r[k])), u = mean(before.map((r) => r[k]));
        return { x: t.n1(x), u: t.n1(u), v: (x - u) / Math.max(0.5, u), base: x };
      };
      const d = gap("deaths"), k = gap("kills"), s = gap("specials"), a = gap("paint"), now1 = (metric: Aim["metric"], base: number): Aim => ({ metric, f: {}, base, up: metric !== "death" });
      if (d.v >= 0.2) add({ id: "now.death", topics: ["stats", "session", "loss"], metric: "death", weight: 0.9, mood: "even", key: "now.death", how: "stat.death", vars: d, aim: now1("death", d.base), live: true });
      else if (d.v <= -0.2) add({ id: "now.alive", topics: ["stats", "session"], metric: "death", weight: 0.55, mood: "up", key: "now.alive", how: "stat.death", vars: d, live: true });
      if (s.v <= -0.2) add({ id: "now.special", topics: ["stats", "session"], metric: "special", weight: 0.75, mood: "even", key: "now.special", how: "stat.special", vars: s, aim: now1("special", s.base), live: true });
      if (a.v <= -0.15) add({ id: "now.paint", topics: ["stats", "session"], metric: "paint", weight: 0.65, mood: "even", key: "now.paint", how: "stat.paint", vars: a, aim: now1("paint", a.base), live: true });
      if (k.v >= 0.25) add({ id: "now.kill", topics: ["stats", "session"], metric: "kill", weight: 0.5, mood: "up", key: "now.kill", how: "stat.kill", vars: k, live: true });
      const form = sessionForm(rows, cur);
      if (form.formLow >= 3) add({ id: "form.low", topics: ["session", "fatigue"], weight: 0.85, mood: "soft", key: "form.low", how: "pause", vars: { n: form.formLow }, live: true });
      if (form.luck.verdict === "luck") add({ id: "luck", topics: ["luck", "session", "loss"], weight: 0.8, mood: "up", key: "luck", vars: { k: form.luck.goodLosses, n: form.luck.losses }, live: true });
      if (cur.streak >= 3) add({ id: "hot", topics: ["session"], weight: 0.6, mood: "up", key: "hot", vars: { n: cur.streak }, live: true });
      if (cur.streak <= -2) add({ id: "cold", topics: ["session", "loss", "fatigue"], weight: 0.85, mood: "soft", key: "cold", how: "pause", vars: { n: -cur.streak }, live: true });
    });
    // The rotations to come, on the player's good maps, and the weapon for the one of now.
    safe(() => {
      const at = now.getTime(), slots = app.schedules.all(now).filter((s) => s.mode === "x" && Date.parse(s.end) > at), rec = app.repo.stageRuleRecords(id);
      const good = slots.filter((s) => Date.parse(s.start) > at).map((s) => {
        const v = s.stages.map((x) => rec.get(`${x.id}|${s.rule}`) ?? { w: 0, l: 0 }), w = v.reduce((a, x) => a + x.w, 0), n = w + v.reduce((a, x) => a + x.l, 0);
        return { s, w, n };
      }).filter((x) => x.n >= ENOUGH && x.w / x.n >= usual + 0.05)[0];
      if (good) add({ id: "rotation", topics: ["rotation", "map", "rule", "session"], f: { rule: good.s.rule }, weight: 0.55, mood: "up", key: "rotation", vars: { time: t.clock(new Date(good.s.start)), rule: t.rule(good.s.rule), a: t.stage(good.s.stages[0].id), b: t.stage((good.s.stages[1] ?? good.s.stages[0]).id), p: p(good.w / good.n) } });
      const here = slots.find((s) => Date.parse(s.start) <= at), best = here && weaponsForRotation(rows, here.rule, here.stages.map((x) => x.id), 2);
      if (here && best && best[0]?.n >= 5 && best[0].weaponId !== last.weaponId && best[0].wins / best[0].n > usual + 0.05) add({ id: "weapon.now", topics: ["weapon", "rotation"], f: { rule: here.rule, weapon: best[0].weaponId }, weight: 0.6, mood: "up", key: "weapon.now", vars: { name: t.weapon(best[0].weaponId, best[0].weaponName), w: best[0].wins, n: best[0].n } });
    });
    // XP: the goal, and last season.
    safe(() => {
      const goals = goalsPayload(app.repo, id, now).rules;
      for (const rule of RANKED) {
        const x = goals[rule as "zones"], sets = x?.sets?.atPace ?? x?.sets?.setsWon;
        if (x?.goal != null && x.current != null && x.goal > x.current && sets) add({ id: "goal", topics: ["xp"], f: { rule }, weight: x.goal - x.current < 60 ? 0.8 : 0.5, mood: "up", key: "goal", vars: { rule: t.rule(rule), n: Math.ceil(x.goal - x.current), goal: t.n0(x.goal), sets } });
      }
      for (const r of ghosts(rows, now).rules) if (r.gap != null && Math.abs(r.gap) >= 20) add({ id: r.gap > 0 ? "ghost.ahead" : "ghost.behind", topics: ["xp"], f: { rule: r.rule }, weight: 0.45, mood: r.gap > 0 ? "up" : "even", key: r.gap > 0 ? "ghost.ahead" : "ghost.behind", vars: { n: Math.abs(Math.round(r.gap)), rule: t.rule(r.rule) } });
    });
    // The matches reviewed, the instruction kept for the session.
    safe(() => {
      const seen = readDeaths(app.repo.getMeta(deathsKey(id))), sum = deathSummary(rows, seen), cue = app.repo.getMeta(cueKey(id)), left = toReview(rows, seen).length;
      if (sum.top) add({ id: `cause.${sum.top.id}`, topics: ["review", "stats", "loss"], metric: "death", weight: 0.9, mood: "even", key: `cause.${sum.top.id}`, vars: { k: sum.top.n, n: sum.deaths }, aim: { metric: "death", f: {}, base: mean(recent.slice(-50).map((r) => r.deaths)), up: false } });
      else if (left >= 3 && sum.matches < 10) add({ id: "review", topics: ["review", "stats", "loss"], metric: "death", weight: 0.4, mood: "even", key: "review", vars: { n: left } });
      if (cue && cur) add({ id: "cue", topics: ["session", "stats"], weight: 0.6, mood: "even", key: "cue", vars: { text: cue }, live: true });
    });
    // The build being tried, the others with the same weapon, the challenges almost done.
    safe(() => {
      const x = trialNow(app.repo, id, t.loc) as { n?: number; target?: number } | null;
      if (x?.n && x.target && x.n < x.target) add({ id: "trial", topics: ["build"], weight: 0.5, mood: "even", key: "trial", vars: { n: x.n, m: x.target } });
      const b = sameWeaponBenchmark(app.repo.teamRows({ accountId: id }), last.weaponId), name = t.weapon(last.weaponId, last.weaponName);
      if (b?.basis === "weapon" && b.me.n >= 20 && b.me.deaths != null && b.others.deaths != null) {
        if (b.me.deaths > b.others.deaths * 1.12) add({ id: "bench.death", topics: ["weapon", "stats"], metric: "death", f: { weapon: last.weaponId }, weight: 0.7, mood: "even", key: "bench.death", how: "stat.death", vars: { name, x: t.n1(b.me.deaths * 4), y: t.n1(b.others.deaths * 4) }, aim: { metric: "death", f: { weapon: last.weaponId }, base: mean(recent.filter((r) => r.weaponId === last.weaponId).map((r) => r.deaths)), up: false } });
        if (b.me.specials != null && b.others.specials != null && b.me.specials < b.others.specials * 0.88) add({ id: "bench.special", topics: ["weapon", "stats", "build"], metric: "special", f: { weapon: last.weaponId }, weight: 0.65, mood: "even", key: "bench.special", how: "stat.special", vars: { name, x: t.n1(b.me.specials * 4), y: t.n1(b.others.specials * 4) } });
        if (b.me.deaths < b.others.deaths * 0.88) add({ id: "bench.alive", topics: ["weapon", "stats"], metric: "death", f: { weapon: last.weaponId }, weight: 0.45, mood: "up", key: "bench.alive", how: "stat.death", vars: { name, x: t.n1(b.me.deaths * 4), y: t.n1(b.others.deaths * 4) } });
      }
      const near = weekPayload(app.repo, id, t.loc, st.sessionGapMin, t.lang, now).items.filter((c) => !c.done && c.pct >= 60).sort((a, b) => b.pct - a.pct)[0];
      if (near) add({ id: "challenge", topics: ["challenge", "session"], weight: 0.45, mood: "up", key: "challenge", vars: { name: near.name, a: t.n0(near.value), b: t.n0(near.max) } });
    });
    // Getting better, or not.
    safe(() => {
      const a = winRate(ranked.slice(-50)), b = winRate(ranked.slice(-150, -50));
      if (b.n < 50 || Math.abs(a.rate! - b.rate!) < 0.06) return;
      add({ id: a.rate! > b.rate! ? "trend.up" : "trend.down", topics: ["stats", "xp", "session"], weight: 0.6, mood: a.rate! > b.rate! ? "up" : "even", key: a.rate! > b.rate! ? "trend.up" : "trend.down", vars: { p: p(a.rate!), q: p(b.rate!) } });
    });
    return out;
  }

  // ---------------------------------------------------------------- choosing one

  private notes(): Note[] {
    try {
      const v = JSON.parse(this.o.app.repo.getMeta(notesKey(this.o.id)) ?? "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }
  private note(r: Remark): void {
    const l = this.notes(), same = l.find((x) => x.id === idOf(r)), { x, y, p, q, u, ...names } = r.vars;
    void [x, y, p, q, u];
    const mine: Note = { id: idOf(r), key: r.key, how: r.how, at: this.o.now.toISOString(), n: (same?.n ?? 0) + 1, vars: names, ...(same?.aim ?? r.aim ? { aim: same?.aim ?? r.aim } : {}) };
    // The first time it was said is the one it is judged from.
    if (same?.aim) mine.at = same.at;
    this.o.app.repo.setMeta(notesKey(this.o.id), JSON.stringify([...l.filter((x) => x !== same), mine].slice(-NOTES)));
  }
  /** How well a remark answers what was asked, and how new it is; 0: not now. */
  private worth(r: Remark, about: About, notes: Note[]): number {
    const f = about.f ?? {}, g = r.f ?? {}, clash = (k: keyof Filter) => f[k] !== undefined && g[k] !== undefined && f[k] !== g[k], same = (k: keyof Filter) => f[k] !== undefined && f[k] === g[k];
    if (clash("rule") || clash("map") || clash("weapon") || clash("foe")) return 0;
    const close = Number(!!about.topics?.some((x) => r.topics.includes(x))) * 0.6 + Number(!!about.metric && about.metric === r.metric) * 0.8 + (["rule", "map", "weapon", "foe"] as const).reduce((a, k) => a + Number(same(k)) * 0.5, 0);
    const i = notes.findIndex((x) => x.id === idOf(r)), n = notes[i], age = n ? this.o.now.getTime() - Date.parse(n.at) : Infinity, last = i >= 0 ? notes.length - i : Infinity;
    // Said a moment ago, or among the last ones: something else first.
    const fresh = last <= 5 ? 0 : n && age < REST_MS ? 0.35 : 1;
    return (about.topics || about.metric || about.f ? close : 0.6) * (0.5 + r.weight) * fresh;
  }
  /** The remarks that suit the question, the best first. */
  ranked(about: About = {}, live = true): Remark[] {
    const notes = this.notes();
    return this.remarks.filter((r) => live || !r.live).map((r) => ({ r, w: this.worth(r, about, notes) })).filter((x) => x.w > 0.35).sort((a, b) => b.w - a.w).map((x) => x.r);
  }
  private say = (r: Remark): Part => this.o.t.part(r.mood, `coach.${r.key}`, r.vars);
  has = (r: Remark) => this.o.t.has(`coach.${r.key}`);

  /** What the player does well, the clearest first: findings that last, not the good news of the day. */
  strengths(f: Filter = {}): Part[] {
    return this.remarks.filter((r) => r.mood === "up" && !r.live && !PASSING.test(r.id) && this.has(r) && Object.entries(f).every(([k, v]) => !r.f?.[k as keyof Filter] || r.f[k as keyof Filter] === v)).sort((a, b) => b.weight - a.weight).map(this.say);
  }
  /** One piece of advice to go with an answer, or after a match. */
  one(about: About, live = true): { part: Part; remark: Remark } | null {
    const r = this.ranked(about, live).find(this.has);
    if (!r) return null;
    this.note(r);
    return { part: this.say(r), remark: r };
  }
  /** "Coache-moi": the three things that matter most, each about something else. */
  lesson(about: About): { parts: Part[]; remark: Remark | null } {
    const seen = new Set<string>(), l: Remark[] = [], notes = this.notes(), asked = !!(about.f && Object.keys(about.f).length);
    // What was said lately comes back in a lesson, only later in the list.
    const all = this.remarks.filter(this.has).map((r) => ({ r, w: (asked ? this.worth(r, about, []) : 0.5 + r.weight) - (notes.slice(-3).some((n) => n.id === idOf(r)) ? 0.4 : 0) })).filter((x) => x.w > 0.4).sort((a, b) => b.w - a.w);
    for (const { r } of all) {
      if (l.length === 3 || seen.has(r.topics[0])) continue;
      seen.add(r.topics[0]);
      l.push(r);
    }
    if (!l.length) return { parts: [this.o.t.part("up", "coach.nothing")], remark: null };
    this.note(l[0]);
    return { parts: [this.o.t.part("even", "coach.intro"), ...l.map(this.say), ...(l.length > 1 ? [this.o.t.part("up", "coach.outro")] : [])], remark: l[0] };
  }
  /**
   * What experienced players do (`pro.…`, written from their guides): about the rule, the weapon in front or the figure the
   * question is about. It is a general truth, not a finding: said as such, and less often than what the matches show.
   */
  pro(about: About): Part | null {
    const { t } = this.o, keys = this.proKeys(about);
    if (!keys.length) return null;
    const key = keys[this.o.pick("coach.pro", keys.length)];
    return t.part("even", key, { name: about.f?.foe ? t.weapon(about.f.foe) : "" });
  }
  private proKeys(about: About): string[] {
    const f = about.f ?? {}, on = (x: Topic) => !!about.topics?.includes(x);
    if (about.pro && this.o.t.has(`pro.${about.pro}`)) return [`pro.${about.pro}`];
    return [
      ...(f.foe ? [`how.foe.${classOf(f.foe)}`] : []), ...(f.rule && RANKED.includes(f.rule) ? [`pro.${f.rule}`] : []),
      ...(about.metric === "death" ? ["pro.death", "pro.numbers"] : about.metric === "kill" || about.metric === "kd" ? ["pro.kill"] : about.metric === "special" ? ["pro.special"] : about.metric === "paint" ? ["pro.paint"] : []),
      ...(on("loss") ? ["pro.numbers", "pro.loss", "pro.death", "pro.end"] : []), ...(on("session") || on("fatigue") ? ["pro.session", "pro.warmup"] : []), ...(on("weapon") || on("build") ? ["pro.weapon"] : []), ...(on("review") ? ["pro.review"] : []), ...(on("map") || on("rotation") ? ["pro.open", "pro.warmup"] : []),
    ].filter(this.o.t.has);
  }
  /** For the player's language model (smart.ts): the findings about something, and the keys of what experienced players do. */
  seen(about: About, most: number): string[] {
    return this.ranked(about).filter(this.has).slice(0, most).map((r) => this.say(r).text);
  }
  known(about: About): string[] {
    const own = this.proKeys(about), how = this.ranked(about).slice(0, 2).map((r) => `how.${r.how}`).filter(this.o.t.has);
    return [...new Set([...own, ...how, ...(own.length ? [] : ["pro.numbers", "pro.death", "pro.loss"])])];
  }
  /** "Comment on joue en Tour ?", "comment battre un chargeur ?": the player's own figure, what the best do, and what their matches show. */
  howto(about: About): Part[] {
    const { t, g } = this.o, f = about.f ?? {}, out: Part[] = [], w = Object.keys(f).length ? g.value("wr", null, g.select(f)) : null;
    if (w && w.n >= ENOUGH) out.push(t.part("even", f.foe ? "howto.foe" : f.weapon ? "howto.weapon" : f.map ? "howto.map" : "howto.you", { where: t.where(f), rule: f.rule ? t.rule(f.rule) : "", name: f.foe || f.weapon ? t.weapon((f.foe ?? f.weapon)!) : "", p: t.pct(w.v), n: w.n }));
    if (!Object.keys(f).length && !about.metric && !about.topics && !about.pro) about = { topics: ["loss"] };
    const pro = this.pro(about.pro ? about : f.foe ? { f } : f.weapon && !f.rule ? { ...about, topics: ["weapon"] } : f.map && !f.rule ? { ...about, topics: ["map"] } : about), mine = about.pro && !Object.keys(f).length ? null : this.ranked({ ...about, f }, true).find((r) => this.has(r) && (f.map ? r.f?.map === f.map : f.rule ? r.f?.rule === f.rule : f.foe ? r.f?.foe === f.foe : r.metric === about.metric || !!about.topics?.some((x) => r.topics.includes(x))));
    if (pro) out.push(pro);
    if (mine) this.note(mine), out.push(this.say(mine));
    return out.length ? out : [t.part("even", "coach.howWhat")];
  }
  /** "Comment je fais ?": how to follow the last piece of advice. */
  how(r: { how: string; vars: Record<string, unknown> } | null = this.notes().at(-1) ?? null): Part[] {
    const { t } = this.o;
    if (!r) return [t.part("even", "coach.howWhat")];
    const key = [`how.${r.how}`, `how.${r.how.split(".")[0]}`].find(t.has);
    return [t.part("even", key ?? "how.any", r.vars)];
  }
  /** "Ça marche, tes conseils ?": what has changed since each one, on at least ten matches. */
  did(): Part[] {
    const { t, g } = this.o, seen = this.notes().filter((n) => n.aim).map((n) => {
      const l = g.select(n.aim!.f).filter((r) => r.playedAt > n.at), v = l.length >= CHECK ? g.value(n.aim!.metric, n.aim!.metric === "wr" ? null : "avg", l) : null;
      return v ? { n, v, good: (v.v - n.aim!.base) * (n.aim!.up ? 1 : -1), rel: Math.abs(v.v - n.aim!.base) / Math.max(0.05, n.aim!.base) } : null;
    }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.rel - a.rel);
    if (!seen.length) return [t.part("even", "coach.didSoon", { n: CHECK })];
    return seen.slice(0, 2).map(({ n, v, good, rel }) => {
      const wr = n.aim!.metric === "wr", show = (x: number) => (wr ? t.pc(x) : t.n1(x)), what = wr ? t.where(n.aim!.f) || t.say("coach.overall") : "";
      return t.part(rel < 0.05 ? "even" : good > 0 ? "up" : "even", `coach.did.${wr ? "wr" : n.aim!.metric}.${rel < 0.05 ? "same" : good > 0 ? "yes" : "no"}`, { where: what, x: show(v.v), y: show(n.aim!.base), n: v.n });
    });
  }
}
/** Good news that is not a strength: something to come, or to finish. */
const PASSING = /^(goal|rotation|weapon\.now|challenge|ghost|hour|luck|trial)/;
const classOf = (weapon: string) => (weapon.startsWith("class:") ? weapon.slice(6) : weaponClass(weapon));
/** The same advice about another map is another one. */
const idOf = (r: Remark) => [r.id, r.f?.rule, r.f?.map, r.f?.weapon, r.f?.foe].filter(Boolean).join("|");
