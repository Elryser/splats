// The show (1.6): what the studio prepares and puts on air. A set (two teams, the maps, the casters) or a player
// streaming alone. Pure: every change gives a new show; it is kept in the settings (meta "studio:<account>") by
// service.ts, and drawn by the page of the studio and by the screen given to OBS.
import type { Outcome, Rule } from "../types.ts";
import { cleanPlayer, type Result, type ResultPlayer } from "./result.ts";
import type { NormalizedMatch } from "../types.ts";

/** 1.7: "teams" shows the players before a set, "hide" covers the game. The first five keep their keys. */
export const SCENES = ["start", "live", "between", "pause", "end", "teams", "hide"] as const;
export type Scene = typeof SCENES[number];
export const BEST_OF = [3, 5, 7, 9];
export const PLACES = ["tl", "tr", "bl", "br"] as const;
/** The score in one corner, one team on each side of the game's clock, or as small as it gets (1.7). */
export const STYLES = ["block", "sides", "mini"] as const;
export type Side = "a" | "b";
const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams", "turf"];

export type ShowGame = {
  rule: Rule | null; stageId: string | null; winner: Side | null; a: number | null; b: number | null; ko: boolean; sec: number | null;
  /** The private battle it was read from. */
  key: string | null;
  /** When it was given by hand: a match already under way then is that same map. */
  at: string | null;
  /** The eight players, when the battle is not one of this account (1.8: read by a player, sent to the caster). */
  players: SeenPlayer[] | null;
  /** Counted by SPLATS from the game's picture (1.9.6), until SplatNet has it. */
  read: boolean;
  /** Played, and nobody can tell from the picture who won it (1.9.8): the next map is in play all the same, and this one waits for an answer. */
  open: boolean;
};
export type SeenPlayer = ResultPlayer & { side: Side };
/** `players`: the names given by hand, none for those of the private battles; the four who start, then the substitutes (1.9.7). */
export type ShowTeam = { name: string; color: string; logo: string | null; players: string[] };
export type Moment = { at: string; kind: "start" | "map" | "between" | "end" | "mark"; n?: number; text?: string; ms: number | null };
/** What the caster puts on air for a few seconds. */
export type Card = { id: string; value: string; text: string; until: string | null };
export type Look = {
  style: typeof STYLES[number];
  /** The picture of the map behind the full screens. */
  photo: boolean;
  /** The two teams change places in play: the game turns its own display when the spectator changes side. */
  flip: boolean;
  place: typeof PLACES[number]; size: number; score: boolean; casters: boolean; cardSec: number;
  /** Fill the set from the private battles, and go to "between two maps" when one ends. */
  auto: boolean; autoScene: boolean;
  /** A great moment of the match read on the picture goes on air by itself (1.9.6). */
  facts: boolean;
  /** The two teams wear the inks of the match on the picture (1.9.7). */
  inks: boolean;
  /** The player's own pictures (skins.ts, 1.9.7); null for the screens of SPLATS. How round the corners of those are, and how solid their panels, in %. */
  skin: string | null; round: number; solid: number;
  /** Alone: what the bar shows. */
  session: boolean; xp: boolean; last: boolean; goal: boolean; pop: boolean; set: boolean; ach: boolean;
  /** Language on air; "" for the app's. */
  lang: string;
};
export type Show = {
  kind: "set" | "solo"; onAir: boolean; startedAt: string | null; title: string; round: string; bo: number;
  a: ShowTeam; b: ShowTeam;
  /** Your side in the set; null when you only comment. */
  own: Side | null;
  /** You are in the room as a spectator (1.8): your private battles are not those of the set. */
  watch: boolean;
  teamId: number | null; opponentId: string | null;
  games: ShowGame[]; casters: { name: string; role: string; at: string }[]; scene: Scene; until: string | null; note: string;
  card: Card | null; moments: Moment[]; look: Look;
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? v as Raw : {});
const text = (v: unknown, max: number, dflt = "") => (typeof v === "string" ? v.replace(/[ \t\r\n]+/g, " ").trim().slice(0, max) : dflt);
const color = (v: unknown, dflt: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : dflt);
const bool = (v: unknown, dflt: boolean) => (typeof v === "boolean" ? v : dflt);
const one = <T>(all: readonly T[], v: unknown, dflt: T): T => (all.includes(v as T) ? v as T : dflt);
const between = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : dflt);
const date = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
/** A picture the page has already made small; about 150 KB at most. */
const LOGO = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/, LOGO_MAX = 200_000;
const MAX_MOMENTS = 200;

