import type { AppLang } from "../lang.ts";
// Raw SplatNet 3 shapes, as produced by s3si.ts (vendor/s3si/src/types.ts @34cdc5f).
// Only the fields SPLATS reads are typed; the raw JSON keeps everything else and is archived as-is.

export type Image = { url?: string | { pathname: string }; width?: number; height?: number };

export type PlayerGear = {
  name: string;
  image?: Image;
  primaryGearPower: { name: string; image?: Image };
  additionalGearPowers: { name: string; image?: Image }[];
  brand?: { name: string; id: string };
};

export type PlayerWeapon = {
  id: string;
  name: string;
  image?: Image;
  subWeapon: { id: string; name: string; image?: Image };
  specialWeapon?: { id: string; name: string; image?: Image } | null;
};

export type VsPlayer = {
  id: string;
  nameId: string | null;
  name: string;
  isMyself: boolean;
  byname: string;
  weapon: PlayerWeapon;
  species: "INKLING" | "OCTOLING";
  result: { kill: number; death: number; assist: number; special: number; noroshiTry: null | number } | null;
  paint: number;
  crown: boolean;
  festDragonCert?: "NONE" | "DRAGON" | "DOUBLE_DRAGON";
  headGear: PlayerGear;
  clothingGear: PlayerGear;
  shoesGear: PlayerGear;
  nameplate?: unknown;
};

export type VsTeam = {
  order: number;
  judgement: string;
  players: VsPlayer[];
  color: { a: number; b: number; g: number; r: number };
  tricolorRole: null | "DEFENSE" | "ATTACK1" | "ATTACK2";
  festTeamName: null | string;
  result: null | { paintRatio: null | number; score: null | number; noroshi: null | number };
};

export type VsModeRaw = "REGULAR" | "BANKARA" | "PRIVATE" | "FEST" | "X_MATCH" | "LEAGUE";
export type VsRuleRaw = "TURF_WAR" | "AREA" | "LOFT" | "GOAL" | "CLAM" | "TRI_COLOR";
export type JudgementRaw = "LOSE" | "WIN" | "DEEMED_LOSE" | "EXEMPTED_LOSE" | "DRAW";

export type VsHistoryDetail = {
  id: string;
  vsRule: { name: string; id: string; rule: VsRuleRaw };
  vsMode: { id: string; mode: VsModeRaw };
  vsStage: { id: string; name: string; image?: Image };
  xMatch: null | { lastXPower: null | number };
  playedTime: string;
  bankaraMatch: {
    earnedUdemaePoint: null | number;
    mode: "OPEN" | "CHALLENGE";
    bankaraPower?: null | { power?: null | number };
    /** Series Weapon Power after the match (s3s: series_weapon_power_after). */
    weaponPower?: null | number;
  } | null;
  festMatch: {
    dragonMatchType: "NORMAL" | "DECUPLE" | "DRAGON" | "DOUBLE_DRAGON";
    contribution: number;
    myFestPower: number | null;
  } | null;
  leagueMatch: { leagueMatchEvent: { name: string; id: string } | null; myLeaguePower: number | null } | null;
  myTeam: VsTeam;
  otherTeams: VsTeam[];
  judgement: JudgementRaw;
  knockout: null | undefined | "NEITHER" | "WIN" | "LOSE";
  awards: { name: string; rank: string }[];
  duration: number;
};

export type BankaraMatchChallenge = {
  winCount: number;
  loseCount: number;
  maxWinCount: number;
  maxLoseCount: number;
  state: "FAILED" | "SUCCEEDED" | "INPROGRESS";
  isPromo: boolean;
  isUdemaeUp: boolean | null;
  udemaeAfter: string | null;
  earnedUdemaePoint: number | null;
};

export type XMatchMeasurement = {
  state: "COMPLETED" | "INPROGRESS";
  xPowerAfter: null | number;
  isInitial: boolean;
  winCount: number;
  loseCount: number;
  maxInitialBattleCount: number;
  maxWinCount: number;
  maxLoseCount: number;
  vsRule: { name: string; rule: string; id: string };
};

export type BattleListNode = {
  id: string;
  udemae?: string;
  judgement: JudgementRaw;
  bankaraMatch: null | { earnedUdemaePoint: null | number };
};

export type VsInfo = {
  type: "VsInfo";
  groupInfo: null | { bankaraMatchChallenge: null | BankaraMatchChallenge; xMatchMeasurement: null | XMatchMeasurement };
  listNode: null | BattleListNode;
  bankaraMatchChallenge: null | BankaraMatchChallenge;
  challengeProgress: null | { index: number; winCount: number; loseCount: number };
  rankState: null | unknown;
  rankBeforeState: null | unknown;
  detail: VsHistoryDetail;
};

