// What the studio's page and OBS's screen receive (1.6), names in the language asked: the app's for the page, the
// one chosen for the air on the screen (a player can stream in English with SPLATS in French).
import { achCard } from "../coach/achievements.ts";
import type { App } from "../app.ts";
import { winRate } from "../analyze/stats.ts";
import { type AppLang, isAppLang } from "../lang.ts";
import { dict, fill } from "../i18n_server.ts";
import { Localizer } from "../lexicon/localize.ts";
import { stageList } from "../lexicon/stages.ts";
import { lanAddresses, PHONE_PORT, readPhone } from "../server/phone.ts";
import { opponentsNamed, teamMatchKeys } from "../team/team_api.ts";
import { prepFor } from "../team/prep_api.ts";
import { sessionsOf } from "../coach/coach_api.ts";
import { goalsPayload } from "../analyze/analysis_api.ts";
import type { NormalizedPlayer, Rule } from "../types.ts";
import { rosterOf } from "./rosters.ts";
import { drawnAt } from "./skins.ts";
import { called, type PlayedGame, type PlayedPlayer, type Point, type PointsIn, talkingPoints, told } from "./points.ts";
import { chapters, currentGame, needed, score, type Show, type Side, winnerOf } from "./show.ts";

const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];
const other = (s: Side): Side => (s === "a" ? "b" : "a");
const idOf = (p: NormalizedPlayer) => p.uid ?? `n:${p.name}#${p.nameId ?? ""}`;

export const airLang = (app: App, s: Show): AppLang => (isAppLang(s.look.lang) ? s.look.lang : app.settings().lang);

/** The names shown when a team has none yet: "Équipe bleue" would lie as soon as the colour changes. */
const nameOf = (s: Show, side: Side, lang: AppLang) => s[side].name || dict(lang).studio[side === "a" ? "teamA" : "teamB"];

function played(app: App, acc: string, s: Show): PlayedGame[] {
  return s.games.flatMap((g, i) => {
    if (!g.winner) return [];
    // 1.8: read by a player of the room, for the caster who only watches. Somebody with no name is told by the side and the weapon, and by the place when two have the same (1.9.7).
    if (g.players) return [{ n: i + 1, winner: g.winner, a: g.a, b: g.b, ko: g.ko, sec: g.sec, read: true, players: g.players.map(({ nameId, ...p }, j, all) => ({ ...p, id: p.name ? `n:${p.name}#${nameId ?? ""}` : `w:${p.side}:${p.weaponId}:${all.slice(0, j).filter((x) => !x.name && x.side === p.side && x.weaponId === p.weaponId).length}` })) }];
    const m = g.key ? app.repo.getMatch(acc, g.key) : null, own = s.own ?? "a";
    const players: PlayedPlayer[] = (m?.players ?? []).map((p) => ({
      id: idOf(p), name: p.name, side: p.team === "mine" ? own : other(own), weaponId: p.weaponId, weaponName: p.weaponName,
      kills: p.kills, assists: p.assists, deaths: p.deaths, specials: p.specials, crown: p.crown,
    }));
    return [{ n: i + 1, winner: g.winner, a: g.a, b: g.b, ko: g.ko, sec: g.sec, players }];
  });
}

