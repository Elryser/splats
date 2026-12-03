import type { Judgement, Mode, NormalizedMatch, NormalizedPlayer, Outcome, Rule } from "../types.ts";
import type { PlayerGear, VsInfo, VsPlayer } from "./source.ts";
import { parseBattleId, playerUidFromId } from "./match_key.ts";

const RULES: Record<string, Rule> = {
  TURF_WAR: "turf",
  AREA: "zones",
  LOFT: "tower",
  GOAL: "rainmaker",
  CLAM: "clams",
  TRI_COLOR: "tricolor",
};

const warned = new Set<string>();
function warnOnce(kind: string, value: unknown, onWarn?: (m: string) => void) {
  const k = `${kind}:${value}`;
  if (warned.has(k)) return;
  warned.add(k);
  onWarn?.(`Unknown ${kind} "${value}"`);
}

export function modeOf(info: VsInfo, onWarn?: (m: string) => void): Mode {
  const d = info.detail;
  switch (d.vsMode?.mode) {
    case "REGULAR":
      return "turf";
    case "BANKARA":
      return d.bankaraMatch?.mode === "CHALLENGE" ? "anarchy_series" : "anarchy_open";
    case "X_MATCH":
      return "x";
    case "LEAGUE":
      return "challenge";
    case "PRIVATE":
      return "private";
    case "FEST":
      return "fest";
    default:
      warnOnce("mode", d.vsMode?.mode, onWarn);
      return "turf";
  }
}

export function ruleOf(info: VsInfo, onWarn?: (m: string) => void): Rule {
  const r = RULES[info.detail.vsRule?.rule as string];
  if (!r) warnOnce("rule", info.detail.vsRule?.rule, onWarn);
  return r ?? "turf";
}

export function outcomeOf(j: Judgement): Outcome {
  if (j === "WIN") return "win";
  if (j === "LOSE" || j === "DEEMED_LOSE") return "loss";
  return "excluded";
}

function gearNames(g: PlayerGear | undefined): string[] {
  if (!g) return [];
  return [g.primaryGearPower?.name, ...(g.additionalGearPowers ?? []).map((a) => a?.name)].filter(
    (x): x is string => typeof x === "string",
  );
}

function player(p: VsPlayer, team: NormalizedPlayer["team"]): NormalizedPlayer {
  const r = p.result;
  return {
    team,
    isSelf: p.isMyself === true,
    uid: p.id ? playerUidFromId(p.id) : null,
    name: p.name ?? "",
    nameId: p.nameId ?? null,
    weaponId: p.weapon?.id ?? "",
    weaponName: p.weapon?.name ?? "",
    subName: p.weapon?.subWeapon?.name ?? "",
    specialName: p.weapon?.specialWeapon?.name ?? null,
    kills: r ? r.kill - r.assist : null,
    assists: r ? r.assist : null,
    deaths: r ? r.death : null,
    specials: r ? r.special : null,
    paint: p.paint ?? 0,
    gear: { head: gearNames(p.headGear), clothes: gearNames(p.clothingGear), shoes: gearNames(p.shoesGear) },
  };
}

function imageUrl(img: unknown): string | null {
  const u = (img as { url?: unknown } | undefined)?.url;
  if (typeof u === "string") return u;
  if (u && typeof u === "object" && typeof (u as { pathname?: unknown }).pathname === "string") {
    return (u as { pathname: string }).pathname;
  }
  return null;
}

export function normalizeVs(info: VsInfo, accountId: string, onWarn?: (m: string) => void): NormalizedMatch {
  const d = info.detail;
  const { key } = parseBattleId(d.id);
  const teams: [NormalizedPlayer["team"], VsInfo["detail"]["myTeam"] | undefined][] = [
    ["mine", d.myTeam],
    ["other1", d.otherTeams?.[0]],
    ["other2", d.otherTeams?.[1]],
  ];
  const players = teams.flatMap(([name, t]) => (t?.players ?? []).map((p) => player(p, name)));
  const self = players.find((p) => p.isSelf);
  if (!self) throw new Error("Match has no player flagged isMyself");
  const ko = d.knockout === "WIN" ? "win" : d.knockout === "LOSE" ? "loss" : null;
  return {
    accountId,
    key,
    playedAt: new Date(d.playedTime).toISOString(),
    mode: modeOf(info, onWarn),
    rule: ruleOf(info, onWarn),
    stageId: d.vsStage?.id ?? "",
    stageName: d.vsStage?.name ?? "",
    stageImage: imageUrl(d.vsStage?.image),
    judgement: d.judgement,
    outcome: outcomeOf(d.judgement),
    knockout: ko,
    durationSec: d.duration ?? 0,
    myScore: d.myTeam?.result?.score ?? null,
    theirScore: d.otherTeams?.[0]?.result?.score ?? null,
    myPaintRatio: d.myTeam?.result?.paintRatio ?? null,
    xpBefore: d.xMatch?.lastXPower ?? null,
    anarchyRank: info.listNode?.udemae ?? null,
    anarchyPointsDelta: d.bankaraMatch?.earnedUdemaePoint ?? null,
    anarchyPower: d.bankaraMatch?.bankaraPower?.power ?? null,
    festPower: d.festMatch?.myFestPower ?? null,
    replayCode: null,
    self,
    players,
  };
}
