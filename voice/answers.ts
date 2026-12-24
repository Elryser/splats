// What SPLATS answers aloud (1.9.1): every question of lang/<language>.json, with the player's own matches. The sentences
// are in the same file ("say"), the figures come from the calculations of the pages. Nothing is written or played here:
// what has to be done (start a break, keep a match, open a page...) is given back to service.ts.
import type { App } from "splats/app.ts";
import { dict } from "splats/i18n_server.ts";
import { Localizer } from "splats/lexicon/localize.ts";
import type { MatchRow, Rule } from "splats/types.ts";
import type { RankedRule } from "splats/collect/records.ts";
import type { AppLang } from "splats/lang.ts";
import type { RotationMode, RotationSlot } from "splats/schedules/schedules.ts";
import { buildSessions, type Session } from "splats/analyze/sessions.ts";
import { buildFatigue, pauseGain } from "splats/analyze/fatigue.ts";
import { buildRecords } from "splats/analyze/personal_records.ts";
import { currentX } from "splats/analyze/overview.ts";
import { goalsPayload } from "splats/analyze/analysis_api.ts";
import { insightsPayload } from "splats/analyze/insights_api.ts";
import { forecast } from "splats/analyze/forecast.ts";
import { ghosts } from "splats/analyze/ghost.ts";
import { lossProfile } from "splats/analyze/loss_profile.ts";
import { buildMatchups, recurring, teammates } from "splats/analyze/matchups.ts";
import { weaponsForRotation } from "splats/analyze/rotation_weapons.ts";
import { readGaps, rankProgress } from "splats/analyze/rank_points.ts";
import { periodStart } from "splats/analyze/weekly.ts";
import { winRate } from "splats/analyze/stats.ts";
import { cueKey } from "splats/analyze/deaths.ts";
import { sessionForm, sessionGoals } from "splats/coach/coach_api.ts";
import { seasonPayload, weekPayload } from "splats/coach/challenges.ts";
import { achPayload } from "splats/coach/achievements.ts";
import { choose, endLine, matchLines, type Mood, type Part, type Pick, TOPICS, VOICE_DEFAULT, WAYS } from "splats/coach/voice.ts";
import { tell } from "./langs.ts";
import { NO_SPACE } from "./say.ts";
import type { Said, Speech } from "./understand.ts";

/** What "yes" and "no" answer. */
export type Question = "pause" | "back";
export type Act =
  | { do: "pause"; minutes: number }
  | { do: "note"; key: string; session: string }
  | { do: "volume" | "rate"; by: number }
  | { do: "open"; page: string }
  | { do: "unpause" | "hush" | "talk" | "sleep" | "repeat" };
export type Reply = { parts: Part[]; ask?: Question; act?: Act };
export type Talk = {
  app: App;
  id: string;
  now: Date;
  pick: Pick;
  l: Speech;
  /** "Another one": 0 for the first answer, 1 for the next... */
  nth: number;
  /** A break is running. */
  paused: boolean;
  /** 1.9.2: "the maps in Anarchy": the mode said with the question. */
  mode?: string;
  /** The matches the question is about ("my worst map in Clam Blitz"); all of them when it does not say. */
  within?: (rows: MatchRow[]) => MatchRow[];
};

const RANKED: Rule[] = ["zones", "tower", "rainmaker", "clams"];
/** Matches before a map or a weapon is judged, and the usual break. */
const MIN = 10, PAUSE = 5;
const decided = (r: MatchRow) => r.mode !== "private" && (r.outcome === "win" || r.outcome === "loss");
const rate = (l: MatchRow[]) => winRate(l.filter(decided));
const pct = (v: number) => Math.round(v * 100);