export const needed = (bo: number) => (bo + 1) / 2;
const noGame = (): ShowGame => ({ rule: null, stageId: null, winner: null, a: null, b: null, ko: false, sec: null, key: null, at: null, players: null, read: false, open: false });
const LOOK: Look = {
  style: "block", photo: true, flip: false, place: "tl", size: 100, score: true, casters: true, cardSec: 12, auto: true, autoScene: true, facts: false, inks: true, skin: null, round: 100, solid: 94, session: true, xp: true, last: true, goal: true, pop: true, set: true, ach: true, lang: "",
};

export function emptyShow(): Show {
  return {
    kind: "set", onAir: false, startedAt: null, title: "", round: "", bo: 5,
    // Blue and yellow: easy to tell apart for every eye.
    a: { name: "", color: "#4F7BFF", logo: null, players: [] }, b: { name: "", color: "#FFC23D", logo: null, players: [] },
    own: "a", watch: false, teamId: null, opponentId: null, games: Array.from({ length: 5 }, noGame), casters: [], scene: "start", until: null, note: "",
    card: null, moments: [], look: { ...LOOK },
  };
}

const cleanTeam = (raw: unknown, cur: ShowTeam): ShowTeam => {
  const r = obj(raw);
  return {
    name: text(r.name, 40, cur.name), color: color(r.color, cur.color),
    players: Array.isArray(r.players) ? r.players.slice(0, 8).map((x) => text(x, 24)) : cur.players,
    logo: r.logo === undefined ? cur.logo : typeof r.logo === "string" && r.logo.length <= LOGO_MAX && LOGO.test(r.logo) ? r.logo : null,
  };
};
const cleanGame = (raw: unknown): ShowGame => {
  const g = obj(raw), winner = g.winner === "a" || g.winner === "b" ? g.winner : null, open = !winner && g.open === true, played = !!winner || open;
  const players = (Array.isArray(g.players) ? g.players : []).slice(0, 8).map(obj).filter((p) => p.side === "a" || p.side === "b").map((p) => ({ ...cleanPlayer(p as unknown as ResultPlayer), side: p.side as Side }));
  return {
    rule: RULES.find((r) => r === g.rule) ?? null, stageId: text(g.stageId, 80) || null, winner,
    a: played ? count(g.a) : null, b: played ? count(g.b) : null, ko: !!winner && g.ko === true, sec: played ? count(g.sec) : null, key: winner ? text(g.key, 120) || null : null, at: played ? date(g.at) : null, players: played && players.length ? players : null, read: played && g.read === true, open,
  };
};
const fit = (games: ShowGame[], bo: number) => Array.from({ length: bo }, (_, i) => games[i] ?? noGame());
const cleanCasters = (raw: unknown) => (Array.isArray(raw) ? raw : []).slice(0, 4).map((c) => ({ name: text(obj(c).name, 30), role: text(obj(c).role, 30), at: text(obj(c).at, 30) })).filter((c) => c.name);
const cleanLook = (raw: unknown, cur: Look): Look => {
  const l = obj(raw);
  return {
    style: one(STYLES, l.style, cur.style), photo: bool(l.photo, cur.photo), flip: bool(l.flip, cur.flip), place: one(PLACES, l.place, cur.place), size: between(l.size, 70, 150, cur.size), cardSec: between(l.cardSec, 5, 60, cur.cardSec),
    score: bool(l.score, cur.score), casters: bool(l.casters, cur.casters), auto: bool(l.auto, cur.auto), autoScene: bool(l.autoScene, cur.autoScene), facts: bool(l.facts, cur.facts), inks: bool(l.inks, cur.inks),
    skin: l.skin === null ? null : typeof l.skin === "string" && /^[a-z0-9]{8}$/.test(l.skin) ? l.skin : cur.skin, round: between(l.round, 0, 200, cur.round), solid: between(l.solid, 30, 100, cur.solid),
    session: bool(l.session, cur.session), xp: bool(l.xp, cur.xp), last: bool(l.last, cur.last), goal: bool(l.goal, cur.goal), pop: bool(l.pop, cur.pop), set: bool(l.set, cur.set), ach: bool(l.ach, cur.ach),
    lang: typeof l.lang === "string" && /^([a-z]{2}-[A-Z]{2})?$/.test(l.lang) ? l.lang : cur.lang,
  };
};
export function cleanCard(raw: unknown, until: string | null): Card | null {
  const c = obj(raw), value = text(c.value, 14), words = text(c.text, 160);
  return value || words ? { id: text(c.id, 60) || "own", value, text: words, until } : null;
}

