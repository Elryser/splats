import type { AppLang } from "./lang.ts";
/** "other" (1.9.4): a mode or a rule the game got after this version. Kept apart, so that it falsifies no other. */
export type Mode = "turf" | "anarchy_open" | "anarchy_series" | "x" | "challenge" | "private" | "fest" | "other";
export type Rule = "turf" | "zones" | "tower" | "rainmaker" | "clams" | "tricolor" | "other";
/** SplatNet's names of the rules. */
export const GAME_RULES: Record<string, Rule> = { TURF_WAR: "turf", AREA: "zones", LOFT: "tower", GOAL: "rainmaker", CLAM: "clams", TRI_COLOR: "tricolor" };
export type Outcome = "win" | "loss" | "excluded";
export type Judgement = "WIN" | "LOSE" | "DEEMED_LOSE" | "EXEMPTED_LOSE" | "DRAW";

export const RANKED_RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];

export type Filters = {
  accountId: string;
  modes?: Mode[];
  rules?: Rule[];
  from?: string;
  to?: string;
  weaponId?: string;
  /** Only the matches with a replay code (1.3.7). */
  replayOnly?: boolean;
  /** One number of a page (1.9.4): its map, a weapon met in front, a weapon on one's side. */
  stageId?: string;
  enemyWeaponId?: string;
  allyWeaponId?: string;
};

export type Power = { key: string | null; name: string };
export type GearPiece = { key: string | null; name: string; brandId: string | null; main: Power; subs: Power[] };
/** bg and badges are image cache keys; text is "#rrggbb". */
export type Nameplate = { bg: string | null; text: string | null; badges: (string | null)[] };

export type NormalizedPlayer = {
  team: "mine" | "other1" | "other2";
  isSelf: boolean;
  uid: string | null;
  name: string;
  nameId: string | null;
  byname: string | null;
  weaponId: string;
  weaponName: string;
  subId: string | null;
  subName: string;
  specialId: string | null;
  specialName: string | null;
  kills: number | null;
  assists: number | null;
  deaths: number | null;
  specials: number | null;
  paint: number;
  gear: { head: GearPiece; clothes: GearPiece; shoes: GearPiece };
  nameplate: Nameplate | null;
  /** The crown of the X Ranking's top 500, as SplatNet marks it for this match (1.3.15). */
  crown: boolean;
};

export type NormalizedMatch = {
  accountId: string;
  key: string;
  /** Language SplatNet answered in when the match was fetched. */
  lang: AppLang;
  playedAt: string;
  mode: Mode;
  rule: Rule;
  stageId: string;
  stageName: string;
  stageImage: string | null;
  judgement: Judgement;
  outcome: Outcome;
  knockout: "win" | "loss" | null;
  durationSec: number;
  myScore: number | null;
  theirScore: number | null;
  /** Turf War: the share of the ground each team inked, 0 to 1 (they do not add up to 1). */
  myPaintRatio: number | null;
  theirPaintRatio: number | null;
  xpBefore: number | null;
  anarchyRank: string | null;
  anarchyPointsDelta: number | null;
  anarchyPower: number | null;
  /** Series Weapon Power of the weapon after this Anarchy Series match (SplatNet bankaraMatch.weaponPower). */
  seriesPower: number | null;
  /** Position in its X or Series set after this match; placement: an X placement match. */
  set: SetPosition | null;
  /** Series only: how its set stood when SplatNet sent it (1.3.8): on the closing match, the result. */
  seriesEnd: SeriesEnd | null;
  /** Medals of the match (1.3.7). */
  awards: Award[];
  festPower: number | null;
  replayCode: string | null;
  self: NormalizedPlayer;
  players: NormalizedPlayer[];
};

/** A medal of the match, as SplatNet names it in the language it was fetched in (1.3.7). */
export type Award = { name: string; gold: boolean };

export type SetPosition = { wins: number; losses: number; maxWins: number; maxLosses: number; placement: boolean };
/** An Anarchy Series as SplatNet tells it on its group: points earned (entry cost not included), promotion, rank after. */
export type SeriesEnd = {
  state: "INPROGRESS" | "SUCCEEDED" | "FAILED";
  promo: boolean;
  rankUp: boolean | null;
  rankAfter: string | null;
  points: number | null;
};

export type MatchRow = {
  key: string;
  playedAt: string;
  mode: Mode;
  rule: Rule;
  stageId: string;
  stageName: string;
  outcome: Outcome;
  judgement: Judgement;
  knockout: "win" | "loss" | null;
  durationSec: number;
  myScore: number | null;
  theirScore: number | null;
  myPaintRatio: number | null;
  theirPaintRatio: number | null;
  weaponId: string;
  weaponName: string;
  kills: number | null;
  assists: number | null;
  deaths: number | null;
  specials: number | null;
  paint: number;
  xpBefore: number | null;
  xpAfter: number | null;
  anarchyRank: string | null;
  /** Rank points of an Open match, as SplatNet gives them (null in the Series: only its total, on the group). */
  anarchyPointsDelta: number | null;
  /** Anarchy (Open) power after the match, from its details. */
  anarchyPower: number | null;
  replayCode: string | null;
  /** When SPLATS first saw the replay code (1.3.7); null for codes stored before. */
  replayAt: string | null;
  mmr: number | null;
  seriesPower: number | null;
  set: SetPosition | null;
  /** Series only: how its set stood when SplatNet sent it (1.3.8): on the closing match, the result. */
  seriesEnd: SeriesEnd | null;
  /** Up to 3 medals; empty for matches stored before 1.3.7 until the archive is read again. */
  awards: Award[];
};