/** The sentences a caster can say, written in the language on air. */
function pointsOf(app: App, acc: string, s: Show, loc: Localizer, games: PlayedGame[]): (Omit<Point, "vars" | "value"> & { value: string; text: string; n: number | null })[] {
  const i = currentGame(s), g = i === null ? null : s.games[i], d = dict(loc.lang), names = { a: nameOf(s, "a", loc.lang), b: nameOf(s, "b", loc.lang) };
  const stage = (id: string) => loc.name("stage", id, app.repo.allMatches({ accountId: acc }).find((m) => m.stageId === id)?.stageName ?? id);
  let own: PointsIn["own"] = null, self: PointsIn["self"] = null;
  if (g?.rule && g.stageId && s.own) {
    const keys = s.teamId ? teamMatchKeys(app.repo, acc, s.teamId) : null;
    // The set in progress is left out: its maps are said by the points of the set.
    const now = new Set(s.games.map((x) => x.key).filter(Boolean));
    const mine = app.repo.allMatches({ accountId: acc, modes: ["private"] }).filter((m) => (!keys || keys.has(m.key)) && !now.has(m.key));
    const rate = (rule: string | null, stageId: string | null) => winRate(mine.filter((m) => m.rule === rule && (!stageId || m.stageId === stageId)));
    const map = rate(g.rule, g.stageId), rest = s.games.filter((x) => x !== g && x.rule && x.stageId).map((x) => rate(x.rule, x.stageId)).filter((w) => w.n >= 5);
    const opp = s.opponentId ? new Set(opponentsNamed(app.repo, acc).rowsOf(s.opponentId).map((r) => r.key)) : null;
    const vs = winRate(mine.filter((m) => opp?.has(m.key) && m.rule === g.rule && m.stageId === g.stageId));
    own = { side: s.own, map, best: rest.length > 0 && map.rate !== null && rest.every((w) => w.rate! < map.rate!), vs, rule: rate(g.rule, null) };
    const last = games.at(-1)?.players.find((p) => p.side === s.own && p.id === selfId(app, acc, s)) ?? null;
    if (last) {
      const ranked = app.repo.allMatches({ accountId: acc, modes: ["x", "anarchy_series", "anarchy_open"] }).filter((m) => m.rule === g.rule && m.stageId === g.stageId && m.weaponId === last.weaponId);
      self = { name: last.name, weaponName: loc.name("weapon", last.weaponId, last.weaponName), wr: winRate(ranked) };
    }
  }
  const list = talkingPoints({
    bo: s.bo, score: score(s), names, own, self, story: app.studio.reading.story(s), now: g?.rule && g.stageId ? { rule: g.rule, stageId: g.stageId } : null,
    games: games.map((x) => ({ ...x, players: x.players.map((p) => ({ ...p, weaponName: loc.name("weapon", p.weaponId, p.weaponName) })) })),
    ruleName: g?.rule ? d.rulesShort[g.rule as keyof typeof d.rulesShort] ?? g.rule : "", stageName: g?.stageId ? stage(g.stageId) : "",
  });
  const pct = new Intl.NumberFormat(loc.lang, { style: "percent", maximumFractionDigits: 0 }), num = new Intl.NumberFormat(loc.lang);
  return list.map(({ vars, value, ...p }) => ({
    // Two players can change weapon on the same map: each sentence has its own name.
    ...p, id: vars.player ? `${p.id}:${vars.player}`.slice(0, 60) : p.id, value: p.rate === undefined ? value ?? "" : pct.format(p.rate), n: p.rate === undefined ? null : Number(vars.n),
    text: fill(d.studio.say[p.id as keyof typeof d.studio.say] ?? "", {
      ...Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, typeof v === "number" ? num.format(v) : v])), rate: p.rate === undefined ? "" : pct.format(p.rate),
    }),
  }));
}
function selfId(app: App, acc: string, s: Show): string | null {
  const key = s.games.findLast((g) => g.key)?.key;
  const me = key ? app.repo.getMatch(acc, key)?.players.find((p) => p.isSelf) : null;
  return me ? idOf(me) : null;
}

/** Who plays, on each side: typed, else in this set, else the team's starters, else the latest private battle. */
function rosters(app: App, acc: string, s: Show, loc: Localizer) {
  const own = s.own, rows = app.repo.teamRows({ accountId: acc, modes: ["private"] }), keys = s.teamId ? teamMatchKeys(app.repo, acc, s.teamId) : null;
  const latest = s.games.findLast((g) => g.key), seen = latest?.players ?? null, m = seen ? null : app.repo.getMatch(acc, latest?.key ?? ""), team = s.teamId ? app.repo.teams(acc).find((t) => t.id === s.teamId) : null;
  const side = (k: Side) => {
    const mine = own === k, theirs = s.opponentId && own ? opponentsNamed(app.repo, acc).rowsOf(s.opponentId) : [];
    return rosterOf({
      auto: own !== null || !!seen, typed: s[k].players, rows: own === null ? rows : mine ? rows.filter((r) => r.team === "mine" && (!keys || keys.has(r.key))) : theirs,
      starters: mine && team ? team.members.filter((x) => !x.sub).map((x) => x.name) : [], bench: mine && team ? team.members.filter((x) => x.sub).map((x) => x.name) : [],
      playing: seen ? seen.filter((p) => p.side === k) : own && m ? m.players.filter((p) => (p.team === "mine") === mine).map(({ name, weaponId, weaponName }) => ({ name, weaponId, weaponName })) : [],
    }).map((p) => ({ ...p, weapons: p.weapons.map((w) => ({ name: loc.name("weapon", w.weaponId, w.weaponName), img: loc.img("weapon", w.weaponId) })) }));
  };
  // Two teams that are not yours: only the names given by hand, never players of someone else.
  return own === null && !seen && !s.a.players.some(Boolean) && !s.b.players.some(Boolean) ? { a: [], b: [] } : { a: side("a"), b: side("b") };
}