export async function answer(said: Said, c: Talk): Promise<Reply> {
  const { app, id, now, l } = c, st = app.settings(), lang = st.lang, d = dict(lang), loc = new Localizer(app.repo.lexicon(), lang);
  const say = (key: string, vars: Record<string, unknown> = {}) => {
    const ways = l.say[key].split(WAYS), s = tell(lang, ways[Math.min(ways.length - 1, c.pick(`m.${key}`, ways.length))], vars);
    return s.charAt(0).toLocaleUpperCase(lang) + s.slice(1);
  };
  const part = (mood: Mood, key: string, vars?: Record<string, unknown>): Part => ({ mood, text: say(key, vars) });
  const only = (mood: Mood, key: string, vars?: Record<string, unknown>): Reply => ({ parts: [part(mood, key, vars)] });

  const rows = [...app.repo.allMatches({ accountId: id })].sort((a, b) => a.playedAt.localeCompare(b.playedAt)), last = rows.at(-1) ?? null, scope = c.within?.(rows) ?? rows;
  const sessions = buildSessions(rows, st.sessionGapMin, now), cur = sessions[0]?.current ? sessions[0] : null;
  const slots = app.schedules.all(now), at = now.getTime(), n0 = (v: number) => Math.round(v).toLocaleString(lang, { useGrouping: false });
  const asked = c.mode === "anarchy" ? "anarchy_series" : c.mode;
  const mode: RotationMode = ["x", "anarchy_series", "anarchy_open", "turf", "challenge", "fest"].includes(asked ?? "") ? asked as RotationMode : cur && last && ["x", "anarchy_series", "anarchy_open", "turf"].includes(last.mode) ? last.mode as RotationMode : "x";
  const onNow = (m: RotationMode) => slots.find((s) => s.mode === m && Date.parse(s.start) <= at), onNext = (m: RotationMode) => slots.filter((s) => s.mode === m && Date.parse(s.start) > at);
  const rule = said.slots.rule ?? (cur && last && RANKED.includes(last.rule) ? last.rule : null) ?? (RANKED.includes(onNow("x")?.rule as Rule) ? onNow("x")!.rule : "zones");
  const ruleName = (r: Rule) => d.rulesShort[r as "zones"] ?? d.rules[r] ?? r, stage = (s: { id: string; name: string }) => loc.name("stage", s.id, s.name), weapon = (w: { weaponId: string; weaponName: string }) => loc.name("weapon", w.weaponId, w.weaponName);
  const maps = (s: RotationSlot) => ({ rule: ruleName(s.rule), a: stage(s.stages[0]), b: stage(s.stages[1] ?? s.stages[0]) });
  const clock = (t: Date) => t.toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" });
  const lasts = (ms: number) => spell(lang, ms), names = (x: string[]) => new Intl.ListFormat(lang, { type: "conjunction" }).format(x);
  const record = app.repo.stageRuleRecords(id), onMaps = (s: RotationSlot) => {
    const v = s.stages.map((x) => record.get(`${x.id}|${s.rule}`) ?? { w: 0, l: 0 }), w = v.reduce((a, x) => a + x.w, 0), n = w + v.reduce((a, x) => a + x.l, 0);
    return n >= MIN ? w / n : null;
  };
  /** A word on the maps, when there is enough to say so. */
  const howGood = (s: RotationSlot): Part[] => {
    const p = onMaps(s);
    return p == null ? [] : [part(p >= 0.53 ? "up" : p <= 0.47 ? "soft" : "even", p >= 0.53 ? "hereGood" : p <= 0.47 ? "hereBad" : "hereEven", { p: pct(p) })];
  };
  const seen = (key: string, w: { wins: number; losses: number }, vars: Record<string, unknown> = {}) => ({ ...vars, w: w.wins, n: w.wins + w.losses, p: pct(w.wins / Math.max(1, w.wins + w.losses)), key });
  const streakLine = (s: Session): Part[] => (s.streak >= 3 ? [part("up", "runUp", { n: s.streak })] : s.streak <= -2 ? [part("soft", "runDown", { n: -s.streak })] : []);
  const xpLine = (s: Session): Part[] => {
    const v = Math.round(Object.values(s.xp).reduce((a, x) => a + (x ?? 0), 0));
    return Math.abs(v) < 2 ? [] : [part(v > 0 ? "up" : "soft", v > 0 ? "xpUp" : "xpDown", { n: Math.abs(v) })];
  };
  const setLine = (r: MatchRow | null): Part[] => {
    if (!r?.set || r.set.placement) return [];
    const { wins: a, losses: b, maxWins, maxLosses } = r.set;
    if (a >= maxWins || b >= maxLosses) return [];
    const goal = a === maxWins - 1, edge = b === maxLosses - 1;
    return [part(edge && !goal ? "even" : a >= b ? "up" : "even", goal && edge ? "setLast" : goal ? "setPoint" : edge ? "setEdge" : "set", { a, b })];
  };
  const pauseLine = (): Part[] => {
    const g = pauseGain(buildFatigue(rows, st.sessionGapMin));
    return g && g.pause > g.direct + 0.03 ? [part("even", "stopWhy", { pause: pct(g.pause), direct: pct(g.direct) })] : [];
  };
  /** The best weapons for a rotation. */
  const weaponsAt = (s: RotationSlot | undefined, r: Rule) => weaponsForRotation(rows, s?.rule ?? r, s?.stages.map((x) => x.id) ?? [], 5);
  const list = <T>(all: T[]): T | null => all[c.nth] ?? null;
  const period = (key: "day" | "yesterday" | "week" | "month"): Reply => {
    const from = periodStart(now, key === "yesterday" ? "day" : key, key === "yesterday" ? 1 : 0).getTime(), to = key === "yesterday" ? periodStart(now, "day").getTime() : Infinity;
    const w = rate(rows.filter((r) => Date.parse(r.playedAt) >= from && Date.parse(r.playedAt) < to)), when = l.say[`when.${key}`];
    return w.n ? { parts: [part(w.rate! >= 0.55 ? "up" : "even", "period", seen(key, w, { when }))] } : only("even", "periodNone", { when });
  };
  const luck = (): Reply | null => {
    const s = cur ?? sessions[0];
    if (!s) return null;
    const { luck: v } = sessionForm(rows, s);
    return v.verdict === "luck" ? only("soft", "luckYes", { k: v.goodLosses, n: v.losses }) : v.verdict === "level" ? { ...only("soft", "luckNo"), ask: "pause" } : null;
  };
  const findings = (verdict?: "worse") => insightsPayload(app.repo, { accountId: id }, loc, st.sessionGapMin, now).findings.filter((x) => x.kind !== "trial" && x.verdict !== "unsure" && (!verdict || x.verdict === verdict));
  const tip = (x: ReturnType<typeof findings>[number]) => only(x.verdict === "better" ? "up" : "even", `tip.${x.kind}.${x.verdict}`, { p: pct(x.wr.rate!), map: x.stageName, rule: x.rule ? ruleName(x.rule) : "", name: x.weaponName, n: x.length ?? x.first });

  if (!rows.length && !["now", "next", "when", "left", "help", "hello", "thanks", "how", "who", "time", "repeat", "louder", "softer", "faster", "slower", "hush", "talk", "sleep", "open", "bye", "no", "yes"].includes(said.ask)) return only("even", "nothing");

  switch (said.ask) {
    case "session": {
      const s = cur ?? sessions[0];
      if (!s) return only("even", "nothing");
      if (!cur) return only("even", "sessionOld", { w: s.wins, n: s.wins + s.losses });
      return { parts: [part(s.wins >= s.losses ? "up" : "even", "session", { w: s.wins, n: s.wins + s.losses }), ...xpLine(s), ...(setLine(last).length ? setLine(last) : streakLine(s))] };
    }
    case "set": {
      const p = cur ? setLine(last) : [];
      return p.length ? { parts: p } : only("even", "setNone");
    }
    case "xp": {
      // Only Match X has an XP.
      if (c.mode && c.mode !== "x") return only("even", "page.empty");
      const { xp } = currentX(app.repo, id, rule, now), change = Math.round(cur?.xp[rule] ?? 0);
      if (xp == null) return only("even", "xpNone", { rule: ruleName(rule) });
      return { parts: [part("even", "xp", { n: n0(xp), rule: ruleName(rule) }), ...(change ? [part(change > 0 ? "up" : "soft", change > 0 ? "xpMore" : "xpLess", { n: Math.abs(change) })] : [])] };
    }
    case "peak": {
      const top = Math.max(app.repo.getProfile(id)?.xMax?.[rule as "zones"]?.power ?? 0, buildRecords(rows, st.sessionGapMin).find((r) => r.id === `xp:${rule}`)?.value ?? 0), { xp } = currentX(app.repo, id, rule, now);
      if (!top) return only("even", "xpNone", { rule: ruleName(rule) });
      const gap = xp == null ? null : Math.round(top - xp);
      return { parts: [part("up", "peak", { n: n0(top), rule: ruleName(rule) }), ...(gap == null ? [] : [gap < 1 ? part("up", "peakNow") : part("even", "peakGap", { n: gap })])] };
    }
    case "goal": {
      const g = goalsPayload(app.repo, id, now).rules[rule], s = cur ? sessionGoals(app.repo, id, cur, rows).filter((x) => x.value != null) : [];
      const w = dict(lang) as unknown as { say: { stat: Record<string, string> } }, n1 = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 1 });
      const mine = s.slice(0, 1).map((x) => part(x.met ? "up" : "even", x.met ? "statMet" : "stat", { stat: w.say.stat[x.stat], v: n1(x.value!), t: n1(x.target) }));
      if (g?.goal == null) return mine.length ? { parts: mine } : only("even", "goalNone", { rule: ruleName(rule) });
      if (g.current == null) return only("even", "xpNone", { rule: ruleName(rule) });
      if (g.current >= g.goal) return { parts: [part("up", "goalDone", { goal: n0(g.goal), rule: ruleName(rule) }), ...mine] };
      const sets = g.sets?.atPace ?? g.sets?.setsWon;
      return { parts: [part("even", "goal", { n: Math.ceil(g.goal - g.current), goal: n0(g.goal), rule: ruleName(rule) }), ...(sets ? [part("even", "goalSets", { n: sets })] : []), ...mine] };
    }
    case "last": {
      const s = sessions[0], all = matchLines({ rows, session: s, lossStreak: st.stopLoss.lossStreak, tooLong: false, done: { challenges: [], near: [], achievements: [], season: [] }, goals: [], forecast: null, judged: null, cue: null }, lang, c.pick);
      const form = sessionForm(rows, s).scores[last!.key], parts = choose(all, { ...VOICE_DEFAULT, amount: 2, topics: [...TOPICS].filter((x) => x !== "break") });
      const usual = rows.slice(0, -1).filter((r) => decided(r) && r.kills != null && r.deaths != null).slice(-50), avg = (f: (r: MatchRow) => number) => Math.round(usual.reduce((a, r) => a + f(r), 0) / usual.length);
      const stats = usual.length >= MIN && last!.kills != null ? [part("even", "lastStats", { k: last!.kills, d: last!.deaths, uk: avg((r) => r.kills!), ud: avg((r) => r.deaths!) })] : [];
      return { parts: [...parts, ...stats, ...(form == null ? [] : [part(form >= 60 ? "up" : form < 40 ? "soft" : "even", form >= 60 ? "formHigh" : form < 40 ? "formLow" : "formEven")])] };
    }
    case "now": {
      const s = onNow(mode);
      if (s?.rule === "turf" && l.say.nowTurf) return only("even", "nowTurf", { ...maps(s), mode: d.modes[s.mode], left: lasts(Date.parse(s.end) - at) });
      return s ? { parts: [part("even", "now", { ...maps(s), mode: d.modes[s.mode], left: lasts(Date.parse(s.end) - at) }), ...howGood(s)] } : only("even", "later");
    }
    case "next": {
      const s = onNext(mode)[c.nth];
      return s ? { parts: [part("even", "next", { ...maps(s), left: lasts(Date.parse(s.start) - at) }), ...howGood(s)] } : only("even", "later");
    }
    case "when": {
      const r = said.slots.rule ?? rule, s = [onNow(mode), ...onNext(mode)].filter((x) => x?.rule === r)[c.nth];
      if (!s) return only("even", "whenNone", { rule: ruleName(r), mode: d.modes[mode] });
      return Date.parse(s.start) <= at ? only("up", "whenNow", { ...maps(s), left: lasts(Date.parse(s.end) - at) }) : { parts: [part("even", "when", { ...maps(s), time: clock(new Date(s.start)), left: lasts(Date.parse(s.start) - at) }), ...howGood(s)] };
    }
    case "left": {
      const s = onNow(mode), next = onNext(mode)[0];
      return s && next ? only("even", "left", { ...maps(next), left: lasts(Date.parse(s.end) - at) }) : only("even", "later");
    }
    case "weapon": {
      const s = onNow(mode), all = weaponsAt(s, rule), w = list(all), next = all[c.nth + 1];
      if (!w) return only("even", "few");
      return { parts: [w.n >= 4 ? part("up", "weapon", { name: weapon(w), w: w.wins, n: w.n }) : part("up", "weaponRule", { name: weapon(w), rule: ruleName(s?.rule ?? rule) }), ...(next && !c.nth ? [part("even", "weaponElse", { name: weapon(next) })] : [])] };
    }
    case "play": {
      const all = (["x", "anarchy_series", "anarchy_open"] as const).flatMap((m) => {
        const s = onNow(m), p = s ? onMaps(s) : null;
        return s && p != null ? [{ s, p }] : [];
      }).sort((a, b) => b.p - a.p), best = list(all);
      if (!all.length) return only("even", "few");
      if (!best || (!c.nth && all.length > 1 && all[0].p - all[all.length - 1].p < 0.04)) return only("even", "playEven");
      return only("up", "play", { ...maps(best.s), mode: d.modes[best.s.mode], p: pct(best.p) });
    }
    case "continue": {
      if (!cur) return only("up", "goStart");
      const n = cur.keys.length, set = setLine(last), fat = buildFatigue(rows, st.sessionGapMin), ideal = fat.idealLength, low = sessionForm(rows, cur).formLow, hour = now.getHours();
      if (-cur.streak >= st.stopLoss.lossStreak) return { parts: [part("soft", "stopLosses", { n: -cur.streak }), ...pauseLine(), part("even", "askPause", { n: PAUSE })], ask: "pause" };
      if (set.length) return { parts: [part("even", "goSet"), ...set] };
      if (low >= st.stopLoss.formStreak) return { parts: [part("soft", "stopForm", { n: low }), part("even", "askPause", { n: PAUSE })], ask: "pause" };
      if (ideal && n >= ideal) return only("even", "stopLong", { n: ideal });
      if (hour >= 1 && hour < 6) return only("even", "stopLate", { time: clock(now) });
      if (cur.streak >= 3) return only("up", "goStreak", { n: cur.streak });
      return ideal ? only("up", "goRoom", { n: ideal, k: n }) : only("up", "go");
    }
    case "pause": {
      const minutes = said.slots.n ?? PAUSE;
      return { ...only("even", "pause", { n: minutes }), act: { do: "pause", minutes } };
    }
    case "resume": return { ...only("up", c.paused ? "back" : "backNone"), act: { do: "unpause" } };
    case "forecast": {
      const f = forecast(rows, st.sessionGapMin, now), call = f.live?.call ?? f.next?.call;
      return call == null ? only("even", "few") : { parts: [part("even", "forecast", { n: call }), ...(f.judged.length >= 3 ? [part(f.you >= f.splats ? "up" : "even", "forecastScore", { a: f.you, b: f.splats })] : [])] };
    }
    case "map": {
      const map = said.slots.map!, r = said.slots.rule, mine = rows.filter((x) => x.stageId === map && (!r || x.rule === r)), w = rate(mine), name = loc.name("stage", map, mine[0]?.stageName ?? map);
      if (w.n < 3) return only("even", "mapNone", { map: name });
      const usual = rate(rows).rate!, best = bestWeapons(mine, 5)[0];
      return { parts: [part("even", r ? "mapRule" : "map", seen("map", w, { map: name, rule: r ? ruleName(r) : "" })), ...(w.n >= MIN && w.rate! >= usual + 0.05 ? [part("up", "mapGood")] : w.n >= MIN && w.rate! <= usual - 0.05 ? [part("soft", "mapBad")] : []),
        ...(best ? [part("even", "mapWeapon", { name: weapon(best) })] : [])] };
    }
    case "here": {
      const s = onNow(mode);
      if (!s) return only("even", "later");
      const parts = s.stages.flatMap((x) => {
        const w = rate(rows.filter((r) => r.stageId === x.id && r.rule === s.rule));
        return w.n >= 3 ? [part("even", "map", seen("here", w, { map: stage(x) }))] : [];
      });
      return parts.length ? { parts } : only("even", "few");
    }
    case "best":
    case "worst": {
      const ranked = scope.filter((r) => decided(r) && RANKED.includes(r.rule)), by = (key: (r: MatchRow) => string) => [...Map.groupBy(ranked, key).values()].map((g) => ({ map: loc.name("stage", g[0].stageId, g[0].stageName), rule: ruleName(g[0].rule), w: rate(g) }))
        .filter((x) => x.w.n >= MIN).sort((a, b) => (said.ask === "best" ? b.w.rate! - a.w.rate! : a.w.rate! - b.w.rate!) || b.w.n - a.w.n);
      // A map in a rule; with few matches, the map in every rule.
      const cells = by((r) => `${r.stageId}|${r.rule}`), all = cells.length ? cells : by((r) => r.stageId), x = list(all), next = all[c.nth + 1], mood = said.ask === "best" ? "up" : "even";
      return x ? { parts: [part(mood, cells.length ? said.ask : "map", seen("best", x.w, x)), ...(next && !c.nth && cells.length ? [part("even", "bestNext", next)] : [])] } : only("even", c.nth ? "noMore" : "few");
    }
    case "arsenal": {
      const all = bestWeapons(scope, MIN), x = list(all), next = all[c.nth + 1];
      return x ? { parts: [part("up", "arsenal", seen("arsenal", x.w, { name: weapon(x) })), ...(next && !c.nth ? [part("even", "arsenalNext", { name: weapon(next), p: pct(next.w.rate!) })] : [])] } : only("even", "few");
    }
    case "with": {
      const mine = rows.filter((r) => r.weaponId === said.slots.weapon), w = rate(mine);
      return w.n >= 3 ? only(w.rate! >= rate(rows).rate! ? "up" : "even", "with", seen("with", w, { name: weapon(mine[0]) })) : only("even", "few");
    }
    case "foe": {
      const all = buildMatchups(app.repo.teamRows({ accountId: id })).enemies.filter((e) => e.wr.n >= 20).sort((a, b) => a.wr.rate! - b.wr.rate!), x = list(all), easy = all.at(-1);
      return x ? { parts: [part("even", "foe", { name: weapon(x), p: pct(x.wr.rate!) }), ...(easy && !c.nth && easy !== x ? [part("up", "foeEasy", { name: weapon(easy), p: pct(easy.wr.rate!) })] : [])] } : only("even", "few");
    }
    case "why": {
      const h = lossProfile(scope.filter((r) => r.mode !== "private").slice(-150)).headline, v = cur ? luck() : null;
      const all: Reply[] = [...(v ? [v] : []), ...(h ? [only("even", `why.${h.kind}`, { rule: ruleName(h.rule), k: h.n, n: h.of })] : []), ...findings("worse").map(tip)], x = list(all);
      return x ?? (all.length ? only("even", "noMore") : await answer({ ...said, ask: "foe" }, c));
    }
    case "tip": {
      const cue = app.repo.getMeta(cueKey(id)), all = [...findings().map(tip), ...(cue ? [only("even", "cue", { text: cue })] : [])];
      return list(all) ?? (all.length ? only("even", "noMore") : await answer({ ...said, ask: "foe" }, c));
    }
    case "better": {
      const mine = scope.filter(decided), a = rate(mine.slice(-50)), b = rate(mine.slice(-150, -50));
      if (b.n < 50) return only("even", "few");
      const gap = a.rate! - b.rate!, key = gap >= 0.03 ? "betterUp" : gap <= -0.03 ? "betterDown" : "betterEven";
      return only(gap >= 0.03 ? "up" : gap <= -0.03 ? "soft" : "even", key, { p: pct(a.rate!), q: pct(b.rate!) });
    }
    case "defis": {
      const w = weekPayload(app.repo, id, loc, st.sessionGapMin, lang, now), left = w.items.filter((x) => !x.done).sort((a, b) => b.pct - a.pct), x = list(left);
      if (!w.items.length) return only("even", "few");
      if (!left.length) return only("up", "defisAll");
      return x ? { parts: [...(c.nth ? [] : [part("even", "defis", { k: w.items.length - left.length, n: w.items.length })]), part("up", "defiLeft", { name: x.name, a: n0(x.value), b: n0(x.max) })] } : only("even", "noMore");
    }
    case "ach": {
      const near = achPayload(app.repo, id, loc, st.sessionGapMin, lang, now).items.filter((x) => !x.done && x.name && x.max > 1).sort((a, b) => b.pct - a.pct), x = list(near);
      return x ? only("up", "ach", { name: x.name, a: n0(x.value), b: n0(x.max) }) : only("up", "noMore");
    }
    case "season": {
      const s = seasonPayload(app.repo, id, st.sessionGapMin, lang, now);
      return { parts: [part("even", "season", { name: s.name, n: Math.max(0, s.days - s.day) }), part("up", "seasonDone", { a: s.done, b: s.total })] };
    }
    case "ghost": {
      const g = ghosts(rows, now).rules.find((r) => r.rule === rule);
      if (g?.gap == null) return only("even", "ghostNone", { rule: ruleName(rule) });
      return only(g.gap >= 0 ? "up" : "even", g.gap >= 0 ? "ghostAhead" : "ghostBehind", { n: Math.abs(Math.round(g.gap)), rule: ruleName(rule) });
    }
    case "streak": {
      const top = buildRecords(rows, st.sessionGapMin).find((r) => r.id === "winStreak")?.value ?? 0, s = cur?.streak ?? 0;
      return { parts: [...(s >= 2 ? [part("up", "runUp", { n: s })] : s <= -2 ? [part("soft", "runDown", { n: -s })] : []), ...(top ? [part("even", "streakTop", { n: top })] : [])] };
    }
    case "note": {
      const s = sessions.find((x) => x.keys.includes(last!.key))!;
      return { ...only("up", "note"), act: { do: "note", key: last!.key, session: s.id } };
    }
    case "friends": {
      const on = (await app.friends()).friends.filter((f) => f.state !== "offline").map((f) => f.name);
      return on.length ? only("up", on.length > 4 ? "friendsMany" : "friends", { n: on.length, names: names(on.slice(0, 4)) }) : only("even", "friendsNone");
    }
    case "today": return period("day");
    case "yesterday": return period("yesterday");
    case "week": return period("week");
    case "month": return period("month");
    case "record": {
      const r = buildRecords(rows, st.sessionGapMin), v = (k: string) => r.find((x) => x.id === k)?.value ?? 0;
      return only("up", "record", { k: v("kills"), n: v("winStreak") });
    }
    case "cue": {
      const cue = app.repo.getMeta(cueKey(id));
      return cue ? only("even", "cue", { text: cue }) : only("even", "cueNone");
    }
    case "rank": {
      const start = json<{ rank: string; points: number; at: string } | null>(app.repo.getMeta(`anarchyStart:${id}`), null), p = rankProgress(rows, start, now, readGaps(app.repo.getMeta(`anarchyGaps:${id}`)));
      const seenRank = rows.findLast((r) => r.anarchyRank)?.anarchyRank;
      if (!p) return seenRank ? only("even", "rankOnly", { rank: seenRank }) : only("even", "few");
      return { parts: [part("even", "rank", { rank: p.rank, n: n0(p.points) }), ...(p.promoReady ? [part("up", "rankReady")] : p.hi > p.points ? [part("even", "rankLeft", { n: n0(p.hi - p.points) })] : [])] };
    }
    case "top": {
      const t = await app.top500(rule as RankedRule), { xp } = currentX(app.repo, id, rule, now);
      if (t.power500 == null) return only("even", "later");
      const gap = xp == null ? null : Math.ceil(t.power500 - xp), place = app.repo.getProfile(id)?.extras?.xRankNow?.[rule as RankedRule];
      return { parts: [...(place ? [part("up", "top.place", { n: n0(place), rule: ruleName(rule) })] : []), part("even", "top", { n: n0(t.power500), rule: ruleName(rule) }), ...(gap == null ? [] : [gap <= 0 ? part("up", "topIn") : part("even", "topGap", { n: gap })])] };
    }
    case "met": {
      const team = app.repo.teamRows({ accountId: id }), here = new Set(team.filter((r) => r.key === last!.key && !r.isSelf).map((r) => r.uid ?? `n:${r.name}#${r.nameId ?? ""}`)), known = recurring(team, 2).filter((x) => here.has(x.id)), x = list(known);
      return x ? only("even", "met", { name: x.name, n: x.against.n + x.with.n, w: x.against.wins, k: x.against.n }) : only("even", c.nth ? "noMore" : "metNone");
    }
    case "mate": {
      const x = list(teammates(app.repo.teamRows({ accountId: id }), 5).sort((a, b) => b.with.rate! - a.with.rate! || b.with.n - a.with.n));
      return x ? only("up", "mate", seen("mate", x.with, { name: x.name })) : only("even", "few");
    }
    case "time": return only("even", "time", { time: clock(now) });
    case "long": return cur ? only("even", "long", { left: lasts(at - Date.parse(cur.start)), n: cur.keys.length }) : only("even", "setNone");
    case "repeat": return { parts: [], act: { do: "repeat" } };
    case "louder": return { ...only("even", st.voice.volume >= 100 ? "loudest" : "louder"), act: { do: "volume", by: 20 } };
    case "softer": return { ...only("even", st.voice.volume <= 10 ? "softest" : "louder"), act: { do: "volume", by: -20 } };
    case "faster": return { ...only("even", "faster"), act: { do: "rate", by: 2 } };
    case "slower": return { ...only("even", "faster"), act: { do: "rate", by: -2 } };
    case "hush": return { parts: [], act: { do: "hush" } };
    case "talk": return { ...only("up", "talk"), act: { do: "talk" } };
    case "sleep": return { ...only("even", "sleep"), act: { do: "sleep" } };
    case "help": return only("up", "help");
    case "open": return { ...only("up", "open"), act: { do: "open", page: page(said.slots.page ?? "", last, cur ?? sessions[0]) } };
    case "hello": {
      const s = cur ? null : onNow("x");
      return { parts: [part("up", "hello"), ...(s ? [part("even", "now", { ...maps(s), mode: d.modes.x, left: lasts(Date.parse(s.end) - at) })] : [])] };
    }
    case "joy": return { parts: [part("up", "joy"), ...(cur ? streakLine(cur).filter((x) => x.mood === "up") : [])] };
    case "rage": return cur && cur.streak <= -2 ? { parts: [part("soft", "rage"), ...pauseLine(), part("even", "askPause", { n: PAUSE })], ask: "pause" } : only("soft", "rage");
    case "self": {
      const w = rate(rows.filter(decided).slice(-50)), good = cur ? luck() : null;
      return { parts: [part("soft", "self"), ...(good?.parts[0] && !good.ask ? good.parts : w.n >= 20 && w.rate! >= 0.45 ? [part("up", "selfFact", seen("self", w))] : [])] };
    }
    case "team":
    case "luck": return luck() ?? only("soft", "team");
    case "bye": {
      const s = sessions[0], today = s && at - Date.parse(s.end) < 2 * 3600_000 && s.wins + s.losses >= 2;
      return { parts: [...(today ? endLine(lang, s, c.pick) : [part("up", "bye")])], act: { do: "unpause" } };
    }
    case "yes":
    case "no": return { parts: [] };
    // "And in Zones?" with nothing before: that rule's X Power.
    case "and": return await answer({ ...said, ask: "xp" }, c);
    default: return l.say[said.ask] ? only(["tired", "lag", "insult", "stress"].includes(said.ask) ? "soft" : "up", said.ask) : only("even", "missed");
  }
}

