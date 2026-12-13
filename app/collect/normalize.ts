import type { GearPiece, Judgement, Mode, Nameplate, NormalizedMatch, NormalizedPlayer, Outcome, Power, Rule, SeriesEnd, SetPosition } from "../types.ts";
import type { AppLang } from "../lang.ts";
import { imageHash } from "../lexicon/extract.ts";
import { imageKey } from "../images/cache.ts";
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

function powerOf(pw: { name?: string; image?: unknown } | null | undefined): Power {
  const u = imageUrl(pw?.image);
  return { key: u ? imageHash(u) : null, name: pw?.name ?? "" };
}

function gearOf(g: PlayerGear | undefined): GearPiece {
  // deno-lint-ignore no-explicit-any
  const a = g as any;
  const u = imageUrl(a?.originalImage) ?? imageUrl(a?.thumbnailImage) ?? imageUrl(a?.image);
  const b = imageUrl(a?.brand?.image);
  return {
    key: u ? imageHash(u) : null,
    name: g?.name ?? "",
    brandId: b ? imageHash(b) : null,
    main: powerOf(g?.primaryGearPower),
    subs: (g?.additionalGearPowers ?? []).map(powerOf),
  };
}

function hex(c: { r: number; g: number; b: number } | undefined): string | null {
  if (!c) return null;
  const h = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

type RawNameplate = {
  background?: { image?: unknown; textColor?: { r: number; g: number; b: number } };
  badges?: ({ image?: unknown } | null)[];
};

function nameplateOf(np: RawNameplate | undefined): Nameplate | null {
  if (!np) return null;
  const key = (img: unknown) => {
    const u = imageUrl(img);
    return u ? imageKey(u) : null;
  };
  return {
    bg: key(np.background?.image),
    text: hex(np.background?.textColor),
    badges: [0, 1, 2].map((i) => (np.badges?.[i] ? key(np.badges[i]!.image) : null)),
  };
}

function player(p: VsPlayer, team: NormalizedPlayer["team"]): NormalizedPlayer {
  const r = p.result;
  return {
    team,
    isSelf: p.isMyself === true,
    uid: p.id ? playerUidFromId(p.id) : null,
    name: p.name ?? "",
    nameId: p.nameId ?? null,
    byname: p.byname ?? null,
    weaponId: p.weapon?.id ?? "",
    weaponName: p.weapon?.name ?? "",
    subId: p.weapon?.subWeapon?.id ?? null,
    subName: p.weapon?.subWeapon?.name ?? "",
    specialId: p.weapon?.specialWeapon?.id ?? null,
    specialName: p.weapon?.specialWeapon?.name ?? null,
    kills: r ? r.kill - r.assist : null,
    assists: r ? r.assist : null,
    deaths: r ? r.death : null,
    specials: r ? r.special : null,
    paint: p.paint ?? 0,
    gear: { head: gearOf(p.headGear), clothes: gearOf(p.clothingGear), shoes: gearOf(p.shoesGear) },
    nameplate: nameplateOf((p as { nameplate?: RawNameplate }).nameplate),
    crown: p.crown === true,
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

/**
 * Wins and losses of the X or Series set after this match: s3si's challengeProgress (the group's counts minus the
 * newer matches), with the set's limits from the history group (X 3/3, Series 5/3).
 */
/** The Series group as SplatNet sent it with this match (s3si.ts reads the same fields); null outside the Series. */
function seriesEnd(info: VsInfo): SeriesEnd | null {
  if (info.detail.bankaraMatch?.mode !== "CHALLENGE") return null;
  const g = info.groupInfo?.bankaraMatchChallenge ?? info.bankaraMatchChallenge ?? null;
  if (!g || !["INPROGRESS", "SUCCEEDED", "FAILED"].includes(g.state)) return null;
  return {
    state: g.state,
    promo: g.isPromo === true,
    rankUp: typeof g.isUdemaeUp === "boolean" ? g.isUdemaeUp : null,
    rankAfter: typeof g.udemaeAfter === "string" && g.udemaeAfter ? g.udemaeAfter : null,
    points: Number.isFinite(g.earnedUdemaePoint) ? g.earnedUdemaePoint : null,
  };
}

function setPosition(info: VsInfo): SetPosition | null {
  const p = info.challengeProgress;
  const g = info.groupInfo?.bankaraMatchChallenge ?? info.groupInfo?.xMatchMeasurement ?? info.bankaraMatchChallenge ?? null;
  if (!p || !g || !Number.isFinite(p.winCount) || !Number.isFinite(p.loseCount)) return null;
  const x = info.groupInfo?.xMatchMeasurement ?? null;
  return {
    wins: p.winCount,
    losses: p.loseCount,
    maxWins: g.maxWinCount ?? (x ? 3 : 5),
    maxLosses: g.maxLoseCount ?? 3,
    placement: x?.isInitial === true,
  };
}

export function normalizeVs(
  info: VsInfo,
  accountId: string,
  onWarn?: (m: string) => void,
  lang: AppLang = "en-US",
): NormalizedMatch {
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
    lang,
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
    seriesPower: typeof d.bankaraMatch?.weaponPower === "number" ? d.bankaraMatch.weaponPower : null,
    set: setPosition(info),
    seriesEnd: seriesEnd(info),
    awards: (d.awards ?? []).filter((a) => typeof a?.name === "string").map((a) => ({ name: a.name, gold: a.rank === "GOLD" })),
    festPower: d.festMatch?.myFestPower ?? null,
    replayCode: null,
    self,
    players,
  };
}
