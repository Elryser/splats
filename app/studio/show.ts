// The show (1.6): what the studio prepares and puts on air. A set (two teams, the maps, the casters) or a player
// streaming alone. Pure: every change gives a new show; it is kept in the settings (meta "studio:<account>") by
// service.ts, and drawn by the page of the studio and by the screen given to OBS.
import type { Outcome, Rule } from "../types.ts";
import { cleanPlayer, type Result, type ResultPlayer } from "./result.ts";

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
};
export type SeenPlayer = ResultPlayer & { side: Side };
/** `players`: the names given by hand, none for those of the private battles. */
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
const noGame = (): ShowGame => ({ rule: null, stageId: null, winner: null, a: null, b: null, ko: false, sec: null, key: null, at: null, players: null });
const LOOK: Look = {
  style: "block", photo: true, flip: false, place: "tl", size: 100, score: true, casters: true, cardSec: 12, auto: true, autoScene: true, session: true, xp: true, last: true, goal: true, pop: true, set: true, ach: true, lang: "",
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
    players: Array.isArray(r.players) ? r.players.slice(0, 4).map((x) => text(x, 24)) : cur.players,
    logo: r.logo === undefined ? cur.logo : typeof r.logo === "string" && r.logo.length <= LOGO_MAX && LOGO.test(r.logo) ? r.logo : null,
  };
};
const cleanGame = (raw: unknown): ShowGame => {
  const g = obj(raw), winner = g.winner === "a" || g.winner === "b" ? g.winner : null;
  const players = (Array.isArray(g.players) ? g.players : []).slice(0, 8).map(obj).filter((p) => p.side === "a" || p.side === "b").map((p) => ({ ...cleanPlayer(p as unknown as ResultPlayer), side: p.side as Side }));
  return {
    rule: RULES.find((r) => r === g.rule) ?? null, stageId: text(g.stageId, 80) || null, winner,
    a: winner ? count(g.a) : null, b: winner ? count(g.b) : null, ko: !!winner && g.ko === true, sec: winner ? count(g.sec) : null, key: winner ? text(g.key, 120) || null : null, at: winner ? date(g.at) : null, players: winner && players.length ? players : null,
  };
};
const fit = (games: ShowGame[], bo: number) => Array.from({ length: bo }, (_, i) => games[i] ?? noGame());
const cleanCasters = (raw: unknown) => (Array.isArray(raw) ? raw : []).slice(0, 4).map((c) => ({ name: text(obj(c).name, 30), role: text(obj(c).role, 30), at: text(obj(c).at, 30) })).filter((c) => c.name);
const cleanLook = (raw: unknown, cur: Look): Look => {
  const l = obj(raw);
  return {
    style: one(STYLES, l.style, cur.style), photo: bool(l.photo, cur.photo), flip: bool(l.flip, cur.flip), place: one(PLACES, l.place, cur.place), size: between(l.size, 70, 150, cur.size), cardSec: between(l.cardSec, 5, 60, cur.cardSec),
    score: bool(l.score, cur.score), casters: bool(l.casters, cur.casters), auto: bool(l.auto, cur.auto), autoScene: bool(l.autoScene, cur.autoScene),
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
  const i = winnerOf(s) ? -1 : s.games.findIndex((g) => !g.winner);
  return i < 0 ? null : i;
};
const withGame = (s: Show, i: number, g: Partial<ShowGame>): Show => ({ ...s, games: s.games.map((x, k) => (k === i ? { ...x, ...g } : x)) });

export function giveGame(s: Show, side: Side, now: Date): Show {
  const i = currentGame(s);
  return i === null ? s : withGame(s, i, { winner: side, at: now.toISOString() });
}
/** Takes back the last map won by that side. The map stays in the set, to play again. */
export function undoGame(s: Show, side: Side): Show {
  const i = s.games.findLastIndex((g) => g.winner === side);
  return i < 0 ? s : withGame(s, i, { winner: null, a: null, b: null, ko: false, sec: null, key: null, at: null, players: null });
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
  const byHand = s.games.findIndex((g) => g.winner && !g.key && g.at !== null && m.playedAt < g.at);
  const i = byHand >= 0 ? byHand : currentGame(s);
  if (i === null) return null;
  const same = (g: ShowGame) => g.rule === m.rule && g.stageId === m.stageId;
  let games = s.games;
  // Played earlier than planned: the two maps change places.
  const later = same(games[i]) ? -1 : games.findIndex((g, k) => k > i && !g.winner && same(g));
  if (later > 0) games = games.map((g, k) => (k === i ? s.games[later] : k === later ? s.games[i] : g));
  return withGame({ ...s, games }, i, { ...g, rule: m.rule, stageId: m.stageId, key: m.key, at: null });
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