/** The names SPLATS knows on each side: typed, seen in this set, else those of the scrims of your team. */
export function knownNames(app: App, acc: string, s: Show): { a: string[]; b: string[] } {
  const r = rosters(app, acc, s, new Localizer(app.repo.lexicon(), app.settings().lang)), seen = s.games.flatMap((g) => g.players ?? []);
  const of = (k: Side) => [...new Set([...s[k].players, ...seen.filter((p) => p.side === k).map((p) => p.name), ...r[k].map((p) => p.name)].filter(Boolean))];
  return { a: of("a"), b: of("b") };
}

/** What a viewer asks about: the weapon and the gear of the latest match. */
function gearOf(app: App, acc: string, loc: Localizer) {
  const last = app.repo.allMatches({ accountId: acc }).reduce<{ key: string; playedAt: string } | null>((a, b) => (!a || b.playedAt > a.playedAt ? b : a), null), me = last ? app.repo.getMatch(acc, last.key)?.self : null;
  if (!me) return null;
  const power = (p: { key: string | null; name: string }) => ({ name: loc.name("power", p.key, p.name), img: loc.img("power", p.key) });
  const pieces = [me.gear.head, me.gear.clothes, me.gear.shoes].map((g) => ({ main: power(g.main), subs: g.subs.filter((x) => x.name).map(power) })).filter((g) => g.main.name);
  return {
    weaponName: loc.name("weapon", me.weaponId, me.weaponName), weaponImg: loc.img("weapon", me.weaponId), pieces,
    kit: [loc.name("sub", me.subId, me.subName), loc.name("special", me.specialId, me.specialName ?? "")].filter(Boolean),
  };
}
/** The same in one line, for the chat: "Jauge spéciale (1 + 3)" is one main and three subs. */
export function gearText(g: NonNullable<ReturnType<typeof gearOf>>): string {
  const n = new Map<string, [number, number]>();
  for (const p of g.pieces) {
    n.set(p.main.name, [(n.get(p.main.name)?.[0] ?? 0) + 1, n.get(p.main.name)?.[1] ?? 0]);
    for (const x of p.subs) n.set(x.name, [n.get(x.name)?.[0] ?? 0, (n.get(x.name)?.[1] ?? 0) + 1]);
  }
  const list = [...n].sort((a, b) => b[1][0] * 10 + b[1][1] * 3 - (a[1][0] * 10 + a[1][1] * 3)).map(([name, [m, s]]) => `${name} (${m} + ${s})`);
  return `${g.weaponName} (${g.kit.join(", ")}) · ${list.join(", ")}`;
}