/** What was kept, whatever its age or its state. */
export function cleanShow(raw: unknown): Show {
  const r = obj(raw), d = emptyShow(), bo = one(BEST_OF, r.bo, d.bo);
  return {
    kind: r.kind === "solo" ? "solo" : "set", onAir: r.onAir === true, startedAt: date(r.startedAt), title: text(r.title, 60), round: text(r.round, 60), bo,
    a: cleanTeam(r.a, d.a), b: cleanTeam(r.b, d.b), own: r.own === "a" || r.own === "b" || r.own === null ? r.own : d.own, watch: r.watch === true,
    teamId: count(r.teamId), opponentId: text(r.opponentId, 80) || null, games: fit(Array.isArray(r.games) ? r.games.map(cleanGame) : [], bo),
    casters: cleanCasters(r.casters), scene: one(SCENES, r.scene, d.scene), until: date(r.until), note: text(r.note, 80),
    card: cleanCard(r.card, date(obj(r.card).until)),
    moments: (Array.isArray(r.moments) ? r.moments : []).slice(-MAX_MOMENTS).flatMap((x) => {
      const m = obj(x), at = date(m.at);
      if (!at) return [];
      const n = count(m.n), words = text(m.text, 80);
      return [{ at, kind: one(["start", "map", "between", "end", "mark"] as const, m.kind, "mark"), ...(n === null ? {} : { n }), ...(words ? { text: words } : {}), ms: count(m.ms) }];
    }),
    look: cleanLook(r.look, d.look),
  };
}

/** The setup form: only what it sends changes. A map already played keeps its result. */
export function patchShow(s: Show, raw: Raw): Show {
  const bo = one(BEST_OF, raw.bo, s.bo);
  const sent = Array.isArray(raw.games) ? raw.games.map(obj) : null;
  const games = fit(s.games, bo).map((g, i) => {
    const n = sent?.[i];
    return !n ? g : { ...g, rule: n.rule === undefined ? g.rule : RULES.find((r) => r === n.rule) ?? null, stageId: n.stageId === undefined ? g.stageId : text(n.stageId, 80) || null };
  });
  return {
    ...s, bo, games, kind: raw.kind === "solo" || raw.kind === "set" ? raw.kind : s.kind, title: text(raw.title, 60, s.title), round: text(raw.round, 60, s.round),
    a: cleanTeam(raw.a, s.a), b: cleanTeam(raw.b, s.b), own: raw.own === undefined ? s.own : raw.own === "a" || raw.own === "b" ? raw.own : null, watch: bool(raw.watch, s.watch),
    teamId: raw.teamId === undefined ? s.teamId : count(raw.teamId), opponentId: raw.opponentId === undefined ? s.opponentId : text(raw.opponentId, 80) || null,
    casters: raw.casters === undefined ? s.casters : cleanCasters(raw.casters), note: text(raw.note, 80, s.note), look: cleanLook(raw.look, s.look),
  };
}

export const score = (s: Show) => ({ a: s.games.filter((g) => g.winner === "a").length, b: s.games.filter((g) => g.winner === "b").length });
export const winnerOf = (s: Show): Side | null => {
  const n = score(s), w = needed(s.bo);
  return n.a >= w ? "a" : n.b >= w ? "b" : null;
};
/** The map in play or to come; null once the set is won. */
export const currentGame = (s: Show): number | null => {
  const i = winnerOf(s) ? -1 : s.games.findIndex((g) => !g.winner && !g.open);
  return i < 0 ? null : i;
};
/** The first map that was played without anybody saying who won it (1.9.8). */
export const openGame = (s: Show): number | null => {
  const i = s.games.findIndex((g) => g.open);
  return i < 0 ? null : i;
};
/** That map was never played: it is in play again. */
export const forgetGame = (s: Show, i: number): Show => withGame(s, i, { winner: null, a: null, b: null, ko: false, sec: null, key: null, at: null, players: null, read: false, open: false });
export const withGame = (s: Show, i: number, g: Partial<ShowGame>): Show => ({ ...s, games: s.games.map((x, k) => (k === i ? { ...x, ...g } : x)) });

