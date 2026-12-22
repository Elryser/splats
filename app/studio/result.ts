// A private battle for someone who did not play it (1.8): the caster of a room is there as a spectator, and SplatNet
// gives a battle to its players. One of them, who has SPLATS too, copies a line of text (match page, "Copy for the
// caster"); the caster pastes it in the studio. No server in between. What is pasted comes from someone else: every
// field is checked again before use.
import type { NormalizedMatch, NormalizedPlayer, Rule } from "../types.ts";
import type { VsInfo } from "../collect/source.ts";
import { normalizeVs } from "../collect/normalize.ts";
import type { Side } from "./show.ts";

export type ResultPlayer = {
  name: string; nameId: string | null; weaponId: string; weaponName: string;
  kills: number | null; assists: number | null; deaths: number | null; specials: number | null; crown: boolean;
};
/** The two teams in the order of the one who sends it: 0 is theirs. */
export type Result = {
  key: string; playedAt: string; rule: Rule; stageId: string; sec: number | null; ko: boolean; winner: 0 | 1;
  score: [number | null, number | null]; teams: [ResultPlayer[], ResultPlayer[]];
};

const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams", "turf"];
const MARK = "SPLATS1:", KEY = /^\d{8}T\d{6}_[0-9a-f-]{36}$/;
/** A set at most; and what one result can weigh, packed and unpacked. */
const MAX_RESULTS = 9, MAX_PACKED = 4000, MAX_JSON = 20_000;

const brief = (p: NormalizedPlayer): ResultPlayer => ({
  name: p.name, nameId: p.nameId, weaponId: p.weaponId, weaponName: p.weaponName, kills: p.kills, assists: p.assists, deaths: p.deaths, specials: p.specials, crown: p.crown,
});
/** null when there is nothing to say of it: a battle cut short, or one that is not a private battle. */
export function resultOf(m: NormalizedMatch): Result | null {
  if (m.mode !== "private" || (m.outcome !== "win" && m.outcome !== "loss")) return null;
  return {
    key: m.key, playedAt: m.playedAt, rule: m.rule, stageId: m.stageId, sec: m.durationSec || null, ko: !!m.knockout, winner: m.outcome === "win" ? 0 : 1, score: [m.myScore, m.theirScore],
    teams: [m.players.filter((p) => p.team === "mine").map(brief), m.players.filter((p) => p.team === "other1").map(brief)],
  };
}

/** Nobody is "me" in it: the account was in the room without playing. */
export const isWatched = (info: VsInfo) => {
  const all = [info.detail.myTeam, ...(info.detail.otherTeams ?? [])].flatMap((t) => t?.players ?? []);
  return info.detail.vsMode?.mode === "PRIVATE" && all.length > 0 && !all.some((p) => p.isMyself === true);
};
/**
 * The same from SplatNet itself, should it list the battle to its spectators (nobody documents it). Without a verdict
 * for "my" team, the scores decide. null for an ordinary battle.
 */
export function watchedResult(info: VsInfo): Result | null {
  if (!isWatched(info)) return null;
  const d = structuredClone(info.detail);
  d.myTeam.players[0].isMyself = true; // only so that the usual reading applies
  const a = d.myTeam.result?.score ?? null, b = d.otherTeams?.[0]?.result?.score ?? null;
  if (d.judgement !== "WIN" && d.judgement !== "LOSE" && a !== null && b !== null && a !== b) d.judgement = a > b ? "WIN" : "LOSE";
  return resultOf(normalizeVs({ ...info, detail: d }, ""));
}

// ---------------------------------------------------------------- the line of text

async function pipe(data: Uint8Array, by: CompressionStream | DecompressionStream, max: number): Promise<Uint8Array> {
  const reader = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(by).getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      await reader.cancel();
      throw new Error("too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}
const toText = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const fromText = (s: string) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

export async function packResult(r: Result): Promise<string> {
  const player = (p: ResultPlayer) => [p.name, p.nameId, p.weaponId, p.weaponName, p.kills, p.assists, p.deaths, p.specials, p.crown ? 1 : 0];
  const data = [r.key, r.playedAt, r.rule, r.stageId, r.sec, r.ko ? 1 : 0, r.winner, ...r.score, ...r.teams.map((t) => t.map(player))];
  return MARK + toText(await pipe(new TextEncoder().encode(JSON.stringify(data)), new CompressionStream("deflate-raw"), MAX_JSON));
}

const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const count = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null);
export function cleanPlayer(v: ResultPlayer): ResultPlayer {
  return {
    name: words(v.name, 24), nameId: words(v.nameId, 8) || null, weaponId: words(v.weaponId, 80), weaponName: words(v.weaponName, 60),
    kills: count(v.kills, 99), assists: count(v.assists, 99), deaths: count(v.deaths, 99), specials: count(v.specials, 99), crown: v.crown === true,
  };
}
function cleanResult(v: unknown): Result | null {
  if (!Array.isArray(v) || v.length !== 11) return null;
  const [key, playedAt, rule, stageId, sec, ko, winner, a, b, x, y] = v, at = Date.parse(String(playedAt));
  const team = (t: unknown) => (Array.isArray(t) ? t : []).slice(0, 4).filter(Array.isArray).map((p) => cleanPlayer({ name: p[0], nameId: p[1], weaponId: p[2], weaponName: p[3], kills: p[4], assists: p[5], deaths: p[6], specials: p[7], crown: p[8] === 1 })).filter((p) => p.name);
  const teams: Result["teams"] = [team(x), team(y)];
  if (typeof key !== "string" || !KEY.test(key) || Number.isNaN(at) || !RULES.includes(rule) || !words(stageId, 80) || (winner !== 0 && winner !== 1) || !teams[0].length || !teams[1].length) return null;
  return { key, playedAt: new Date(at).toISOString(), rule, stageId: words(stageId, 80), sec: count(sec, 3600), ko: ko === 1, winner, score: [count(a, 100), count(b, 100)], teams };
}

/** Every result found in a text, whatever is written around them. */
export async function unpackResults(text: string): Promise<Result[]> {
  const out: Result[] = [];
  for (const m of [...text.slice(0, 60_000).matchAll(/SPLATS1:([\w-]+)/g)].slice(0, MAX_RESULTS)) {
    if (m[1].length > MAX_PACKED) continue;
    try {
      const r = cleanResult(JSON.parse(new TextDecoder().decode(await pipe(fromText(m[1]), new DecompressionStream("deflate-raw"), MAX_JSON))));
      if (r && !out.some((x) => x.key === r.key)) out.push(r);
    } catch { /* cut or written by hand: not a result */ }
  }
  return out;
}

/** The side of the team that sent it, from the names already known on each side. Two players apart, or it is asked. */
export function firstSide(r: Result, known: { a: string[]; b: string[] }): Side | null {
  const low = (l: string[]) => new Set(l.map((x) => x.trim().toLowerCase()).filter(Boolean)), a = low(known.a), b = low(known.b);
  const n = (t: ResultPlayer[], s: Set<string>) => t.filter((p) => s.has(p.name.trim().toLowerCase())).length;
  const d = n(r.teams[0], a) + n(r.teams[1], b) - n(r.teams[0], b) - n(r.teams[1], a);
  return d >= 2 ? "a" : d <= -2 ? "b" : null;
}