type Cell = { v: number | null; best: boolean };
/** The eight players of the last map, the highest of each column marked (the lowest for the deaths). */
function table(games: PlayedGame[], loc: Localizer) {
  const g = games.findLast((x) => x.players.length);
  if (!g) return null;
  const top = (f: (p: PlayedPlayer) => number | null, low = false) => {
    const v = g.players.map(f).filter((x): x is number => x !== null);
    return v.length ? (low ? Math.min(...v) : Math.max(...v)) : null;
  };
  const max = { kills: top((p) => p.kills), assists: top((p) => p.assists), deaths: top((p) => p.deaths, true), specials: top((p) => p.specials) };
  const cell = (p: PlayedPlayer, k: keyof typeof max): Cell => ({ v: p[k], best: p[k] !== null && p[k] === max[k] });
  const row = (p: PlayedPlayer) => ({
    name: p.name, weaponName: loc.name("weapon", p.weaponId, p.weaponName), weaponImg: loc.img("weapon", p.weaponId), crown: p.crown,
    kills: cell(p, "kills"), assists: cell(p, "assists"), deaths: cell(p, "deaths"), specials: cell(p, "specials"),
  });
  const side = (s: Side) => g.players.filter((p) => p.side === s).sort((x, y) => (y.kills ?? 0) - (x.kills ?? 0)).map(row);
  return { n: g.n, a: side("a"), b: side("b") };
}
/** Over the whole set, who leads each figure. A tie names nobody. */
function leaders(games: PlayedGame[]) {
  const all = new Map<string, { name: string | null; side: Side; n: number; kills: number; assists: number; deaths: number; specials: number }>(), seen = games.filter((g) => g.players.length);
  for (const g of seen) {
    for (const p of g.players) {
      const x = all.get(p.id) ?? { name: called(p, g.players), side: p.side, n: 0, kills: 0, assists: 0, deaths: 0, specials: 0 };
      all.set(p.id, { ...x, n: x.n + 1, kills: x.kills + (p.kills ?? 0), assists: x.assists + (p.assists ?? 0), deaths: x.deaths + (p.deaths ?? 0), specials: x.specials + (p.specials ?? 0) });
    }
  }
  const list = [...all.values()].filter((p) => p.n === seen.length);
  return (["kills", "assists", "specials", "deaths"] as const).flatMap((k) => {
    const s = [...list].sort((x, y) => (k === "deaths" ? x[k] - y[k] : y[k] - x[k]));
    return s.length > 1 && s[0].name && told(seen, k) && s[0][k] !== s[1][k] ? [{ stat: k, name: s[0].name, side: s[0].side, v: s[0][k] }] : [];
  });
}

/** Streaming alone: the session, the X Power of the mode in play, the goal, the last match. */
function solo(app: App, acc: string, loc: Localizer, now: Date) {
  const { sessions, rows } = sessionsOf(app, acc, now), cur = sessions[0]?.current ? sessions[0] : null, last = rows[0] ? rows.reduce((a, b) => (a.playedAt > b.playedAt ? a : b)) : null;
  const x = app.schedules.current(now).find((sl) => sl.mode === "x")?.rule as Rule | undefined;
  const rule = last?.mode === "x" && cur ? last.rule : x ?? "zones", goals = goalsPayload(app.repo, acc, now).rules as Record<string, { goal: number | null; current: number | null }>;
  const match = (key: string) => {
    const m = app.repo.getMatch(acc, key);
    if (!m) return null;
    return {
      key, outcome: m.outcome, mode: m.mode, rule: m.rule, stageName: loc.name("stage", m.stageId, m.stageName), stageImg: loc.stagePhoto(m.stageId, (k) => app.images.has(k)), weaponName: loc.name("weapon", m.self.weaponId, m.self.weaponName),
      weaponImg: loc.img("weapon", m.self.weaponId), kills: m.self.kills, assists: m.self.assists, deaths: m.self.deaths, specials: m.self.specials, ko: !!m.knockout, my: m.myScore, their: m.theirScore,
      xp: m.xpBefore !== null && m.xpAfter !== null && m.xpBefore !== undefined ? Math.round((m.xpAfter - m.xpBefore) * 10) / 10 : null, medals: loc.awardList(m.awards, m.rule).map((a) => ({ name: a.name, gold: a.gold })), set: m.set,
    };
  };
  // The X set or the Series the latest match belongs to, while it is not over.
  const m = cur && last ? app.repo.getMatch(acc, last.key)?.set : null, set = m && m.wins < m.maxWins && m.losses < m.maxLosses && m.wins + m.losses > 0 ? { wins: m.wins, losses: m.losses, maxWins: m.maxWins, maxLosses: m.maxLosses } : null;
  // The maps of the moment, in the mode being played: something to look at while waiting.
  const mode = last && cur && ["x", "anarchy_series", "anarchy_open", "turf"].includes(last.mode) ? last.mode : "x", has = (k: string) => app.images.has(k);
  const slot = (sl: ReturnType<typeof app.schedules.current>[number] | undefined) => (sl ? { mode: sl.mode, rule: sl.rule, start: sl.start, end: sl.end, stages: sl.stages.map((st) => ({ name: loc.name("stage", st.id, st.name), img: loc.stagePhoto(st.id, has) })) } : null);
  const rotation = { now: slot(app.schedules.current(now).find((sl) => sl.mode === mode)), next: slot(app.schedules.upcoming(now, mode as "x", 1)[0]) };
  const p = app.studio.pop && app.studio.pop.until > now.getTime() ? app.studio.pop.key : null;
  return {
    name: app.repo.getAccount(acc)?.name ?? "", session: { wins: cur?.wins ?? 0, losses: cur?.losses ?? 0, streak: cur?.streak ?? 0, minutes: cur?.minutes ?? 0, xp: cur?.xp ?? {} },
    form: cur ? rows.filter((r) => cur.keys.includes(r.key)).sort((a, b) => a.playedAt.localeCompare(b.playedAt)).slice(-10).map((r) => r.outcome) : [],
    xp: { rule, value: goals[rule]?.current ?? null, delta: cur?.xp[rule] ?? 0, goal: goals[rule]?.goal ?? null }, last: last ? match(last.key) : null, pop: p ? match(p) : null, set, rotation,
  };
}