export function giveGame(s: Show, side: Side, now: Date): Show {
  // A map that waits for its winner comes first.
  const o = openGame(s), i = currentGame(s);
  return o !== null ? withGame(s, o, { winner: side, open: false }) : i === null ? s : withGame(s, i, { winner: side, at: now.toISOString() });
}
/** Takes back the last map won by that side. The map stays in the set, to play again. */
export function undoGame(s: Show, side: Side): Show {
  const i = s.games.findLastIndex((g) => g.winner === side);
  return i < 0 ? s : forgetGame(s, i);
}

/** The two teams change places on the score, or their colours. */
export const swap = (s: Show, what: "sides" | "colors"): Show =>
  what === "sides" ? { ...s, look: { ...s.look, flip: !s.look.flip } } : { ...s, a: { ...s.a, color: s.b.color }, b: { ...s.b, color: s.a.color } };

export type MatchFacts = {
  key: string; playedAt: string; rule: Rule; stageId: string; outcome: Outcome; knockout: "win" | "loss" | null; myScore: number | null; theirScore: number | null; durationSec: number;
};
/** The private battle just played becomes the map in play; null when it is not one of the show. */
export function fillFromMatch(s: Show, m: MatchFacts): Show | null {
  if (!s.onAir || s.kind !== "set" || !s.own || s.watch || !s.look.auto || !s.startedAt) return null;
  if (m.playedAt < s.startedAt || (m.outcome !== "win" && m.outcome !== "loss") || s.games.some((g) => g.key === m.key)) return null;
  const mine = s.own, winner: Side = (m.outcome === "win") === (mine === "a") ? "a" : "b";
  return place(s, m, { winner, a: mine === "a" ? m.myScore : m.theirScore, b: mine === "a" ? m.theirScore : m.myScore, ko: !!m.knockout, sec: m.durationSec, players: null });
}

/** A match read on the game's picture (1.9.6): 0 is the four who were on the left when it started, 1 the four on the right. `left`: what the counters still had. */
export type Seen = {
  at: string; rule: Rule | null; stageId: string | null; sec: number; left: [number | null, number | null]; winner: 0 | 1 | null;
  /** No name when nobody could read it; no numbers when the match was joined on the way (1.9.7). */
  players: { place: number; name: string; weaponId: string | null; weaponName: string; deaths: number | null; specials: number | null }[];
};
/** Who won, from the counters: the one that went the furthest. Equal, nobody can tell from the picture. */
export const wonBy = (left: Seen["left"]): Seen["winner"] => (left[0] === null || left[1] === null || left[0] === left[1] ? null : left[0] < left[1] ? 0 : 1);

/**
 * Which team was on the left: yours when you play; else the one whose names or weapons were there, in this set or typed; else the one the screen puts there.
 * `sure`: something told it.
 */