const json = <T>(s: string | null, dflt: T): T => {
  try {
    return s ? JSON.parse(s) : dflt;
  } catch {
    return dflt;
  }
};
/** The page of the PC's window: "last" and "session" are the last match and the last session. */
const page = (p: string, last: MatchRow | null, s: Session | undefined) => (p === "last" ? (last ? `match/${last.key}` : "history") : p === "session" ? (s ? `session/${s.id}` : "sessions") : p);
/** "1 heure et 20 minutes": at least a minute. */
export function spell(lang: AppLang, ms: number): string {
  // Past an hour and a half, to the nearest five minutes.
  const min = Math.max(1, Math.round(ms / 60_000)), five = Math.round(min / 5) * 5, v = min >= 90 ? { hours: Math.floor(five / 60), minutes: five % 60 } : { minutes: min };
  // deno-lint-ignore no-explicit-any
  const s: string = new (Intl as any).DurationFormat(lang, { style: "long" }).format(v);
  return NO_SPACE.test(lang) ? s.replaceAll(" ", "") : s;
}
function bestWeapons(rows: MatchRow[], min: number) {
  const by = new Map<string, MatchRow[]>();
  for (const r of rows) if (decided(r)) (by.get(r.weaponId) ?? by.set(r.weaponId, []).get(r.weaponId)!).push(r);
  // Few matches weigh less: 6 wins out of 6 is not a 100 % weapon.
  return [...by.values()].filter((g) => g.length >= min).map((g) => ({ weaponId: g[0].weaponId, weaponName: g.at(-1)!.weaponName, w: rate(g) }))
    .sort((a, b) => (b.w.wins + 5) / (b.w.n + 10) - (a.w.wins + 5) / (a.w.n + 10));
}
