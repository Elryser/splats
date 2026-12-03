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

export type NormalizedPlayer = {
  team: "mine" | "other1" | "other2";
  isSelf: boolean;
  uid: string | null;
  name: string;
  nameId: string | null;
  weaponId: string;
  weaponName: string;
  subName: string;
  specialName: string | null;
  kills: number | null;
  assists: number | null;
  deaths: number | null;
  specials: number | null;
  paint: number;
  gear: { head: string[]; clothes: string[]; shoes: string[] };
};

export type NormalizedMatch = {
  accountId: string;
  key: string;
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
