// What a caster can say now (1.6): short facts, the most useful first, from the set in progress and from your team's
// own private battles. Pure numbers and names: the sentence is written by studio_api.ts in the language on air.
// Nothing is said that the numbers do not carry: a win rate comes with its size, a tie has no "most".
import type { WinRate } from "../analyze/stats.ts";
import type { Rule } from "../types.ts";
import type { Side } from "./show.ts";

export type PlayedPlayer = {
  id: string; name: string; side: Side; weaponId: string; weaponName: string;
  kills: number | null; assists: number | null; deaths: number | null; specials: number | null; crown: boolean;
};
export type PlayedGame = { n: number; winner: Side; a: number | null; b: number | null; ko: boolean; sec: number | null; players: PlayedPlayer[]; /** its numbers may be missing: the match was read on the picture, or sent by somebody (1.9.7) */ read?: boolean };
export type PointsIn = {
  bo: number; score: { a: number; b: number }; names: { a: string; b: string };
  /** Maps finished, oldest first; players only when the private battle was read. */
  games: PlayedGame[];
  now: { rule: Rule; stageId: string } | null; ruleName: string; stageName: string;
  /** Your team on the map in play (private battles), on its rule, and against this opponent. */
  own: { side: Side; map: WinRate; best: boolean; vs: { wins: number; losses: number }; rule: WinRate } | null;
  /** You on the map in play with the weapon you hold, in ranked battles. */
  self: { name: string; weaponName: string; wr: WinRate } | null;
  /** The map that has just ended, as its film tells it, until the next one is on (1.9.8); `wipes`: how many times each side had the four others down at once. */
  story?: { n: number; winner: Side; behind: number; turn: { time: number; points: number } | null; swaps: number; wipes: { a: number; b: number }; extra: number } | null;
};
export type Point = {
  id: string; vars: Record<string, string | number>; weight: number;
  /** The figure shown large: a rate, or a text. */
  rate?: number; value?: string;
  /** Only for a rate: outside of what chance explains around one half. */
  sure?: boolean;
};

const MAX = 8, MIN_RATE = 5, SURE_N = 10, CLOSE = 10, FAST_SEC = 150, FEW_DEATHS = 4;
/** Points behind, points in a row, changes of the lead, sides down at once, seconds of overtime: from there on they are worth a sentence. */
const FAR = 20, RUN = 15, SWAPS = 3, WIPED = 2, LONG = 10;
const other = (s: Side): Side => (s === "a" ? "b" : "a");
const isSure = (w: WinRate) => w.n >= SURE_N && (w.ci.lo > 0.5 || w.ci.hi < 0.5);
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** How a player is called in a sentence (1.9.7): by name, else by the weapon when no other one of the map has it; null when nothing tells who it is. */
export const called = (p: { name: string; weaponId: string; weaponName: string }, all: { weaponId: string }[]) => p.name || (all.filter((x) => x.weaponId === p.weaponId).length === 1 ? p.weaponName : "") || null;
/** Whether this figure is known for everybody on every map: a match read on the picture has no splats, and none of the rest when it was joined on the way (1.9.7). */
export const told = (games: PlayedGame[], k: "kills" | "assists" | "deaths" | "specials") => games.every((g) => !g.read || g.players.every((p) => p[k] !== null));

/** The one player ahead of all the others; null on a tie. */
function first(list: { name: string | null; v: number }[]): { name: string | null; v: number } | null {
  const s = [...list].sort((x, y) => y.v - x.v);
  return s.length && s[0].v > 0 && s[0].v !== s[1]?.v ? s[0] : null;
}

