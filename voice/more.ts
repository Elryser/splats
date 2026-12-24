// The other questions SPLATS answers aloud (1.9.2): the maps at a given time, a match or a session of the past, the build
// worn, the team, the top 500, SPLATS itself, and what its words mean. Same figures as the pages; nothing is written here.
import type { App } from "splats/app.ts";
import type { MatchRow, Rule } from "splats/types.ts";
import type { RankedRule } from "splats/collect/records.ts";
import type { RotationMode, RotationSlot } from "splats/schedules/schedules.ts";
import type { Session } from "splats/analyze/sessions.ts";
import type { Part } from "splats/coach/voice.ts";
import type { TeamRow } from "splats/analyze/performance.ts";
import { buildsPayload } from "splats/analyze/builds_api.ts";
import { storedWeaponRecords } from "splats/analyze/weapon_records.ts";
import { badgesPayload } from "splats/analyze/hub_api.ts";
import { achPayload } from "splats/coach/achievements.ts";
import { weekPayload } from "splats/coach/challenges.ts";
import { readMissed } from "splats/collect/sync.ts";
import { buildRoster } from "splats/team/sets.ts";
import { teamPayload } from "splats/team/team_api.ts";
import { NEWS } from "splats/ui/js/news_list.js";
import { buildFatigue, PAUSE_MIN } from "splats/analyze/fatigue.ts";
import { byPatch } from "splats/analyze/patches.ts";
import { deathsKey, deathSummary, readDeaths, toReview } from "splats/analyze/deaths.ts";
import { lossProfile } from "splats/analyze/loss_profile.ts";
import { setStakes } from "splats/analyze/set_stakes.ts";
import { winFactors } from "splats/analyze/factors.ts";
import { spell } from "./answers.ts";
import type { Figures } from "./figures.ts";
import type { Filter } from "./meaning.ts";
import { firstOf, type Teller } from "./say.ts";
import type { Slots } from "./understand.ts";