export function leftTeam(s: Show, m: Pick<Seen, "players">, known: { a: string[]; b: string[] } = { a: [], b: [] }): { side: Side; sure: boolean } {
  if (s.own && !s.watch) return { side: s.own, sure: true };
  const low = (l: string[]) => new Set(l.map((x) => x.trim().toLowerCase()).filter(Boolean)), names = { a: low(known.a), b: low(known.b) };
  const past = s.games.findLast((g) => g.players?.length)?.players ?? [], guns = { a: past.filter((p) => p.side === "a").map((p) => p.weaponId), b: past.filter((p) => p.side === "b").map((p) => p.weaponId) };
  // A name is worth several weapons: anybody may take the same one.
  const like = (four: Seen["players"], k: Side) => four.reduce((n, p) => n + (p.name && names[k].has(p.name.trim().toLowerCase()) ? 5 : 0) + (p.weaponId && guns[k].includes(p.weaponId) ? 1 : 0), 0);
  const l = m.players.filter((p) => p.place < 4), r = m.players.filter((p) => p.place > 3), d = like(l, "a") + like(r, "b") - like(l, "b") - like(r, "a");
  return d ? { side: d > 0 ? "a" : "b", sure: Math.abs(d) > 1 } : { side: s.look.flip ? "b" : "a", sure: false };
}
/** Given by hand this long before the picture told it: the same map. */
const BY_HAND_MS = 90_000;
/** The map whose point the caster gave just before the picture told it, or just after. */
export const byHand = (s: Show, at: string) => s.games.find((v) => v.winner && !v.key && !v.read && v.at !== null && Math.abs(Date.parse(at) - Date.parse(v.at)) < BY_HAND_MS);
/** A match read on the picture goes on its map. `first`: whose team was on the left; `on`: the map it was read for, when it waited for its winner. null: not on air, nothing to count, or nobody knows who won. */
export function fillFromPicture(s: Show, m: Seen, first: Side, on: number | null = null): Show | null {
  if (!s.onAir || s.kind !== "set" || !s.look.auto || m.winner === null) return null;
  const second: Side = first === "a" ? "b" : "a", points = (n: number | null) => (n === null ? null : 100 - n), [x, y] = m.left.map(points);
  const g: Partial<ShowGame> = {
    winner: m.winner === 0 ? first : second, a: first === "a" ? x : y, b: first === "a" ? y : x, ko: m.left.includes(0), sec: m.sec, read: true, open: false,
    players: m.players.filter((p) => p.weaponId || p.name).map((p) => ({ name: p.name, nameId: null, weaponId: p.weaponId ?? "", weaponName: p.weaponName, kills: null, assists: null, deaths: p.deaths, specials: p.specials, crown: false, side: p.place < 4 ? first : second })),
  };
  // The caster was faster: their word stays, the picture brings the rest.
  const hand = byHand(s, m.at), i = hand ? s.games.indexOf(hand) : -1, n = on ?? (i >= 0 ? i : currentGame(s));
  if (n === null) return null;
  const same = on !== null || i < 0 || s.games[i].winner === g.winner;
  return withGame(onMap(s, n, m), n, { ...g, ...(same ? {} : { winner: s.games[i].winner, a: g.b, b: g.a, players: g.players!.map((p) => ({ ...p, side: p.side === "a" ? "b" : "a" })) }), at: m.at });
}
/** The mode and the stage read, on the map in play: a later map that is the one being played comes first, and what was chosen before is never written over. */
export function onMap(s: Show, i: number, m: Pick<Seen, "rule" | "stageId">): Show {
  const g = s.games[i], fits = (x: ShowGame) => (!m.rule || x.rule === m.rule) && (!m.stageId || x.stageId === m.stageId);
  let games = s.games;
  const later = (m.rule && g.rule && g.rule !== m.rule) || (m.stageId && g.stageId && g.stageId !== m.stageId) ? games.findIndex((x, k) => k > i && !x.winner && !x.open && x.rule && x.stageId && fits(x)) : -1;
  if (later > 0) games = games.map((x, k) => (k === i ? s.games[later] : k === later ? s.games[i] : x));
  return withGame({ ...s, games }, i, { rule: games[i].rule ?? m.rule, stageId: games[i].stageId ?? m.stageId });
}
/** The picture was right about the match, not about whose side it was: the last map it counted goes to the other team. */
export function turnRead(s: Show): Show {
  const i = s.games.findLastIndex((g) => g.read), g = s.games[i];
  return !g ? s : withGame(s, i, { winner: g.winner === "a" ? "b" : "a", a: g.b, b: g.a, players: g.players?.map((p) => ({ ...p, side: p.side === "a" ? "b" : "a" })) ?? null });
}
/**
 * The history has the match (1.9.7): its own figures, whatever the picture had said. `i`: the map it was read on, null for the one in play. `mine`: which team
 * of the set the player's own four are. null: no map left.
 */
export function setFromHistory(s: Show, i: number | null, m: Pick<NormalizedMatch, "key" | "rule" | "stageId" | "outcome" | "knockout" | "myScore" | "theirScore" | "durationSec" | "players">, mine: Side, at: string | null = null): Show | null {
  const n = i ?? currentGame(s), theirs: Side = mine === "a" ? "b" : "a";
  if (n === null || s.games.some((g, k) => k !== n && g.key === m.key)) return null;
  const mineIsA = mine === "a";
  return withGame(onMap(s, n, m), n, {
    rule: m.rule, stageId: m.stageId, winner: m.outcome === "win" ? mine : theirs, a: mineIsA ? m.myScore : m.theirScore, b: mineIsA ? m.theirScore : m.myScore, ko: !!m.knockout, sec: m.durationSec || null, key: m.key, at, read: false, open: false,
    players: m.players.filter((p) => p.team === "mine" || p.team === "other1").map((p) => ({ ...cleanPlayer(p as unknown as ResultPlayer), side: p.team === "mine" ? mine : theirs })),
  });
}
/** A match that turns out not to be one of the set (SplatNet says it was no private battle) comes off the score. */
export function dropRead(s: Show, endedAt: number): Show {
  const i = s.games.findIndex((g) => g.read && g.at !== null && Math.abs(Date.parse(g.at) - endedAt) < BY_HAND_MS);
  return i < 0 ? s : forgetGame(s, i);
}