/**
 * An example for the look tab: what is chosen already, the rest filled with the player's own latest matches, so that
 * every screen can be seen before the first map is played. Never sent to OBS.
 */
function example(app: App, acc: string, s: Show, loc: Localizer): Show {
  const all = app.repo.allMatches({ accountId: acc }).filter((m) => m.outcome === "win" || m.outcome === "loss"), priv = all.filter((m) => m.mode === "private");
  const last = (priv.length ? priv : all).reduce<typeof all[number] | null>((a, b) => (!a || b.playedAt > a.playedAt ? b : a), null);
  const maps = stageList(app.repo, acc, loc).filter((x) => loc.stagePhoto(x.id, (k) => app.images.has(k)) || last?.stageId === x.id), won = score(s);
  const games = s.games.map((g, i) => (g.rule || g.stageId ? g : { ...g, rule: RULES[i % 4], stageId: maps.length ? maps[(i * 7 + 3) % maps.length].id : null }));
  if (won.a + won.b) return { ...s, games };
  const own = s.own ?? "a", mine = last?.outcome === "win" ? own : other(own);
  return { ...s, games: games.map((g, i) => (i === 0 ? { ...g, winner: other(mine), a: mine === "a" ? 48 : 100, b: mine === "a" ? 100 : 48, sec: 268 }
    : i === 1 ? { ...g, winner: mine, a: mine === "a" ? 87 : 62, b: mine === "a" ? 62 : 87, sec: 300, key: last?.key ?? null }
    : i === 2 && s.bo > 3 ? { ...g, winner: own, a: own === "a" ? 71 : 55, b: own === "a" ? 55 : 71, sec: 300, key: last?.key ?? null } : g)) };
}

/** OBS's screen: only what is meant to be seen. */
export function airPayload(app: App, acc: string, now = new Date(), o: { example?: boolean } = {}) {
  const s0 = app.studio.show(acc), s = o.example && s0.kind === "set" ? example(app, acc, s0, new Localizer(app.repo.lexicon(), airLang(app, s0))) : s0, lang = airLang(app, s), loc = new Localizer(app.repo.lexicon(), lang);
  const skin = app.studio.skins.peek(s.look.skin);
  const base = { v: app.studio.v, kind: s.kind, skin: skin && Object.keys(skin.parts).length ? { parts: drawnAt(skin) } : null, onAir: s.onAir, scene: s.scene, until: s.until, note: s.note, title: s.title, round: s.round, look: s.look, lang, theme: app.settings().theme, colors: app.settings().colors, replay: app.studio.replaying,
    card: s.card && (!s.card.until || s.card.until > now.toISOString()) ? s.card : null, casters: s.casters,
    build: o.example || s.card?.id === "build" ? gearOf(app, acc, loc) : null };
  if (s.kind === "solo") {
    const x = solo(app, acc, loc, now);
    const a = app.studio.ach, ach = o.example ? achCard(["alive.o"], lang) : a && a.until > now.getTime() ? achCard(a.ids, lang) : null;
    return { ...base, solo: { ...x, ach, ...(o.example ? { pop: x.pop ?? x.last } : {}) } };
  }
  const games = played(app, acc, s), sc = score(s), cur = currentGame(s), won = winnerOf(s);
  const names = new Map(app.repo.allMatches({ accountId: acc }).map((m) => [m.stageId, m.stageName]));
  // The two teams wear the inks of the match on the picture, or of the last one (1.9.7).
  const worn = s.look.inks && !o.example ? app.studio.reading.inks : null;
  const team = (side: Side) => ({ ...s[side], color: worn?.[side] ?? s[side].color, name: nameOf(s, side, lang), score: sc[side] });
  return {
    ...base, bo: s.bo, needed: needed(s.bo), a: team("a"), b: team("b"), current: cur, winner: won,
    games: s.games.map((g, i) => ({
      rule: g.rule, stageName: g.stageId ? loc.name("stage", g.stageId, names.get(g.stageId) ?? g.stageId) : null, stageImg: loc.stagePhoto(g.stageId, (k) => app.images.has(k)), winner: g.winner, a: g.a, b: g.b, ko: g.ko, sec: g.sec,
      state: g.winner ? "done" : i === cur ? "now" : won || !g.stageId && !g.rule ? "off" : i >= minMaps(sc, s.bo) ? "maybe" : "next",
    })),
    table: table(games, loc), leaders: leaders(games), rosters: s.scene === "teams" || o.example ? rosters(app, acc, s, loc) : null,
    ...(o.example ? { say: pointsOf(app, acc, s, loc, games).filter((p) => p.value).map(({ id, value, text }) => ({ id, value, text, until: null }))[0] ?? null } : {}),
  };
}
/** The maps that will be played whatever happens; the next ones only if they are needed. */
const minMaps = (sc: { a: number; b: number }, bo: number) => sc.a + sc.b + needed(bo) - Math.max(sc.a, sc.b);