export type Told = { parts: Part[]; ask?: "open"; page?: string };
export type More = {
  app: App;
  id: string;
  now: Date;
  t: Teller;
  g: Figures;
  f: Filter;
  /** "Another one": 0, then 1... */
  nth: number;
};
const RANKED: Rule[] = ["zones", "tower", "rainmaker", "clams"], HOUR = 3600_000, DAY = 24 * HOUR;
const PARTS: Record<string, [number, number]> = { morning: [6, 12], afternoon: [12, 18], evening: [18, 24], night: [24, 30], tomorrow: [8, 24] };
const TURNS: RotationMode[] = ["x", "anarchy_series", "anarchy_open", "turf", "challenge", "fest"];
const midnight = (d: Date, days = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
/** The same day for a session that goes on after midnight. */
const dayOf = (s: Session) => new Date(Date.parse(s.start) - 5 * HOUR).toDateString();

/** Null: not a question of this file. */
export async function more(ask: string, slots: Slots, c: More): Promise<Told | null> {
  const f = MORE[ask];
  return f ? await f(c, slots) : null;
}

type Answer = (c: More, slots: Slots) => Told | Promise<Told>;
const only = (c: More, mood: Part["mood"], key: string, vars?: Record<string, unknown>): Told => ({ parts: [c.t.part(mood, key, vars)] });
const modeOf = (c: More): RotationMode => {
  const m = c.f.mode === "anarchy" ? "anarchy_series" : c.f.mode;
  return TURNS.includes(m as RotationMode) ? m as RotationMode : "x";
};
const maps = (c: More, s: RotationSlot) => ({ rule: c.t.rule(s.rule), a: c.t.stage(s.stages[0]?.id), b: c.t.stage((s.stages[1] ?? s.stages[0])?.id), mode: c.t.d.modes[s.mode] });
const until = (c: More, iso: string) => spell(c.t.lang, Date.parse(iso) - c.now.getTime());
/** "Gagné sur Manta Maria en Zones, 9 éliminations et 4 morts." */
const matchLine = (c: More, r: MatchRow, key: string): Part[] => {
  const { t } = c, win = r.outcome === "win", vars = { map: t.stage(r.stageId), rule: t.rule(r.rule), weapon: t.weapon(r.weaponId, r.weaponName), k: r.kills ?? 0, a: r.assists ?? 0, d: r.deaths ?? 0, date: t.day(new Date(r.playedAt), c.now), time: t.clock(new Date(r.playedAt)) };
  return [t.part(win ? "up" : "even", `${key}.${win ? "win" : r.outcome === "loss" ? "loss" : "none"}`, vars), ...(r.kills == null ? [] : [t.part("even", "match.stats", vars)])];
};
const names = (c: More, l: string[]) => new Intl.ListFormat(c.t.lang, { type: "conjunction" }).format(l);
const sides = (c: More, key: string) => {
  const all = c.app.repo.teamRows({ accountId: c.id }).filter((r) => r.key === key);
  return { mates: all.filter((r) => r.team === "mine"), foes: all.filter((r) => r.team !== "mine") };
};
const best = (l: TeamRow[]) => l.reduce<TeamRow | null>((a, r) => (r.kills != null && (!a || r.kills > a.kills! || (r.kills === a.kills && (r.deaths ?? 99) < (a.deaths ?? 99))) ? r : a), null);
/** Sessions worth comparing: at least five decided matches. */
const bigSessions = (c: More) => {
  const keys = c.f.when || c.f.rule || c.f.weapon || c.f.mode ? new Set(c.g.select(c.f).map((r) => r.key)) : null;
  return c.g.sessions.filter((s) => s.wins + s.losses >= 5 && (!keys || s.keys.some((k) => keys.has(k))));
};
const sessionLine = (c: More, s: Session, key: string, mood: Part["mood"]): Told => {
  const xp = Math.round(Object.values(s.xp).reduce((a, x) => a + (x ?? 0), 0));
  return { parts: [c.t.part(mood, key, { date: c.t.day(new Date(s.start), c.now), w: s.wins, n: s.wins + s.losses, left: spell(c.t.lang, s.minutes * 60_000) }), ...(Math.abs(xp) >= 2 ? [c.t.part(xp > 0 ? "up" : "even", xp > 0 ? "session.xpUp" : "session.xpDown", { n: Math.abs(xp) })] : [])], page: `session/${s.id}` };
};
const byRate = (a: Session, b: Session) => b.wins / (b.wins + b.losses) - a.wins / (a.wins + a.losses) || (b.wins + b.losses) - (a.wins + a.losses);
/** The player's build: the one worn last, or most, with the weapon asked for. */
const builds = (c: More, slots: Slots) => {
  const loc = c.t.loc, weaponId = slots.weapon ?? c.f.weapon ?? c.g.rows.at(-1)?.weaponId ?? null;
  return buildsPayload(c.app.repo, { accountId: c.id }, loc, { weaponId }) as unknown as { weapon: { name: string } | null; builds: Build[]; currentId: string | null; usualId: string | null };
};
type Build = { id: string; abilities: { key: string | null; name: string; ap: number }[]; n: number; wr: { rate: number | null; n: number } };
const buildLine = (c: More, b: Build, weapon: string, key: string): Part[] => {
  const top = b.abilities.filter((a) => a.ap > 0).slice(0, 4).map((a) => c.t.bit("build.item", { x: a.ap, name: a.name }));
  return [c.t.part("even", key, { weapon, list: names(c, top), n: b.n }), ...(b.wr.n >= 10 ? [c.t.part(b.wr.rate! >= 0.55 ? "up" : "even", "build.wr", { p: c.t.pct(b.wr.rate!), n: b.wr.n })] : [])];
};
const team = (c: More) => buildRoster(c.app.repo.teamRows({ accountId: c.id }).filter((r) => r.mode === "private")).filter((p) => p.matches >= 5);
const ruleNow = (c: More): RankedRule => (c.f.rule && RANKED.includes(c.f.rule) ? c.f.rule : c.app.schedules.all(c.now).find((s) => s.mode === "x" && Date.parse(s.start) <= c.now.getTime())?.rule ?? "zones") as RankedRule;

const avg = (l: (number | null)[]) => {
  const v = l.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0;
};

const MORE: Record<string, Answer> = {
  // ------------------------------------------------------------- the rotations
  at: (c, slots) => {
    const { t, now } = c, mode = modeOf(c), at = now.getTime();
    let from: number, to: number, when: string;
    if (slots.in != null) from = at + slots.in * HOUR, to = from + 1, when = t.bit("at.in", { n: slots.in });
    else if (slots.n != null) {
      from = midnight(now, slots.part === "tomorrow" ? 1 : 0) + (slots.n % 24) * HOUR;
      // "At nine", where the clock has twelve hours: the next nine o'clock.
      if (/^en/.test(t.lang) && slots.n < 13 && from < at - HOUR) from += 12 * HOUR;
      if (from < at - HOUR) from += DAY;
      to = from + 1, when = t.bit("at.hour", { time: t.clock(new Date(from)) });
    } else {
      const part = slots.part ?? "evening", [a, b] = PARTS[part === "tomorrow" ? "tomorrow" : part] ?? PARTS.evening, day = slots.day === "tomorrow" || part === "tomorrow" ? 1 : 0;
      from = midnight(now, day) + a * HOUR, to = midnight(now, day) + b * HOUR;
      if (to <= at) from += DAY, to += DAY;
      from = Math.max(from, at), when = t.bit(day && part !== "tomorrow" ? `at.tomorrow.${part}` : `at.${part}`);
    }
    const l = c.app.schedules.all(now).filter((s) => s.mode === mode && Date.parse(s.end) > from && Date.parse(s.start) < to && (!c.f.rule || s.rule === c.f.rule)).slice(0, 5);
    if (!l.length) return only(c, "even", "at.none", { when, mode: t.d.modes[mode] });
    if (l.length === 1) return only(c, "even", "at.one", { when, ...maps(c, l[0]) });
    return only(c, "even", "at.list", { when, mode: t.d.modes[mode], list: names(c, l.map((s) => t.bit(Date.parse(s.start) <= at ? "at.itemNow" : "at.item", { rule: t.rule(s.rule), time: t.clock(new Date(s.start)) }))) });
  },
  whenmap: (c, slots) => {
    const { t, now } = c, map = slots.map ?? c.f.map!, mode = c.f.mode ? [modeOf(c)] : ["x", "anarchy_series", "anarchy_open"];
    const l = c.app.schedules.all(now).filter((s) => mode.includes(s.mode) && Date.parse(s.end) > now.getTime() && (!c.f.rule || s.rule === c.f.rule) && s.stages.some((x) => x.id === map)).sort((a, b) => a.start.localeCompare(b.start));
    const s = l[c.nth], vars = { map: t.stage(map) };
    if (!s) return only(c, "even", c.nth ? "noMore" : "whenmap.none", vars);
    return Date.parse(s.start) <= now.getTime() ? only(c, "up", "whenmap.now", { ...vars, ...maps(c, s), left: until(c, s.end) }) : only(c, "even", "whenmap.next", { ...vars, ...maps(c, s), time: t.clock(new Date(s.start)), left: until(c, s.start) });
  },
  fest: (c) => {
    const f = c.app.schedules.fest(c.now);
    return !f ? only(c, "even", "fest.none") : f.status === "active" ? only(c, "up", "fest.now", { title: f.title, left: until(c, f.end) }) : only(c, "up", "fest.next", { title: f.title, left: until(c, f.start), teams: names(c, f.teams.map((x) => x.name)) });
  },
  challenge: (c) => {
    const s = c.app.schedules.all(c.now).filter((x) => x.mode === "challenge" && Date.parse(x.end) > c.now.getTime())[c.nth];
    if (!s) return only(c, "even", c.nth ? "noMore" : "challenge.none");
    const on = Date.parse(s.start) <= c.now.getTime(), vars = { ...maps(c, s), name: s.event?.name ?? "", left: until(c, on ? s.end : s.start), date: c.t.day(new Date(s.start), c.now), time: c.t.clock(new Date(s.start)) };
    return only(c, "up", on ? "challenge.now" : "challenge.next", vars);
  },

  // ------------------------------------------------------------- matches and sessions
  prev: (c) => {
    const r = c.g.select(c.f).at(-2 - c.nth);
    return r ? { parts: matchLine(c, r, "match.prev"), page: `match/${r.key}` } : only(c, "even", "noMore");
  },
  lastplayed: (c) => {
    const l = c.g.select(c.f), r = l.at(-1);
    if (!r) return only(c, "even", "fig.none", { where: c.t.where(c.f) });
    const ago = c.now.getTime() - Date.parse(r.playedAt);
    return { parts: [c.t.part("even", ago < DAY ? "lastplayed.today" : "lastplayed", { where: c.t.where(c.f), date: c.t.day(new Date(r.playedAt), c.now), time: c.t.clock(new Date(r.playedAt)), left: ago < DAY ? spell(c.t.lang, ago) : new Intl.NumberFormat(c.t.lang, { style: "unit", unit: "day", unitDisplay: "long" }).format(Math.round((midnight(c.now) - midnight(new Date(r.playedAt))) / DAY)) }), ...matchLine(c, r, "match.it").slice(0, 1)], page: `match/${r.key}` };
  },
  lastscore: (c) => {
    const r = c.g.select(c.f).at(-1);
    if (!r) return only(c, "even", "nothing");
    if (r.knockout) return only(c, r.knockout === "win" ? "up" : "soft", r.knockout === "win" ? "score.ko" : "score.koloss", { left: spell(c.t.lang, r.durationSec * 1000) });
    return r.myScore == null ? only(c, "even", "score.none") : only(c, r.outcome === "win" ? "up" : "even", r.outcome === "win" ? "score.win" : "score.loss", { a: c.t.n1(r.myScore), b: c.t.n1(r.theirScore ?? 0) });
  },
  lastfoes: (c) => {
    const r = c.g.rows.at(-1), { foes } = sides(c, r?.key ?? ""), b = best(foes);
    if (!foes.length) return only(c, "even", "nothing");
    return { parts: [c.t.part("even", "foes", { list: names(c, foes.map((x) => c.t.weapon(x.weaponId, x.weaponName))) }), ...(b ? [c.t.part("even", "foes.best", { name: c.t.weapon(b.weaponId, b.weaponName), k: b.kills, d: b.deaths ?? 0 })] : [])], page: `match/${r!.key}` };
  },
  lastmates: (c) => {
    const r = c.g.rows.at(-1), { mates } = sides(c, r?.key ?? ""), l = mates.filter((x) => !x.isSelf), b = best(mates);
    if (!l.length) return only(c, "even", "nothing");
    return { parts: [c.t.part("even", "mates", { list: names(c, l.map((x) => c.t.weapon(x.weaponId, x.weaponName))) }), ...(b ? [c.t.part(b.isSelf ? "up" : "even", b.isSelf ? "top.me" : "top.mate", { name: b.name, k: b.kills, d: b.deaths ?? 0 })] : [])], page: `match/${r!.key}` };
  },
  lasttop: (c) => {
    const r = c.g.rows.at(-1), { mates, foes } = sides(c, r?.key ?? ""), b = best([...mates, ...foes]);
    if (!b) return only(c, "even", "nothing");
    const side = b.isSelf ? "me" : b.team === "mine" ? "mate" : "foe", me = mates.find((x) => x.isSelf);
    return { parts: [c.t.part(b.isSelf ? "up" : "even", `top.${side}`, { name: b.name, k: b.kills, d: b.deaths ?? 0, weapon: c.t.weapon(b.weaponId, b.weaponName) }), ...(me && !b.isSelf && me.kills != null ? [c.t.part("even", "top.you", { k: me.kills, d: me.deaths ?? 0 })] : [])], page: `match/${r!.key}` };
  },
  sessions: (c0) => {
    // "My session" lasts as long as they all do.
    const c = { ...c0, f: { ...c0.f, when: c0.f.when === "session" || c0.f.when === "lastsession" ? undefined : c0.f.when } }, keys = new Set(c.g.select(c.f).map((r) => r.key)), l = c.g.sessions.filter((s) => s.keys.some((k) => keys.has(k)));
    if (!l.length) return only(c, "even", "fig.none", { where: c.t.where(c.f) });
    return only(c, "even", "sessions", { n: l.length, m: keys.size, k: Math.round(l.reduce((a, s) => a + s.keys.length, 0) / l.length), where: c.t.where(c.f), left: spell(c.t.lang, l.reduce((a, s) => a + s.minutes, 0) * 60_000 / l.length) });
  },
  bestsession: (c) => {
    const s = bigSessions(c).sort(byRate)[c.nth];
    return s ? sessionLine(c, s, "session.best", "up") : only(c, "even", c.nth ? "noMore" : "few");
  },
  worstsession: (c) => {
    const s = bigSessions(c).sort((a, b) => byRate(b, a))[c.nth];
    return s ? sessionLine(c, s, "session.worst", "even") : only(c, "even", c.nth ? "noMore" : "few");
  },
  longsession: (c) => {
    const s = [...c.g.sessions].sort((a, b) => b.keys.length - a.keys.length)[c.nth];
    return s ? sessionLine(c, s, "session.long", "even") : only(c, "even", "few");
  },
  dayrow: (c) => {
    const days = [...new Set(c.g.sessions.map(dayOf))].map((d) => midnight(new Date(d))).sort((a, b) => b - a);
    let run = 0, top = 0, now = 0;
    days.forEach((d, i) => {
      run = i && Math.round((days[i - 1] - d) / DAY) === 1 ? run + 1 : 1;
      if (run === i + 1) now = run;
      top = Math.max(top, run);
    });
    // Not played today yet: the row still stands.
    if (!days.length || midnight(c.now) - days[0] > DAY * 1.5) now = 0;
    return { parts: [c.t.part(now > 2 ? "up" : "even", now ? "dayrow" : "dayrow.none", { n: now }), ...(top > now ? [c.t.part("even", "dayrow.top", { n: top })] : now > 2 ? [c.t.part("up", "dayrow.record")] : [])] };
  },

  // ------------------------------------------------------------- builds
  build: (c, slots) => {
    const b = builds(c, slots), mine = b.builds.find((x) => x.id === b.currentId) ?? b.builds[0];
    if (!mine) return only(c, "even", "build.none");
    return { parts: buildLine(c, mine, b.weapon!.name, mine.id === b.usualId ? "build.usual" : "build.now"), page: "analysis/builds" };
  },
  bestbuild: (c, slots) => {
    const b = builds(c, slots), l = b.builds.filter((x) => x.wr.n >= 10).sort((x, y) => y.wr.rate! - x.wr.rate!), top = l[c.nth];
    if (!top) return only(c, "even", b.builds.length ? "build.few" : "build.none");
    return { parts: buildLine(c, top, b.weapon!.name, "build.best"), page: "analysis/builds" };
  },
  ability: (c, slots) => {
    const b = builds(c, slots), mine = b.builds.find((x) => x.id === b.currentId) ?? b.builds[0], a = mine?.abilities.find((x) => x.key === slots.ability), name = c.t.loc.name("power", slots.ability ?? null, "");
    if (!mine) return only(c, "even", "build.none");
    return { parts: [a?.ap ? c.t.part("even", "ability", { name, x: a.ap, weapon: b.weapon!.name }) : c.t.part("even", a ? "ability.has" : "ability.none", { name, weapon: b.weapon!.name })], page: "analysis/builds" };
  },

  // ------------------------------------------------------------- what the matches say
  factors: (c) => {
    const f = winFactors(c.app.repo.teamRows({ accountId: c.id }).filter((r) => RANKED.includes(r.rule) && (!c.f.rule || r.rule === c.f.rule)).slice(-2400)), sure = f.factors.filter((x) => x.lo > 0 || x.hi < 0).slice(0, 2);
    if (!f.enough) return only(c, "even", "factors.few", { n: 60 });
    if (!sure.length) return { ...only(c, "even", "factors.none"), page: "analysis/perf" };
    // For a match of four minutes, as the factors are measured: a long match has more of everything, won or lost.
    const rows = c.g.select(c.f).filter((r) => RANKED.includes(r.rule) && r.durationSec), of = (k: "kills", o: string) => avg(rows.filter((r) => r.outcome === o).map((r) => (r[k] == null ? null : r[k]! / r.durationSec * 240)));
    const said = sure.map((x) => ({ x, win: of(x.stat as "kills", "win"), loss: of(x.stat as "kills", "loss") })).filter((y) => (y.win - y.loss) * (y.x.lo > 0 ? 1 : -1) > 0);
    if (!said.length) return { ...only(c, "even", "factors.none"), page: "analysis/perf" };
    return { parts: said.map(({ x, win, loss }, i) => c.t.part("even", `factors.${x.stat}${i ? ".too" : ""}`, { x: c.t.n1(win), y: c.t.n1(loss) })).concat(c.t.part("even", "factors.note")), page: "analysis/perf" };
  },
  lossways: (c) => {
    const l = lossProfile(c.g.select(c.f)), t = l.total;
    if (t.n < 5) return only(c, "even", "few");
    const k = (["koFast", "koLate", "timeClose", "timeWide"] as const).map((id) => ({ id, n: t[id] })).sort((a, b) => b.n - a.n);
    return { parts: [c.t.part("even", `loss.${k[0].id}`, { p: Math.round(k[0].n / t.n * 100), k: k[0].n, n: t.n }), c.t.part("even", `loss.${k[1].id}.too`, { k: k[1].n, p: Math.round(k[1].n / t.n * 100) })], page: "analysis/perf" };
  },
  kotime: (c) => {
    const at = c.g.select(c.f).filter((r) => r.knockout === "loss").map((r) => Math.floor(r.durationSec / 60));
    if (at.length < 5) return only(c, "up", "kotime.few", { n: at.length });
    const by = [...Map.groupBy(at, (m) => m)].map(([m, l]) => ({ m, n: l.length })).sort((a, b) => b.n - a.n)[0];
    return { parts: [c.t.part("even", "kotime", { a: by.m, b: by.m + 1, k: by.n, n: at.length })], page: "analysis/perf" };
  },
  patch: (c) => {
    const l = byPatch(c.g.select(c.f), c.app.settings().patches).filter((x) => x.wr.n >= 10), a = l.at(-1), b = l.at(-2);
    if (!a || !b) return only(c, "even", "patch.few");
    const gap = a.wr.rate! - b.wr.rate!;
    return { parts: [c.t.part(gap >= 0.05 ? "up" : "even", gap >= 0.05 ? "patch.up" : gap <= -0.05 ? "patch.down" : "patch.even", { v: a.version ?? "", p: c.t.pct(a.wr.rate!), q: c.t.pct(b.wr.rate!), n: a.wr.n })], page: "analysis/perf" };
  },
  pausehelp: (c) => {
    const [direct, pause] = buildFatigue(c.g.rows, c.app.settings().sessionGapMin).afterLossPause.map((x) => x.wr), v = { pause: c.t.pct(pause?.rate ?? 0), direct: c.t.pct(direct?.rate ?? 0), n: pause?.n ?? 0, min: PAUSE_MIN };
    if (!pause || pause.n < 10) return only(c, "even", pause?.n ? "pausehelp.few" : "pausehelp.zero", { ...v, k: 10 });
    if (!direct || direct.n < 10) return only(c, "even", "few");
    const gap = pause.rate! - direct.rate!;
    return { ...only(c, gap > 0.03 ? "up" : "even", gap > 0.03 ? "pausehelp.yes" : gap < -0.03 ? "pausehelp.no" : "pausehelp.even", v), page: "sessions" };
  },
  setvalue: (c) => {
    const s = setStakes(c.g.rows, c.now), won = s.scores.filter((x) => x.won && x.xp != null), lost = s.scores.filter((x) => !x.won && x.xp != null), mean = (l: typeof won) => Math.round(Math.abs(l.reduce((a, x) => a + x.xp! * x.n, 0) / Math.max(1, l.reduce((a, x) => a + x.n, 0))));
    if (!won.length || !lost.length) return only(c, "even", "setvalue.none");
    return { parts: [c.t.part("even", "setvalue", { a: mean(won), b: mean(lost) }), ...(s.breakEven ? [c.t.part("even", "setvalue.even", { p: c.t.pct(s.breakEven) })] : [])], page: "xp" };
  },
  meta: async (c) => {
    const rule = ruleNow(c), m = await c.app.top500Meta(rule), all = m.current.weapons, one = c.f.weapon && !c.f.weapon.startsWith("class:") ? c.f.weapon : null, sum = all.reduce((a, w) => a + w.n, 0) || 1, top = [...all].sort((a, b) => b.n - a.n), name = (w: { weaponId: string; weaponName: string }) => c.t.weapon(w.weaponId, w.weaponName), a = top[c.nth * 3];
    if (!a) return only(c, "even", c.nth ? "noMore" : "later");
    if (one) return { ...only(c, "even", "meta.weapon", { n: all.find((w) => w.weaponId === one)?.n ?? 0, name: c.t.weapon(one), rule: c.t.rule(rule) }), page: "xp" };
    const before = new Map((m.previous ?? m.reference).weapons.map((w) => [w.weaponId, w.n])), up = [...all].map((w) => ({ w, d: w.n - (before.get(w.weaponId) ?? 0) })).sort((x, y) => y.d - x.d)[0];
    return { parts: [c.t.part("even", "meta", { rule: c.t.rule(rule), name: name(a), p: Math.round(a.n / sum * 100), list: names(c, top.slice(c.nth * 3 + 1, c.nth * 3 + 3).map(name)) }), ...(!c.nth && up && up.d >= 4 ? [c.t.part("even", "meta.up", { name: name(up.w), n: up.d })] : [])], page: "xp" };
  },
  deathcause: (c) => {
    const seen = readDeaths(c.app.repo.getMeta(deathsKey(c.id))), sum = deathSummary(c.g.rows, seen);
    return sum.top ? { ...only(c, "even", `coach.cause.${sum.top.id}`, { k: sum.top.n, n: sum.deaths }), page: "analysis/review" } : { ...only(c, "even", "deathcause.none", { n: sum.need }), page: "analysis/review", ask: "open" };
  },
  toreview: (c) => {
    const n = toReview(c.g.rows, readDeaths(c.app.repo.getMeta(deathsKey(c.id)))).length;
    return n ? { ...only(c, "even", "toreview", { n }), page: "analysis/review", ask: "open" } : only(c, "up", "toreview.none");
  },
  lastxp: (c) => {
    const f = { ...c.f, when: c.f.when ?? "lastseason" as const, mode: "x" as const }, l = c.g.select(f).filter((r) => r.xpAfter != null), by = [...Map.groupBy(l, (r) => r.rule)].map(([rule, x]) => ({ rule, end: x.at(-1)!.xpAfter!, top: Math.max(...x.map((r) => r.xpAfter!)) })).sort((a, b) => b.top - a.top)[c.nth];
    return by ? { parts: [c.t.part("even", "lastxp", { where: c.t.where({ ...f, mode: undefined, rule: by.rule }), n: c.t.n0(by.end), top: c.t.n0(by.top) })], page: "xp" } : only(c, "even", "fig.none", { where: c.t.where(f) });
  },

  // ------------------------------------------------------------- the team
  teamkills: (c) => teamTop(c, "kills", 1, "team.kills"),
  teamdeaths: (c) => teamTop(c, "deaths", 1, "team.deaths"),
  teamsafe: (c) => teamTop(c, "deaths", -1, "team.safe"),
  teamspecials: (c) => teamTop(c, "specials", 1, "team.specials"),
  teampaint: (c) => teamTop(c, "paint", 1, "team.paint"),

  teamsets: (c) => {
    const p = teamPayload(c.app.repo, c.id, c.t.loc) as unknown as { sets: { result: string | null; wins: number; losses: number; start: string }[] }, l = p.sets.filter((s) => s.wins + s.losses > 1), last = l[0];
    if (!last) return only(c, "even", "opps.none");
    return { parts: [c.t.part("even", "teamsets", { n: l.length, w: l.filter((s) => s.wins > s.losses).length }), c.t.part(last.wins > last.losses ? "up" : "even", last.wins > last.losses ? "teamsets.won" : "teamsets.lost", { date: c.t.day(new Date(last.start), c.now), a: last.wins, b: last.losses })], page: "team" };
  },
  lastmedals: (c) => {
    const r = c.g.select(c.f).at(-1), l = r ? c.t.loc.awardList(r.awards, r.rule) : [], gold = l.filter((x) => x.gold).length;
    return l.length ? only(c, gold ? "up" : "even", "medals", { list: names(c, l.map((x) => x.name)), n: gold }) : only(c, "even", "medals.none");
  },
  mastered: (c) => {
    const l = storedWeaponRecords(c.app.repo, c.id).records, n = (k: number) => l.filter((r) => r.level >= k).length;
    return l.length ? { ...only(c, "up", "mastered", { n: n(5), m: n(10), k: l.length }), page: "achievements/mastery" } : only(c, "even", "few");
  },
  teamopps: (c) => {
    const p = teamPayload(c.app.repo, c.id, c.t.loc) as unknown as { opponents: { name: string | null; players: { name: string }[]; setWins: number; setLosses: number }[] }, o = p.opponents[c.nth];
    if (!o) return only(c, "even", c.nth ? "noMore" : "opps.none");
    return { parts: [c.t.part("even", "opps", { n: p.opponents.length, name: o.name ?? o.players[0]?.name ?? "?", w: o.setWins, k: o.setWins + o.setLosses })], page: "team" };
  },

  // ------------------------------------------------------------- Match X and the game
  serieswon: (c) => seriesLine(c, false),
  promos: (c) => seriesLine(c, true),
  division: (c) => only(c, "even", "division", { name: ((c.t.d as unknown as { profile: { division: Record<string, string> } }).profile.division[c.app.settings().xRegion] ?? "Tentatek").replace(/\s*[（(].*?[)）]/g, "") }),
  first: async (c) => {
    const rule = ruleNow(c), r = await c.app.xRanking(rule, 1), e = r.entries[c.nth];
    if (!e) return only(c, "even", "later");
    return { parts: [c.t.part("up", c.nth ? "first.next" : "first", { rule: c.t.rule(rule), name: e.name, n: c.t.n0(e.power ?? 0), weapon: c.t.weapon(e.weaponId ?? "", e.weaponName ?? ""), k: e.rank })], page: "xp" };
  },
  firstweapon: async (c, slots) => {
    const rule = ruleNow(c), weapon = slots.weapon ?? c.f.weapon!, r = await c.app.weaponTops(rule, c.app.settings().xRegion), e = r.entries.find((x) => x.weaponId === weapon), name = c.t.weapon(weapon);
    return e ? only(c, "up", "firstweapon", { weapon: name, rule: c.t.rule(rule), name: e.name, n: c.t.n0(e.power ?? 0), k: e.rank }) : only(c, "even", "firstweapon.none", { weapon: name, rule: c.t.rule(rule) });
  },
  stars: (c, slots) => {
    const weapon = slots.weapon ?? c.f.weapon ?? c.g.rows.at(-1)?.weaponId ?? "", r = storedWeaponRecords(c.app.repo, c.id).records.find((x) => x.id === weapon), name = c.t.weapon(weapon, r?.name);
    if (!r) return only(c, "even", "stars.none", { weapon: name });
    return { parts: [c.t.part("up", "stars", { weapon: name, n: r.level, w: c.t.n0(r.win), wn: r.win }), ...(r.expToLevelUp ? [c.t.part("even", "stars.left", { n: c.t.n0(r.expToLevelUp) })] : [])], page: "achievements/mastery" };
  },

  /** The game's badges: how many, how many are left; and the one that is closest. */
  badges: (c) => {
    const b = badgesPayload(c.app.repo, c.id, c.t.loc, c.app.settings().xRegion), left = b.all - b.families.reduce((a, f) => a + f.have, 0), guns = b.families.find((f) => f.id === "weapons");
    if (!b.have) return only(c, "even", "badges.none");
    return { parts: [c.t.part("up", "badges", { n: b.have }), ...(b.all ? [c.t.part("even", "badges.left", { n: c.t.n0(left), w: guns ? c.t.n0(guns.all - guns.have) : 0 })] : [])], page: "achievements/badges" };
  },
  nextbadge: (c) => {
    const l = badgesPayload(c.app.repo, c.id, c.t.loc, c.app.settings().xRegion).near, b = l[c.nth % Math.max(1, l.length)];
    if (!b) return only(c, "even", "badges.none");
    const v = b as Record<string, unknown> & typeof b, n = (x: unknown) => c.t.n0(Number(x));
    return { parts: [c.t.part("even", `badge.${b.kind}`, { name: v.name, star: v.star, left: n(v.left), n: n(v.n), have: n(v.have), rank: n(v.rank), rule: v.rule ? c.t.rule(v.rule as Rule) : "" })], page: "achievements/badges" };
  },

  // ------------------------------------------------------------- the player
  me: (c) => {
    const a = c.app.repo.getAccount(c.id), title = c.t.loc.title(a?.byname);
    return a ? { ...only(c, "up", a.level == null ? "me.name" : title ? "me" : "me.short", { name: a.name, title, level: a.level }), page: "profile" } : only(c, "even", "nothing");
  },
  /** How often they play: the matches of a day with matches, and the days of the last thirty. */
  perday: (c) => {
    const l = c.g.select(c.f), day = (r: MatchRow) => new Date(Date.parse(r.playedAt) - 5 * HOUR).toDateString(), all = new Set(l.map(day)), since = midnight(new Date(c.now.getTime() - 5 * HOUR), -29) + 5 * HOUR;
    if (!l.length) return only(c, "even", "fig.none", { where: c.t.where(c.f) });
    return { parts: [c.t.part("even", "perday", { n: Math.round(l.length / all.size), where: c.t.where(c.f) }), c.t.part("even", "perday.month", { d: new Set(l.filter((r) => Date.parse(r.playedAt) >= since).map(day)).size })], page: "sessions" };
  },

  /** When the X Power of a mode was at its highest, in the matches SPLATS has. */
  peakwhen: (c) => {
    const x = c.g.rows.filter((r) => r.mode === "x" && RANKED.includes(r.rule)), rule = c.f.rule && RANKED.includes(c.f.rule) ? c.f.rule : x.at(-1)?.rule, top = x.filter((r) => r.rule === rule && r.xpAfter != null).reduce<MatchRow | null>((a, r) => (!a || r.xpAfter! > a.xpAfter! ? r : a), null);
    return top ? { ...only(c, "up", "peak.when", { n: c.t.n0(top.xpAfter!), rule: c.t.rule(top.rule), date: c.t.day(new Date(top.playedAt), c.now) }), page: "xp" } : only(c, "even", "xpNone", { rule: rule ? c.t.rule(rule) : "" });
  },
  achtier: (c, slots) => {
    const st = c.app.settings(), x = achPayload(c.app.repo, c.id, c.t.loc, st.sessionGapMin, c.t.lang, c.now).tiers.find((y) => y.tier === slots.tier), name = (c.t.d as unknown as { ach: { tier: Record<string, string> } }).ach.tier[slots.tier ?? ""] ?? "";
    return x ? { ...only(c, x.done ? "up" : "even", "achtier", { name: c.t.lang.startsWith("fr") ? name.toLowerCase() : name, a: x.done, b: x.all }), page: "achievements/all" } : only(c, "even", "missed");
  },
  /** The week's challenges end on Sunday. */
  defisleft: (c) => ({ ...only(c, "even", "defisleft", { n: weekPayload(c.app.repo, c.id, c.t.loc, c.app.settings().sessionGapMin, c.t.lang, c.now).left }), page: "achievements" }),
  date: (c) => only(c, "even", "date", { date: firstOf(c.t.lang, c.now.toLocaleDateString(c.t.lang, { weekday: "long", day: "numeric", month: "long" })) }),

  // ------------------------------------------------------------- SPLATS itself
  privacy: (c) => {
    const ai = json<{ when?: string } | null>(c.app.repo.getMeta("ai"), null);
    return { parts: [c.t.part("up", "privacy"), ...(ai?.when && ai.when !== "off" ? [c.t.part("even", "privacy.ai")] : [])] };
  },
  version: (c) => {
    const u = c.app.updater.status();
    return { parts: [c.t.part("even", "version", { v: c.app.version }), ...(u.latest && u.installable ? [c.t.part("up", "version.new", { v: u.latest.version })] : u.state === "uptodate" ? [c.t.part("up", "version.last")] : [])], page: "settings/updates" };
  },
  synced: (c) => {
    const at = c.app.sync?.status().lastSyncAt;
    return at ? { parts: [c.t.part("even", "synced", { left: spell(c.t.lang, c.now.getTime() - Date.parse(at)), n: c.t.n0(c.g.rows.length) })] } : only(c, "even", "synced.none");
  },
  backup: async (c) => {
    let at = c.app.backupCopy().at ? Date.parse(c.app.backupCopy().at!) : 0;
    try {
      for await (const e of Deno.readDir(`${c.app.paths.data}/backups`)) if (e.isFile) at = Math.max(at, (await Deno.stat(`${c.app.paths.data}/backups/${e.name}`)).mtime?.getTime() ?? 0);
    } catch {
      // No backup yet.
    }
    return { ...only(c, "even", at ? "backup" : "backup.none", { date: at ? c.t.day(new Date(at), c.now) : "" }), page: "settings/backup" };
  },
  news: (c) => {
    const l = (NEWS as { v: string; id: string }[]).filter((x) => x.v === (NEWS as { v: string }[])[0].v), d = c.t.d as unknown as { news?: Record<string, { t: string }> }, all = l.map((x) => d.news?.[x.id]?.t).filter((x): x is string => !!x);
    return all.length ? only(c, "up", "news", { v: l[0].v, list: names(c, all) }) : only(c, "even", "version", { v: c.app.version });
  },
  missed: (c) => {
    const since = new Date(c.now.getTime() - 90 * DAY).toISOString(), l = readMissed(c.app.repo.getMeta(`missed:${c.id}`)).filter((x) => x.to >= since), last = l.at(-1);
    return last ? only(c, "soft", "missedMatches", { n: l.length, date: c.t.day(new Date(last.from), c.now) }) : only(c, "up", "missedMatches.none");
  },
  define: (c, slots) => (slots.term && c.t.has(`def.${slots.term}`) ? only(c, "even", `def.${slots.term}`) : only(c, "even", "missed")),
};

/** Series of the period that are over: how many were won. */
function seriesLine(c: More, promo: boolean): Told {
  const ends = c.g.select({ ...c.f, mode: "anarchy_series" }).flatMap((r) => (r.seriesEnd && r.seriesEnd.state !== "INPROGRESS" && (!promo || r.seriesEnd.promo) ? [r.seriesEnd] : [])), w = ends.filter((x) => x.state === "SUCCEEDED").length, key = promo ? "promos" : "serieswon", where = c.t.where({ ...c.f, mode: undefined });
  return { ...only(c, w ? "up" : "even", ends.length ? key : `${key}.none`, { w, n: ends.length, where }), page: "series" };
}

function teamTop(c: More, stat: "kills" | "deaths" | "specials" | "paint", dir: 1 | -1, key: string): Told {
  const l = team(c).filter((p) => p.perMin[stat] != null).sort((a, b) => dir * (b.perMin[stat]! - a.perMin[stat]!)), p = l[c.nth], me = l.find((x) => x.isSelf);
  if (l.length < 2 || !p) return only(c, "even", c.nth ? "noMore" : "team.none");
  const x = (v: number) => c.t.loc && v.toLocaleString(c.t.lang, { maximumFractionDigits: stat === "paint" ? 0 : 1 });
  // A match lasts about four minutes: said per match, as everywhere else.
  const per = (q: typeof p) => q.perMin[stat]! * 4;
  return { parts: [c.t.part(p.isSelf ? "up" : "even", p.isSelf ? `${key}.me` : key, { name: p.name, x: x(per(p)) }), ...(me && !p.isSelf ? [c.t.part("even", "team.you", { x: x(per(me)) })] : [])], page: "team" };
}
const json = <T>(s: string | null, dflt: T): T => {
  try {
    return s ? JSON.parse(s) : dflt;
  } catch {
    return dflt;
  }
};
export const MORE_ASKS = Object.keys(MORE);