import type { ProfileExtras, RankedRule, RawFriend, RawStageRecord, RawWeaponRecord, RawXRanking, XRankingSeasonInfo, XRegion } from "./records.ts";
export type { ProfileExtras, RankedRule, RawFriend, RawStageRecord, RawWeaponRecord, RawXRanking, XRankingSeasonInfo, XRegion };

export type XMax = { power: number | null; rank: number | null; season: string | null };
/** The player's own record (HistoryRecordQuery). Image fields hold SplatNet URLs. */
export type RawProfile = {
  name: string;
  nameId: string;
  byname?: string;
  level: number | null;
  iconUrl?: string | null;
  udemae?: string | null;
  udemaeMax?: string | null;
  /** Total wins, all modes (not the trophies: those are in extras). */
  winCountTotal?: number | null;
  /** Trophies, badges, Series Weapon Power, X ranks by season. */
  extras?: ProfileExtras;
  paintPointTotal?: number | null;
  gameStartTime?: string | null;
  xMax?: Partial<Record<"zones" | "tower" | "rainmaker" | "clams", XMax>>;
  frequentWeapons?: { id: string; name: string; img: string | null }[];
  nameplate?: { bg: string | null; text: string | null; badges: (string | null)[] } | null;
  /** Current-season X Power per rule (XBattleHistories summary); null = not measured this season. */
  xCurrent?: Partial<Record<"zones" | "tower" | "rainmaker" | "clams", number | null>>;
  /** X measurement (placement) in progress. */
  xMeasuring?: { rule: string; wins: number; losses: number; max: number } | null;
  /** X set in progress after placement (first to 3 wins or 3 losses). */
  xSet?: { rule: string; wins: number; losses: number; maxWins: number; maxLosses: number } | null;
  /** Anarchy Series in progress. */
  series?: { wins: number; losses: number; maxWins: number; maxLosses: number; promo: boolean } | null;
  /** Latest Anarchy (Open) power. */
  anarchyPower?: number | null;
};
/** A replay the player published. battleId and playedTime come from the replay's historyDetail and can be missing. */
export type RawReplay = { code: string; battleId: string | null; playedTime: string | null };

/** "busy" (1.9.3): nxapi or Nintendo's sign-in is out of order. The player's own sign-in is fine, and doing it again would fail. */
export type SourceErrorKind = "auth" | "network" | "busy" | "upstream" | "unknown";

export class SourceError extends Error {
  constructor(readonly kind: SourceErrorKind, message: string) {
    super(message);
    this.name = "SourceError";
  }
}

/** A failure that every other request would meet too: the sync stops there, instead of skipping what it was reading. */
export const stopsAll = (e: unknown): e is SourceError => e instanceof SourceError && (e.kind === "auth" || e.kind === "network" || e.kind === "busy");

/** Everything SPLATS needs from SplatNet 3. The real implementation lives in s3si_source.ts. */
export interface SplatnetSource {
  /** Language SplatNet answers in (names of stages, weapons, abilities…). */
  readonly lang: AppLang;
  setLang(lang: AppLang): void;
  getProfile(): Promise<RawProfile>;
  /** All battle lists, newest first. The same match may appear under several ids. */
  listBattleIds(): Promise<string[]>;
  /** The latest battles only (one light request), for the checks every minute while playing. */
  latestBattleIds?(): Promise<string[]>;
  fetchBattle(id: string): Promise<VsInfo>;
  /** Replays the player published from the in-game Terminal. */
  listReplays(): Promise<RawReplay[]>;
  /** Per-weapon records (stars, wins, paint, Series Weapon Power). */
  getWeaponRecords?(): Promise<RawWeaponRecord[]>;
  /** Nintendo's lifetime win rate per stage and rule. */
  getStageRecords?(): Promise<RawStageRecord[]>;
  /** The Nintendo account's friends and what they are playing (FriendListQuery). */
  getFriends?(): Promise<RawFriend[]>;
  /** One page (up to 100 players) of the current X Ranking of a division, for one rule. */
  /** One page (100 players) of a top 500; `seasonId` for a past season (default: the current one). */
  getXRanking?(region: XRegion, rule: RankedRule, page: number, seasonId?: string): Promise<RawXRanking>;
  /** The X Ranking seasons of a division, current first (1.3). */
  getXSeasons?(region: XRegion): Promise<(XRankingSeasonInfo & { current: boolean })[]>;
  /** The best player of each weapon in the current top 500 of a division and rule (1.3). */
  getWeaponTops?(region: XRegion, rule: RankedRule): Promise<RawXRanking>;
  /** Asks a query once and says what came back (its shape, or Nintendo's error), for the diagnostics log. */
  probe?(name: string, variables?: Record<string, unknown>): Promise<string>;
}