/** When a battle began, from its key ("20261222T200200_…"). */
const began = (key: string) => Date.parse(key.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)_.*$/, "$1-$2-$3T$4:$5:$6Z"));
/** The same battle, even dated a little apart by another player of the room. */
export const hasResult = (s: Show, r: { key: string }) => s.games.some((g) => g.key && (g.key === r.key || Math.abs(began(g.key) - began(r.key)) < 60_000));
/** A battle this account did not play (1.8), `first` being the side of the team that sent it. null: already there, or no map left. */
export function fillFromResult(s: Show, r: Result, first: Side): Show | null {
  if (s.kind !== "set" || hasResult(s, r)) return null;
  const second: Side = first === "a" ? "b" : "a", [x, y] = r.score;
  return place(s, r, {
    winner: r.winner === 0 ? first : second, a: first === "a" ? x : y, b: first === "a" ? y : x, ko: r.ko, sec: r.sec,
    players: r.teams.flatMap((t, i) => t.map((p) => ({ ...p, side: i ? second : first }))),
  });
}

/** Puts a battle on its map: the one given by hand while it was played, else the next one of the set. */
function place(s: Show, m: { key: string; playedAt: string; rule: Rule; stageId: string }, g: Partial<ShowGame>): Show | null {
  // Given by hand while SplatNet had not sent it yet: the same map, now with its score and its players.
  const given = s.games.findIndex((g) => (g.winner || g.open) && !g.key && g.at !== null && m.playedAt < g.at);
  const i = given >= 0 ? given : currentGame(s);
  if (i === null) return null;
  const same = (g: ShowGame) => g.rule === m.rule && g.stageId === m.stageId;
  let games = s.games;
  // Played earlier than planned: the two maps change places.
  const later = same(games[i]) ? -1 : games.findIndex((g, k) => k > i && !g.winner && !g.open && same(g));
  if (later > 0) games = games.map((g, k) => (k === i ? s.games[later] : k === later ? s.games[i] : g));
  return withGame({ ...s, games }, i, { ...g, rule: m.rule, stageId: m.stageId, key: m.key, at: null, read: false, open: false });
}

/** Another scene; the first one puts the show on air. `min`: a countdown, on the scenes where nothing is played. */
export function setScene(s: Show, scene: Scene, now: Date, o: { min?: number } = {}): Show {
  const min = scene === "live" || scene === "end" || scene === "hide" ? 0 : Math.min(120, Math.max(0, Number(o.min) || 0));
  return { ...s, scene, onAir: true, startedAt: s.startedAt && s.onAir ? s.startedAt : now.toISOString(), until: min ? new Date(now.getTime() + min * 60_000).toISOString() : null };
}

/** A moment to find again in the recording. `ms`: the time OBS gives, when it streams or records. */
export function moment(s: Show, m: { kind: Moment["kind"]; n?: number; text?: string }, now: Date, ms: number | null): Show {
  const last = s.moments.at(-1);
  if (m.kind !== "mark" && s.moments.some((x) => x.kind === m.kind && x.n === m.n && (m.kind !== "between" || x === last))) return s;
  const words = text(m.text, 80);
  return { ...s, moments: [...s.moments, { at: now.toISOString(), kind: m.kind, ...(m.n === undefined ? {} : { n: m.n }), ...(words ? { text: words } : {}), ms }].slice(-MAX_MOMENTS) };
}

/** The moments as times of the video: OBS's own when it gave one, else the clock set on the nearest that has it. */
export function chapters(s: Show): (Moment & { ms: number })[] {
  const from = Date.parse(s.startedAt ?? s.moments[0]?.at ?? "") || 0;
  const clock = (m: Moment) => Date.parse(m.at) - from;
  const known = s.moments.filter((m) => m.ms !== null);
  const shift = (m: Moment) => {
    const near = [...known].sort((x, y) => Math.abs(clock(x) - clock(m)) - Math.abs(clock(y) - clock(m)))[0];
    return near ? near.ms! - clock(near) : 0;
  };
  return s.moments.filter((m) => m.kind !== "between").map((m, i) => ({ ...m, ms: i === 0 ? 0 : Math.max(0, Math.round(m.ms ?? clock(m) + shift(m))) }));
}
