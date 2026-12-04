import type { AppLang } from "./lang.ts";
export type Mode = "turf" | "anarchy_open" | "anarchy_series" | "x" | "challenge" | "private" | "fest";
export type Rule = "turf" | "zones" | "tower" | "rainmaker" | "clams" | "tricolor";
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
  myPaintRatio: number | null;
  xpBefore: number | null;
  anarchyRank: string | null;
  anarchyPointsDelta: number | null;
  anarchyPower: number | null;
  festPower: number | null;
  replayCode: string | null;
  self: NormalizedPlayer;
  players: NormalizedPlayer[];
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
  replayCode: string | null;
  mmr: number | null;
};
