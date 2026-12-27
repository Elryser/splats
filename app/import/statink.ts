// A match from stat.ink (1.9.4), as its uploaders send it (plain keys) or as the site gives it back (objects with a key, other names for
// it, and its name in every language). What cannot be placed for sure (a map, the time) makes it no match at all.
import type { GearPiece, Judgement, Mode, NormalizedMatch, NormalizedPlayer, Rule } from "../types.ts";

// deno-lint-ignore no-explicit-any
type Json = any;
type Kit = { subId: string | null; subName: string; specialId: string | null; specialName: string | null };
/** English names without spaces or marks, to SplatNet's ids; and what SPLATS calls them. */
export type Names = { weapon: Map<string, string>; stage: Map<string, string>; stageName: (id: string) => string; weaponName: (id: string) => string; kit: (weaponId: string) => Kit };

const LOBBY: Record<string, Mode> = { regular: "turf", bankara_challenge: "anarchy_series", bankara_open: "anarchy_open", xmatch: "x", splatfest_challenge: "fest", splatfest_open: "fest", private: "private", event: "challenge" };
const RULE: Record<string, Rule> = { nawabari: "turf", area: "zones", yagura: "tower", hoko: "rainmaker", asari: "clams", tricolor: "tricolor" };
const RESULT: Record<string, Judgement> = { win: "WIN", lose: "LOSE", draw: "DRAW", exempted_lose: "EXEMPTED_LOSE" };

const keyOf = (x: Json): string => String(x && typeof x === "object" ? x.key ?? "" : x ?? "");
const plain = (s: unknown) => String(s ?? "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
export const plainName = plain;
const yes = (x: Json) => x === true || x === "yes";
const int = (x: Json): number | null => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x)) ? Number(x) : null);
const seconds = (x: Json): number | null => int(x && typeof x === "object" ? x.time : x);

/** SplatNet's number, in the key or among its other names; else the English name. */
function idOf(x: Json, prefix: string, by: Map<string, string>): string | null {
  const number = [keyOf(x), ...(Array.isArray(x?.aliases) ? x.aliases : [])].map(String).find((a) => /^\d+$/.test(a));
  if (number) return btoa(`${prefix}-${number}`);
  for (const n of [x?.name?.en_US, x?.name?.en_GB, typeof x?.name === "string" ? x.name : null, keyOf(x)]) {
    const id = n && by.get(plain(n));
    if (id) return id;
  }
  return null;
}
const noGear = (): GearPiece => ({ key: null, name: "", brandId: null, main: { key: null, name: "" }, subs: [] });

function player(p: Json, team: NormalizedPlayer["team"], self: boolean, names: Names): NormalizedPlayer {
  const weaponId = idOf(p.weapon, "Weapon", names.weapon) ?? "", assists = int(p.assist), both = int(p.kill_or_assist), kills = int(p.kill) ?? (both != null && assists != null ? both - assists : null);
  return {
    team, isSelf: self, uid: null, name: String(p.name ?? ""), nameId: p.number == null ? null : String(p.number).replace(/^#/, ""), byname: typeof p.splashtag_title === "string" ? p.splashtag_title : null,
    weaponId, weaponName: weaponId ? names.weaponName(weaponId) : "", ...names.kit(weaponId), kills, assists, deaths: int(p.death), specials: int(p.special), paint: int(p.inked) ?? 0,
    gear: { head: noGear(), clothes: noGear(), shoes: noGear() }, nameplate: null, crown: yes(p.crown),
  };
}

export function fromStatink(b: Json, accountId: string, names: Names): NormalizedMatch | null {
  const mode = LOBBY[keyOf(b.lobby)], rule = RULE[keyOf(b.rule)], judgement = RESULT[keyOf(b.result)], start = seconds(b.start_at), stageId = idOf(b.stage, "VsStage", names.stage), uuid = String(b.uuid ?? b.id ?? "");
  if (!mode || !rule || !judgement || !start || !stageId || !/^[0-9a-f-]{36}$/i.test(uuid)) return null;
  const at = new Date(start * 1000).toISOString(), list = (l: Json): Json[] => (Array.isArray(l) ? l.filter((p) => p && typeof p === "object") : []);
  const ours = list(b.our_team_players), players = [
    ...ours.map((p) => player(p, "mine", yes(p.me), names)), ...list(b.their_team_players).map((p) => player(p, "other1", false, names)), ...list(b.third_team_players).map((p) => player(p, "other2", false, names)),
  ];
  // Sent without its players: my own line only.
  if (!players.some((p) => p.isSelf)) players.unshift(player({ ...b, name: b.user?.name ?? "", number: null }, "mine", true, names));
  const self = players.find((p) => p.isSelf)!, end = seconds(b.end_at), pct = (x: Json) => (int(x) == null ? null : Math.round(int(x)! * 100) / 10_000), outcome = judgement === "WIN" ? "win" : judgement === "LOSE" ? "loss" : "excluded";
  const turf = rule === "turf" || rule === "tricolor", rank = keyOf(b.rank_before).toUpperCase(), plus = int(b.rank_before_s_plus);
  return {
    accountId, key: `${at.slice(0, 19).replace(/[-:]/g, "")}_${uuid.toLowerCase()}`, lang: "en-US", playedAt: at, mode, rule, stageId, stageName: names.stageName(stageId), stageImage: null, judgement, outcome,
    knockout: yes(b.knockout) ? (outcome === "win" ? "win" : "loss") : null, durationSec: end && end > start ? end - start : 0, myScore: turf ? null : int(b.our_team_count), theirScore: turf ? null : int(b.their_team_count),
    myPaintRatio: turf ? pct(b.our_team_percent) : null, theirPaintRatio: turf ? pct(b.their_team_percent) : null, xpBefore: int(b.x_power_before), anarchyRank: rank ? `${rank}${rank === "S+" && plus != null ? plus : ""}` : null,
    anarchyPointsDelta: int(b.rank_exp_change), anarchyPower: int(b.bankara_power_after ?? b.bankara_power_before), seriesPower: null, set: null, seriesEnd: null,
    awards: list(b.medals).length ? list(b.medals).map((m) => ({ name: String(m.name ?? m.key ?? ""), gold: m.rank === "gold" })) : (Array.isArray(b.medals) ? b.medals : []).filter((m: Json) => typeof m === "string").map((name: string) => ({ name, gold: name.startsWith("#1") })),
    festPower: int(b.fest_power), replayCode: null, self, players,
  };
}