export async function studioPayload(app: App, acc: string, o: { remote: boolean; port: number }, now = new Date()) {
  const s = app.studio.show(acc), lang = app.settings().lang, loc = new Localizer(app.repo.lexicon(), lang), air = new Localizer(app.repo.lexicon(), airLang(app, s));
  const games = played(app, acc, s);
  const has = (k: string) => app.images.has(k);
  const { password, ...cfg } = app.studio.prefs(), scenes = await app.studio.scenes(), ph = readPhone(app.repo);
  return {
    v: app.studio.v, now: now.toISOString(), read: app.studio.reading.state(), show: { ...s, a: { ...s.a, shown: nameOf(s, "a", lang) }, b: { ...s.b, shown: nameOf(s, "b", lang) } }, score: score(s), needed: needed(s.bo), current: currentGame(s), winner: winnerOf(s),
    points: s.kind === "set" ? pointsOf(app, acc, s, air, games) : [], rosters: s.kind === "set" ? rosters(app, acc, s, loc) : null, gear: (() => {
      const g = gearOf(app, acc, air);
      return g ? gearText(g) : null;
    })(), table: table(games, loc), chapters: chapters(s),
    rules: RULES, stages: stageList(app.repo, acc, loc).map((x) => ({ ...x, img: loc.stagePhoto(x.id, has) })), prep: prepFor(app.repo, acc, loc),
    skins: (await app.studio.skins.list()).map((x) => ({ id: x.id, name: x.name, bytes: app.studio.skins.bytes(x.id), parts: drawnAt(x) })),
    teams: app.repo.teams(acc).map((t) => ({ id: t.id, name: t.name })), opponents: opponentsNamed(app.repo, acc).list.slice(0, 40).map(({ id, name, lead, matches }) => ({ id, name, lead, matches })),
    /** 1.8: results waiting for the player to say whose team is whose; the names of the first one. */
    pending: app.studio.pending.length ? { n: app.studio.pending.length, teams: app.studio.pending[0].teams.map((t) => t.map((p) => p.name)) } : null,
    /** The phone changes the show only when the player allowed it on the PC. */
    canDrive: !o.remote || cfg.remote, onPhone: o.remote, replaying: app.studio.replaying,
    obs: { ...cfg, hasPassword: !!password, state: app.studio.link.state, version: app.studio.link.version, old: app.studio.old, scenes: scenes?.scenes ?? [], current: scenes?.current ?? null, health: app.studio.health },
    shots: { on: !!app.studio.shots.timer, n: app.studio.shots.list.length, source: app.studio.shots.source, error: app.studio.shots.error },
    // OBS on a second PC reads the screen through the address of the phone.
    urls: { here: `http://127.0.0.1:${o.port}/onair.html`, dock: `http://127.0.0.1:${o.port}/?dock=1#/studio`, lan: ph.enabled ? lanAddresses().slice(0, 1).map((ip) => `http://${ip}:${PHONE_PORT}/onair.html?k=${ph.key}`)[0] ?? null : null },
  };
}