export function talkingPoints(i: PointsIn): Point[] {
  const out: Point[] = [], need = (i.bo + 1) / 2, { a, b } = i.score, left = i.bo - a - b;
  const add = (id: string, weight: number, vars: Point["vars"], more: Partial<Point> = {}) => out.push({ id, weight, vars, ...more });
  const line = `${a} – ${b}`;

  if (a < need && b < need) {
    if (a === need - 1 && b === need - 1) add("decider", 100, {}, { value: line });
    else {
      for (const s of ["a", "b"] as const) {
        if (i.score[s] !== need - 1) continue;
        if (i.score[other(s)] === 0) add("sweep", 90, { team: i.names[s] }, { value: line });
        else add("matchPoint", 92, { team: i.names[s] }, { value: line });
      }
      for (const s of ["a", "b"] as const) if (i.score[other(s)] - i.score[s] >= 2 && need - i.score[s] === left) add("comeback", 80, { team: i.names[s], n: left }, { value: line });
    }
    const last = i.games.at(-1);
    if (last && i.score[other(last.winner)] > 0) {
      let n = 0;
      for (const g of [...i.games].reverse()) if (g.winner === last.winner) n++; else break;
      if (n >= 2) add("streak", 60, { team: i.names[last.winner], n }, { value: line });
    }
  }

  if (i.story) {
    const s = i.story, { n } = s, team = i.names[s.winner], best = s.wipes.a >= s.wipes.b ? "a" : "b";
    if (s.behind >= FAR) add("cameBack", 89, { team, n, d: s.behind }, { value: `−${s.behind}` });
    if (s.turn && s.turn.points >= RUN) add("turn", 87, { team, n, d: s.turn.points, time: clock(s.turn.time) }, { value: `+${s.turn.points}` });
    if (s.swaps >= SWAPS) add("swaps", 75, { n, d: s.swaps }, { value: String(s.swaps) });
    if (s.wipes[best] >= WIPED) add("wipes", 73, { team: i.names[best], n, d: s.wipes[best] }, { value: `×${s.wipes[best]}` });
    if (s.extra >= LONG) add("extra", 71, { n, d: s.extra }, { value: `+${s.extra} s` });
  }

  if (i.own && i.now) {
    const o = i.own, team = i.names[o.side], where = { team, map: i.stageName, rule: i.ruleName };
    if (o.map.n >= MIN_RATE) add(o.best ? "mapBest" : "mapOwn", o.best ? 88 : 76, { ...where, n: o.map.n }, { rate: o.map.rate!, sure: isSure(o.map) });
    else if (!o.map.n) add("mapNew", 55, where);
    if (o.vs.wins + o.vs.losses >= 2) add("mapVs", 78, { map: i.stageName, team, opp: i.names[other(o.side)], w: o.vs.wins, l: o.vs.losses }, { value: `${o.vs.wins} – ${o.vs.losses}` });
    if (o.rule.n >= SURE_N) add("ruleOwn", 50, { team, rule: i.ruleName, n: o.rule.n }, { rate: o.rule.rate!, sure: isSure(o.rule) });
  }
  if (i.self && i.now && i.self.wr.n >= SURE_N) {
    add("selfMap", 45, { player: i.self.name, weapon: i.self.weaponName, map: i.stageName, rule: i.ruleName, n: i.self.wr.n }, { rate: i.self.wr.rate!, sure: isSure(i.self.wr) });
  }

  const seen = i.games.filter((g) => g.players.length);
  if (seen.length) {
    const players = new Map<string, { name: string | null; side: Side; n: number; kills: number; deaths: number; specials: number }>();
    for (const g of seen) {
      for (const p of g.players) {
        const x = players.get(p.id) ?? { name: called(p, g.players), side: p.side, n: 0, kills: 0, deaths: 0, specials: 0 };
        players.set(p.id, { ...x, n: x.n + 1, kills: x.kills + (p.kills ?? 0), deaths: x.deaths + (p.deaths ?? 0), specials: x.specials + (p.specials ?? 0) });
      }
    }
    const list = [...players.values()];
    const k = told(seen, "kills") ? first(list.map((p) => ({ name: p.name, v: p.kills }))) : null, sp = told(seen, "specials") ? first(list.map((p) => ({ name: p.name, v: p.specials }))) : null;
    if (k?.name) add("topKills", 70, { player: k.name, n: k.v }, { value: String(k.v) });
    if (sp?.name) add("specials", 40, { player: sp.name, n: sp.v }, { value: String(sp.v) });
    const led = new Map<string, number>();
    for (const g of seen) {
      const f = first(g.players.map((p) => ({ name: called(p, g.players), v: p.kills ?? 0 })));
      if (f?.name) led.set(f.name, (led.get(f.name) ?? 0) + 1);
    }
    const [who, times] = [...led].sort((x, y) => y[1] - x[1])[0] ?? [];
    if (who && times! >= 2) add("leadKills", 74, { player: who, k: times!, n: seen.length }, { value: `${times} / ${seen.length}` });
    const safe = list.filter((p) => p.n >= 2 && p.n === seen.length).map((p) => ({ name: p.name, d: Math.round((p.deaths / p.n) * 10) / 10 })).sort((x, y) => x.d - y.d);
    if (told(seen, "deaths") && safe.length > 1 && safe[0].name && safe[0].d <= FEW_DEATHS && safe[0].d < safe[1].d) add("lowDeaths", 58, { player: safe[0].name, d: safe[0].d }, { value: String(safe[0].d) });

    const kills = (s: Side) => list.filter((p) => p.side === s).reduce((n, p) => n + p.kills, 0);
    for (const s of ["a", "b"] as const) if (told(seen, "kills") && i.score[s] < i.score[other(s)] && kills(s) > kills(other(s))) add("killsGap", 66, { team: i.names[s], x: kills(s), y: kills(other(s)) }, { value: `${kills(s)} – ${kills(other(s))}` });

    const now = seen.at(-1)!, before = seen.at(-2);
    for (const p of before ? now.players : []) {
      const was = before!.players.find((x) => x.id === p.id);
      if (p.name && was && was.weaponId !== p.weaponId) add("weaponNew", 52, { player: p.name, n: now.n, from: was.weaponName, to: p.weaponName });
    }
    for (const p of now.players.filter((x) => x.crown).slice(0, 2)) add("crown", 48, { player: p.name });
  }

  const tight = i.games.filter((g) => !g.ko && g.a !== null && g.b !== null).map((g) => ({ n: g.n, d: Math.abs(g.a! - g.b!), x: Math.max(g.a!, g.b!), y: Math.min(g.a!, g.b!) })).sort((x, y) => x.d - y.d)[0];
  if (tight && tight.d <= CLOSE) add("close", 56, tight, { value: `${tight.x} – ${tight.y}` });
  const kos = i.games.filter((g) => g.ko);
  if (kos.length >= 2) add("kos", 46, { k: kos.length, n: i.games.length }, { value: `${kos.length} / ${i.games.length}` });
  const fast = kos.filter((g) => g.sec !== null && g.sec < FAST_SEC).sort((x, y) => x.sec! - y.sec!)[0];
  if (fast) add("fastKo", 54, { n: fast.n, time: clock(fast.sec!) }, { value: clock(fast.sec!) });
  return out.sort((x, y) => y.weight - x.weight).slice(0, MAX);
}
