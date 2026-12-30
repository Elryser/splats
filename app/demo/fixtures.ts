// Deterministic, realistic SplatNet 3 data for tests and --demo mode.
// Shapes follow app/collect/source.ts (copied from s3si.ts types).
import { demoBadgeTable, demoOwned } from "./badges.ts";
import type { RawFriend, RawStageRecord, RawWeaponRecord, RawXRanking, RankedRule, XRegion } from "../collect/records.ts";
import type {

  JudgementRaw,
  PlayerGear,
  RawProfile,
  RawReplay,
  VsHistoryDetail,
  VsInfo,
  VsModeRaw,
  VsPlayer,
  VsRuleRaw,
  VsTeam,
  XMatchMeasurement,
  BankaraMatchChallenge,
} from "../collect/source.ts";
/** The demo player's Anarchy rank in its match lists and Series results. */
const DEMO_RANK = "S+42";

export type ListName = "latest" | "regular" | "bankara" | "x" | "event" | "private";
export type FixtureSet = {
  battles: Map<string, VsInfo>;
  lists: Record<ListName, string[]>;
  profile: RawProfile;
  replays: RawReplay[];
  weaponRecords: RawWeaponRecord[];
  stageRecords: RawStageRecord[];
  /** The account's friend list (FriendListQuery), optional in hand-made fixtures. */
  friends?: RawFriend[];
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SELF_UID = "a5ga4fxbbp4e7nqk3f3n";

export const STAGES: [number, string][] = [
  [1, "Scorch Gorge"], [2, "Eeltail Alley"], [3, "Hagglefish Market"], [4, "Undertow Spillway"],
  [6, "Mincemeat Metalworks"], [10, "Hammerhead Bridge"], [11, "Museum d'Alfonsino"], [12, "Mahi-Mahi Resort"],
  [13, "Inkblot Art Academy"], [14, "Sturgeon Shipyard"], [15, "MakoMart"], [16, "Wahoo World"],
  [9, "Flounder Heights"], [7, "Brinewater Springs"], [18, "Manta Maria"], [5, "Um'ami Ruins"],
  [17, "Humpback Pump Track"], [19, "Crableg Capital"], [20, "Shipshape Cargo Co."], [21, "Robo ROM-en"],
  [22, "Bluefin Depot"], [23, "Marlin Airport"], [24, "Lemuria Hub"], [8, "Barnacle & Dime"], [26, "Urchin Underpass"],
];

// [id, name, sub, special]
/** The demo's weapon stars: the main weapon at 10, the others from 5 down to none. */
const demoStars = (i: number) => (i === 0 ? 10 : Math.max(0, 5 - (i % 6)));
export const WEAPONS: [number, string, string, string][] = [
  [50, ".52 Gal", "Splash Wall", "Killer Wail 5.1"],
  [40, "Splattershot", "Suction Bomb", "Trizooka"],
  [10, "Splattershot Jr.", "Splat Bomb", "Big Bubbler"],
  [70, "Splattershot Pro", "Angle Shooter", "Crab Tank"],
  [80, ".96 Gal", "Sprinkler", "Ink Vac"],
  [90, "Jet Squelcher", "Toxic Mist", "Ink Storm"],
  [210, "Range Blaster", "Suction Bomb", "Wave Breaker"],
  [250, "Rapid Blaster Pro", "Toxic Mist", "Ink Vac"],
  [1010, "Splat Roller", "Curling Bomb", "Big Bubbler"],
  [1020, "Dynamo Roller", "Sprinkler", "Tacticooler"],
  [1110, "Inkbrush", "Splat Bomb", "Killer Wail 5.1"],
  [2010, "Splat Charger", "Splat Bomb", "Ink Vac"],
  [2030, "E-liter 4K", "Ink Mine", "Wave Breaker"],
  [3010, "Tri-Slosher", "Toxic Mist", "Inkjet"],
  [3040, "Bloblobber", "Sprinkler", "Ink Storm"],
  [4020, "Heavy Splatling", "Sprinkler", "Wave Breaker"],
  [4030, "Hydra Splatling", "Autobomb", "Booyah Bomb"],
  [5010, "Splat Dualies", "Suction Bomb", "Crab Tank"],
  [5030, "Dark Tetra Dualies", "Autobomb", "Reefslider"],
  [6000, "Splat Brella", "Sprinkler", "Triple Inkstrike"],
  [7010, "Tri-Stringer", "Toxic Mist", "Killer Wail 5.1"],
  [8000, "Splatana Stamper", "Burst Bomb", "Zipcaster"],
  [100, "Splattershot Nova", "Point Sensor", "Killer Wail 5.1"],
];

/** The game's Range and family of the demo's weapons (from its weapon table), for the composition analysis. */
export const DEMO_WEAPON_INFO: Record<number, { range: number; family: string }> = {
  50: { range: 13.3, family: "Shooter" }, 40: { range: 12.9, family: "Shooter" },
  10: { range: 11.3, family: "Shooter" }, 70: { range: 17.0, family: "Shooter" },
  80: { range: 18.0, family: "Shooter" }, 90: { range: 22.5, family: "Shooter" },
  210: { range: 13.3, family: "Blaster" }, 250: { range: 19.2, family: "Blaster" },
  1010: { range: 11.8, family: "Roller" }, 1020: { range: 18.5, family: "Roller" },
  1110: { range: 10.5, family: "Brush" }, 2010: { range: 26.0, family: "Charger" },
  2030: { range: 31.0, family: "Charger" }, 3010: { range: 11.0, family: "Slosher" },
  3040: { range: 20.7, family: "Slosher" }, 4020: { range: 24.5, family: "Spinner" },
  4030: { range: 24.5, family: "Spinner" }, 5010: { range: 12.5, family: "Maneuver" },
  5030: { range: 17.0, family: "Maneuver" }, 6000: { range: 12.5, family: "Shelter" },
  7010: { range: 25.0, family: "Stringer" }, 8000: { range: 16.5, family: "Saber" },
  100: { range: 16.0, family: "Shooter" },
};

const ABILITIES = [
  "Ink Saver (Main)", "Ink Saver (Sub)", "Ink Recovery Up", "Run Speed Up", "Swim Speed Up",
  "Special Charge Up", "Special Saver", "Special Power Up", "Quick Respawn", "Quick Super Jump",
  "Sub Power Up", "Ink Resistance Up", "Sub Resistance Up", "Intensify Action",
];
/** The demo account's builds (1.3.20): a usual one, a stretch on another, a variant one sub apart, and a trial at the end. */
const BUILDS: [string, string[]][][] = [
  [["Opening Gambit", ["Special Charge Up", "Special Charge Up", "Special Charge Up"]], ["Special Charge Up", ["Swim Speed Up", "Swim Speed Up", "Ink Saver (Main)"]], ["Stealth Jump", ["Special Charge Up", "Quick Super Jump", "Swim Speed Up"]]],
  [["Opening Gambit", ["Swim Speed Up", "Swim Speed Up", "Swim Speed Up"]], ["Swim Speed Up", ["Special Charge Up", "Special Charge Up", "Ink Saver (Main)"]], ["Stealth Jump", ["Special Charge Up", "Quick Super Jump", "Ink Resistance Up"]]],
  [["Opening Gambit", ["Special Charge Up", "Special Charge Up", "Swim Speed Up"]], ["Special Charge Up", ["Swim Speed Up", "Swim Speed Up", "Ink Saver (Main)"]], ["Stealth Jump", ["Special Charge Up", "Quick Super Jump", "Swim Speed Up"]]],
  [["Opening Gambit", ["Special Charge Up", "Special Charge Up", "Special Charge Up"]], ["Ink Resistance Up", ["Swim Speed Up", "Swim Speed Up", "Ink Saver (Main)"]], ["Stealth Jump", ["Special Charge Up", "Quick Super Jump", "Ink Resistance Up"]]],
];
function selfGear(i: number): { headGear: PlayerGear; clothingGear: PlayerGear; shoesGear: PlayerGear } {
  const b = BUILDS[i >= 248 ? 3 : (i >= 90 && i < 120) || (i >= 175 && i < 210) ? 1 : i >= 150 && i < 165 ? 2 : 0];
  const g = ([main, subs]: [string, string[]]): PlayerGear => ({ name: "Gear", primaryGearPower: { name: main }, additionalGearPowers: subs.map((name) => ({ name })) });
  return { headGear: g(b[0]), clothingGear: g(b[1]), shoesGear: g(b[2]) };
}
const MAINS_HEAD = ["Opening Gambit", "Last-Ditch Effort", "Tenacity", "Comeback"];
const MAINS_SHOES = ["Stealth Jump", "Object Shredder", "Drop Roller"];
const MAINS_CLOTHES = ["Ninja Squid", "Haunt", "Thermal Ink", "Respawn Punisher"];
const NAMES = [
  "Kaito", "Mira", "Nox", "Yuzu", "Bloop", "Rin", "Sora", "Taro", "Lumi", "Pika", "Zed", "Hana", "Kiri", "Moko",
  "Vex", "Ume", "Rei", "Tako", "Juno", "Ika", "Sumi", "Nagi", "Ryo", "Aki", "Momo", "Kuro", "Shiro", "Fuyu",
];

/**
 * Medals as SplatNet names them in English, from the match number (not the random stream, so the rest of the
 * demo stays as it was): the first splat about one match in five, an objective medal about one ranked match in
 * four, the top splatter now and then.
 */
function demoAwards(i: number, rule: VsRuleRaw): { name: string; rank: string }[] {
  const roll = (salt: number) => ((i * 2654435761 + salt * 40503) >>> 0) % 100;
  const out: { name: string; rank: string }[] = [];
  if (roll(1) < 22) out.push({ name: "First Splat!", rank: "GOLD" });
  const objective = ({ AREA: "#1 Splat Zone Guard", LOFT: "#1 Score Booster", CLAM: "#1 Score Booster", GOAL: "#1 Rainmaker Carrier" } as Record<string, string>)[rule];
  if (objective && roll(2) < 26) out.push({ name: objective, rank: "GOLD" });
  if (roll(3) < 35) out.push({ name: "#1 Enemy Splatter", rank: "GOLD" });
  return out;
}

/** Medal names of the demo, as the game text gives them (it runs offline, so no datamine). */
export const DEMO_AWARD_NAMES: Record<string, Record<string, string>> = {
  "en-US": {
    FirstSplat: "First Splat!", Kill: "#1 Enemy Splatter", GachiareaFrontHold: "#1 Splat Zone Guard",
    GachiyaguraInvasion: "#1 Score Booster", GachiasariInvasion: "#1 Score Booster", GachihokoInvasion: "#1 Score Booster",
    GachihokoHold: "#1 Rainmaker Carrier",
  },
  "fr-FR": {
    FirstSplat: "Prix de la 1re victime", Kill: "№ 1 pour liquider", GachiareaFrontHold: "№ 1 en Défense de zone",
    GachiyaguraInvasion: "№ 1 en progression", GachiasariInvasion: "№ 1 en progression", GachihokoInvasion: "№ 1 en progression",
    GachihokoHold: "№ 1 en transport de Bazookarpe",
  },
};

const RANKED: [VsRuleRaw, string][] = [["AREA", "Splat Zones"], ["LOFT", "Tower Control"], ["GOAL", "Rainmaker"], ["CLAM", "Clam Blitz"]];

function pad(n: number, w = 2) {
  return String(n).padStart(w, "0");
}
function stamp(d: Date) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

/**
 * Demo players wearing the top 500 crown (1.3.15), met now and then in X and Anarchy: where the demo's X Ranking
 * lists them (Hibiki: in no list, as after a change of name). Fixed ids, so the demo's random draws stay the same.
 */
const DEMO_CROWNS: { name: string; nameId: string; uid: string; every: number; at: number; k: number; ranks: [XRegion, RankedRule, number][]; ex?: [XRegion, RankedRule, number, number[]][] }[] = [
  { name: "Oboro", nameId: "7310", uid: "crownoboro00000000a1", every: 11, at: 3, k: 6, ranks: [["PACIFIC", "zones", 37], ["PACIFIC", "tower", 120]] },
  { name: "Kazu", nameId: "2048", uid: "crownkazu000000000a2", every: 13, at: 5, k: 2, ranks: [["ATLANTIC", "rainmaker", 214]] },
  { name: "Nami", nameId: "5521", uid: "crownnami000000000a3", every: 17, at: 8, k: 5, ranks: [["PACIFIC", "clams", 4]] },
  { name: "Hibiki", nameId: "6408", uid: "crownhibiki0000000a4", every: 19, at: 1, k: 7, ranks: [] },
  // 1.9.9: only in the past seasons' lists (`ex`: division, rule, rank, seasons); one had another name then.
  { name: "Ren", nameId: "4417", uid: "crownren0000000000a5", every: 11, at: 3, k: 4, ranks: [], ex: [["PACIFIC", "tower", 8, [11, 9]], ["PACIFIC", "zones", 90, [10]]] },
  { name: "Sachi", nameId: "3902", uid: "crownsachi00000000a6", every: 11, at: 3, k: 1, ranks: [], ex: [["ATLANTIC", "clams", 310, [10]]] },
];

/** Demo scrims: 15 private battles = BO5 3-2 against team A, BO3 2-1 against team B, BO7 4-3 against team A. */
const PRIVATE_AT = 210; // clear of the special cases (exempted and deemed losses, disconnections)
const SCRIM_RESULTS = "WLWLW" + "LWW" + "WLLWWLW";
/** Pool index of player k (1-3 your team, 4-7 the other team) in scrim match p. A sub joins for the last 4. */
function scrimPlayer(p: number, k: number): number {
  if (k <= 3) return k === 3 && p >= 11 ? 3 : k - 1; // allies: pool 0, 1, 2 (pool 3 subs in)
  const teamB = p >= 5 && p < 8;
  return (teamB ? 8 : 4) + (k - 4); // team A: pool 4-7, team B: pool 8-11
}

export const DEFAULT_START = Date.UTC(2026, 9, 19, 18, 0, 0); // 2026-10-19 18:00Z
const DUO_DEMO_FROM = Date.UTC(2026, 11, 1);

export function generateFixtures(seed = 42, startAt = DEFAULT_START): FixtureSet {
  const rnd = mulberry32(seed);
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const uuid = () =>
    "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = Math.floor(rnd() * 16);
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  const uidOf = () => Array.from({ length: 20 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[int(0, 35)]).join("");
  const pool = NAMES.map((n) => ({ name: n, nameId: String(int(1000, 9999)), uid: uidOf() }));

  // Plan of the 260 matches, oldest first.
  type Slot = { mode: VsModeRaw; sub?: "OPEN" | "CHALLENGE"; rule: [VsRuleRaw, string] };
  const slots: Slot[] = [];
  for (let i = 0; i < 140; i++) slots.push({ mode: "X_MATCH", rule: RANKED[Math.floor(i / 7) % 4] });
  for (let i = 0; i < 50; i++) slots.push({ mode: "BANKARA", sub: "OPEN", rule: RANKED[(i * 3) % 4] });
  for (let i = 0; i < 20; i++) slots.push({ mode: "BANKARA", sub: "CHALLENGE", rule: RANKED[(i + 1) % 4] });
  for (let i = 0; i < 30; i++) slots.push({ mode: "REGULAR", rule: ["TURF_WAR", "Turf War"] });
  for (let i = 0; i < 15; i++) slots.push({ mode: "PRIVATE", rule: RANKED[i % 4] });
  for (let i = 0; i < 5; i++) slots.push({ mode: "FEST", rule: ["TRI_COLOR", "Tricolor Turf War"] });
  // Interleave deterministically.
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  // Private battles come as one evening of scrims (captain mode): moved into one block.
  const privates = slots.filter((s) => s.mode === "PRIVATE");
  const others = slots.filter((s) => s.mode !== "PRIVATE");
  slots.length = 0;
  slots.push(...others.slice(0, PRIVATE_AT), ...privates, ...others.slice(PRIVATE_AT));

  const start = startAt;
  const xp: Record<string, number> = { AREA: 2010, LOFT: 1960, GOAL: 1935, CLAM: 2040 };
  let anarchyPts = 120;
  const battles = new Map<string, VsInfo>();
  const lists: Record<ListName, string[]> = { latest: [], regular: [], bankara: [], x: [], event: [], private: [] };
  /** X sets (placement: the first zones group, 5 matches; then first to 3 wins or 3 losses) and Series sets (5/3). */
  const xGroups: { rule: VsRuleRaw; ids: string[]; w: number; l: number }[] = [];
  const seriesSets: { ids: string[]; w: number; l: number }[] = [];
  let seriesPower = 1850;

  let t = start;
  slots.forEach((slot, i) => {
    const p = slot.mode === "PRIVATE" ? i - PRIVATE_AT : -1; // index in the scrim evening
    // Sessions: ~6 matches per evening, spaced ~7 minutes, one session per day; scrims stay on one evening.
    if (i > 0 && i % 6 === 0 && p <= 0) t += 24 * 3600 * 1000 - 6 * 7 * 60 * 1000 + int(-3600, 3600) * 1000;
    else if (i > 0) t += int(380, 480) * 1000;
    const when = new Date(t);
    const ts = stamp(when);
    const u = uuid();
    const listName = slot.mode === "X_MATCH" ? "XMATCH" : slot.mode === "BANKARA" ? "BANKARA" : slot.mode === "PRIVATE" ? "PRIVATE" : slot.mode === "FEST" ? "REGULAR" : "REGULAR";
    const id = btoa(`VsHistoryDetail-u-${SELF_UID}:${listName}:${ts}_${u}`);

    let judgement: JudgementRaw = rnd() < 0.55 ? "WIN" : "LOSE";
    if (p >= 0) judgement = SCRIM_RESULTS[p] === "W" ? "WIN" : "LOSE";
    if (i === 30 || i === 120) judgement = "EXEMPTED_LOSE";
    if (i === 45 || i === 200) judgement = "DEEMED_LOSE";
    if (slot.mode === "REGULAR" && slots.slice(0, i).filter((s) => s.mode === "REGULAR").length === 3) judgement = "DRAW";
    const won = judgement === "WIN";
    const ranked = slot.rule[0] !== "TURF_WAR" && slot.rule[0] !== "TRI_COLOR";
    const ko = ranked && judgement !== "DRAW" && rnd() < 0.3;
    let duration = ko ? int(110, 280) : 300 + (ranked ? int(0, 40) : 0);
    if (i === 77) duration = 40;

    const gear = (mains: string[]): PlayerGear => ({
      name: "Gear",
      primaryGearPower: { name: pick(mains.concat(ABILITIES)) },
      additionalGearPowers: [pick(ABILITIES), pick(ABILITIES), pick(ABILITIES)].map((name) => ({ name })),
    });
    const mkPlayer = (isSelf: boolean, k: number): VsPlayer => {
      const drawn = isSelf ? WEAPONS[0] : pick(WEAPONS.slice(1));
      // 1.3.24: an evening on the Splattershot Pro now and then (Builds: weapon vs weapon), drawing nothing more.
      const own = isSelf && slot.mode !== "PRIVATE" && i % 10 === 3 ? WEAPONS[3] : drawn;
      // Some other players carry the demo's weapon (Builds: "the other players of your weapon"), without
      // drawing anything more from the random stream.
      const w = !isSelf && (i + k) % 9 === 0 ? WEAPONS[0] : own;
      // Since the X duo trial, on even days the demo account queues X with Kaito (a friend in the demo).
      const duo = slot.mode === "X_MATCH" && k === 1 && t >= DUO_DEMO_FROM && new Date(t).getUTCDate() % 2 === 0;
      const crowned = (slot.mode === "X_MATCH" || slot.mode === "BANKARA") && !isSelf
        ? DEMO_CROWNS.find((c) => i % c.every === c.at && k === c.k)
        : undefined;
      const who = isSelf
        ? { name: "Demo", nameId: "0000", uid: SELF_UID }
        : crowned
        ? crowned
        : p >= 0
        ? pool[scrimPlayer(p, k)]
        : duo
        ? pool[0]
        : pool[(i * 7 + k * 3) % pool.length];
      const kills = int(0, 12), assists = int(0, 6);
      return {
        id: btoa(`VsPlayer-u-${SELF_UID}:${listName}:${ts}_${u}:u-${who.uid}`),
        nameId: who.nameId,
        name: who.name,
        isMyself: isSelf,
        byname: "Fresh Squid",
        weapon: {
          id: btoa(`Weapon-${w[0]}`),
          name: w[1],
          subWeapon: { id: btoa(`SubWeapon-${w[2]}`), name: w[2] }, // one id per sub, like SplatNet
          specialWeapon: { id: btoa(`SpecialWeapon-${w[3]}`), name: w[3] },
        },
        species: rnd() < 0.5 ? "INKLING" : "OCTOLING",
        result: { kill: kills + assists, death: int(1, 10), assist: assists, special: int(0, 5), noroshiTry: null },
        paint: int(400, 1400),
        crown: !!crowned && !crowned.ex,
        ...(() => {
          const head = gear(MAINS_HEAD), clothing = gear(MAINS_CLOTHES), shoes = gear(MAINS_SHOES);
          return isSelf ? selfGear(i) : { headGear: head, clothingGear: clothing, shoesGear: shoes };
        })(),
      };
    };
    const scoreMine = ranked ? (ko ? (won ? 100 : int(0, 60)) : int(20, 99)) : null;
    const scoreTheirs = ranked ? (ko ? (won ? int(0, 60) : 100) : (won ? int(0, (scoreMine ?? 50) - 1) : int((scoreMine ?? 50) + 1, 99))) : null;
    // The winner's share of the ground, then the other's: never 100 % together, now and then very close.
    const ground = (first: boolean) => Math.round((first ? 0.46 + ((i * 37) % 97) / 700 : 0.46 - ((i * 53) % 89) / 900 - 0.002) * 10_000) / 10_000;
    const team = (order: number, players: VsPlayer[], mine: boolean, role: VsTeam["tricolorRole"], score: number | null): VsTeam => ({
      order,
      judgement: mine ? judgement : (won ? "LOSE" : "WIN"),
      players,
      color: { a: 1, r: rnd(), g: rnd(), b: rnd() },
      tricolorRole: role,
      festTeamName: null,
      result: { paintRatio: ranked ? null : ground(mine === won), score, noroshi: null },
    });
    const isTri = slot.rule[0] === "TRI_COLOR";
    const mine = [mkPlayer(true, 0), mkPlayer(false, 1), mkPlayer(false, 2), mkPlayer(false, 3)];
    const others = isTri
      ? [team(2, [mkPlayer(false, 4), mkPlayer(false, 5)], false, "ATTACK1", null), team(3, [mkPlayer(false, 6), mkPlayer(false, 7)], false, "ATTACK2", null)]
      : [team(2, [mkPlayer(false, 4), mkPlayer(false, 5), mkPlayer(false, 6), mkPlayer(false, 7)], false, null, scoreTheirs)];
    if (i === 150) mine[2].result = null; // disconnected teammate

    let xBefore: number | null = null;
    if (slot.mode === "X_MATCH") {
      xBefore = Math.round(xp[slot.rule[0]] * 10) / 10;
      xp[slot.rule[0]] += won ? int(6, 16) : -int(6, 16);
    }
    if (slot.mode === "BANKARA") anarchyPts += won ? 8 : -4;

    const detail: VsHistoryDetail = {
      id,
      vsRule: { name: slot.rule[1], id: btoa(`VsRule-${slot.rule[0]}`), rule: slot.rule[0] },
      vsMode: { id: btoa(`VsMode-${slot.mode}`), mode: slot.mode },
      vsStage: (() => {
        const s = STAGES[int(0, 11)];
        return { id: btoa(`VsStage-${s[0]}`), name: s[1] };
      })(),
      xMatch: slot.mode === "X_MATCH" ? (i === 99 ? null : { lastXPower: xBefore }) : null,
      playedTime: when.toISOString().replace(/\.\d{3}Z$/, "Z"),
      bankaraMatch: slot.mode === "BANKARA"
        ? {
          earnedUdemaePoint: won ? 8 : -4,
          mode: slot.sub!,
          bankaraPower: slot.sub === "OPEN" ? { power: 1900 + int(-30, 30) + 0.4 } : null,
          weaponPower: slot.sub === "CHALLENGE" ? (seriesPower = Math.round((seriesPower + (won ? 6.3 : -5.1)) * 10) / 10) : null,
        }
        : null,
      festMatch: slot.mode === "FEST" ? { dragonMatchType: "NORMAL", contribution: int(10, 40), myFestPower: null } : null,
      leagueMatch: null,
      myTeam: team(1, mine, true, isTri ? "DEFENSE" : null, scoreMine),
      otherTeams: others,
      judgement,
      knockout: ranked ? (ko ? (won ? "WIN" : "LOSE") : "NEITHER") : null,
      awards: demoAwards(i, slot.rule[0]),
      duration,
    };

    const info: VsInfo = {
      type: "VsInfo",
      groupInfo: null,
      listNode: slot.mode === "BANKARA"
        ? { id, udemae: DEMO_RANK, judgement, bankaraMatch: { earnedUdemaePoint: won ? 8 : -4 } }
        : null,
      bankaraMatchChallenge: null,
      challengeProgress: null,
      rankState: null,
      rankBeforeState: null,
      detail,
    };
    battles.set(id, info);
    if (slot.mode === "X_MATCH") {
      lists.x.push(id);
      const open = (g: typeof xGroups[number]) =>
        g.rule === slot.rule[0] && (xGroups.indexOf(g) === 0 ? g.ids.length < 5 : g.w < 3 && g.l < 3);
      let g = xGroups.find(open);
      if (!g) xGroups.push(g = { rule: slot.rule[0], ids: [], w: 0, l: 0 });
      g.ids.push(id);
      if (won) g.w++;
      else g.l++;
      info.challengeProgress = { index: 0, winCount: g.w, loseCount: g.l };
    } else if (slot.mode === "BANKARA") {
      lists.bankara.push(id);
      if (slot.sub === "CHALLENGE") {
        let s = seriesSets.at(-1);
        if (!s || s.w === 5 || s.l === 3) seriesSets.push(s = { ids: [], w: 0, l: 0 });
        s.ids.push(id);
        if (won) s.w++;
        else s.l++;
        info.challengeProgress = { index: 0, winCount: s.w, loseCount: s.l };
      }
    }
    else if (slot.mode === "PRIVATE") lists.private.push(id);
    else lists.regular.push(id);
  });

  // X measurement groups (5 matches each). The very first group of zones is an initial, in-progress one.
  xGroups.forEach((g, gi) => {
    const last = battles.get(g.ids[g.ids.length - 1])!;
    const initial = gi === 0;
    const m: XMatchMeasurement = {
      state: initial ? "INPROGRESS" : "COMPLETED",
      xPowerAfter: initial ? null : Math.round(((last.detail.xMatch?.lastXPower ?? 2000) + (last.detail.judgement === "WIN" ? 9.6 : -9.6)) * 10) / 10,
      isInitial: initial,
      winCount: g.w,
      loseCount: g.l,
      maxInitialBattleCount: 5,
      maxWinCount: 3,
      maxLoseCount: 3,
      vsRule: { name: last.detail.vsRule.name, rule: last.detail.vsRule.rule, id: last.detail.vsRule.id },
    };
    for (const id of g.ids) battles.get(id)!.groupInfo = { bankaraMatchChallenge: null, xMatchMeasurement: m };
  });
  seriesSets.forEach((s, si) => {
    const c: BankaraMatchChallenge = {
      winCount: s.w, loseCount: s.l, maxWinCount: 5, maxLoseCount: 3,
      state: si === seriesSets.length - 1 && s.w < 5 && s.l < 3 ? "INPROGRESS" : s.w === 5 ? "SUCCEEDED" : "FAILED",
      isPromo: false, isUdemaeUp: null, udemaeAfter: null, earnedUdemaePoint: null,
    };
    // Fictitious points, so the demo's Series history reads like a real one.
    if (c.state !== "INPROGRESS") {
      c.isUdemaeUp = false;
      c.udemaeAfter = DEMO_RANK;
      c.earnedUdemaePoint = c.state === "SUCCEEDED" ? 200 + 40 * (3 - s.l) : 10 * s.w;
    }
    for (const id of s.ids) {
      const b = battles.get(id)!;
      b.groupInfo = { bankaraMatchChallenge: c, xMatchMeasurement: null };
      b.bankaraMatchChallenge = c;
    }
  });

  // Newest first, like SplatNet. "latest" re-lists the 50 newest matches under RECENT ids.
  for (const k of Object.keys(lists) as ListName[]) lists[k].reverse();
  const all = [...battles.keys()].sort((a, b) => (atob(b).split(":")[2] < atob(a).split(":")[2] ? -1 : 1));
  lists.latest = all.slice(0, 50).map((id) => btoa(atob(id).replace(/:(XMATCH|BANKARA|PRIVATE|REGULAR):/, ":RECENT:")));

  const xIds = lists.x;
  const replays: RawReplay[] = [
    { code: "RK3P7Y2MQX9D4F1A", battleId: xIds[0], playedTime: null },
    { code: "RN8T2KQ4WV7C5H2B", battleId: xIds[3], playedTime: null },
  ];
  const profile: RawProfile = {
    name: "Demo", nameId: "0000", byname: "Fresh Squid", level: 600,
    udemae: "S+12", udemaeMax: "S+25", winCountTotal: 3120, paintPointTotal: 2_480_310, gameStartTime: "2022-09-09T10:00:00Z",
    xMax: {
      zones: { power: 2712.3, rank: null, season: "Drizzle Season 2026" },
      tower: { power: 2655.8, rank: null, season: "Chill Season 2025" },
      rainmaker: { power: 2590.1, rank: null, season: "Fresh Season 2026" },
      clams: { power: 2534.6, rank: null, season: "Sizzle Season 2026" },
    },
    frequentWeapons: WEAPONS.slice(0, 3).map(([n, name]) => ({ id: btoa(`Weapon-${n}`), name, img: null })),
    nameplate: null,
    series: { wins: 4, losses: 1, maxWins: 5, maxLosses: 3, promo: false },
    xSet: { rule: "zones", wins: 2, losses: 2, maxWins: 3, maxLosses: 3 },
    anarchyPower: 1834.2,
    extras: {
      trophies: { open: { attend: 412, gold: 18, silver: 77, bronze: 160 }, challenge: { attend: 22, gold: 1, silver: 4, bronze: 9 } },
      badges: demoOwned(demoBadgeTable(WEAPONS.map((w) => w[0])), new Map(WEAPONS.map((w, i) => [w[0], demoStars(i)]))).map((n) => ({ id: btoa(`Badge-${n}`), img: null, desc: null })),
      weaponPower: { measured: 2, max: 2241.7 },
      xRankNow: { zones: 4821, tower: null, rainmaker: null, clams: 6390 },
      xMaxDates: {
        zones: "2026-07-19T21:04:00Z", tower: "2025-12-28T20:11:00Z", rainmaker: "2026-04-02T19:40:00Z", clams: "2026-08-14T22:30:00Z",
      },
      xSeasons: [
        { season: "Drizzle Season 2026", rules: { zones: { power: 2712.3, rank: 3120 }, clams: { power: 2488.0, rank: 9211 } } },
        { season: "Fresh Season 2026", rules: { zones: { power: 2602.4, rank: 7004 }, rainmaker: { power: 2590.1, rank: 5513 } } },
      ],
    },
  };
  // Records SplatNet keeps since the start of the game: far more wins than the tracked matches.
  const weaponRecords: RawWeaponRecord[] = WEAPONS.map(([n, name, sub, special], i) => ({
    id: btoa(`Weapon-${n}`),
    name,
    img: null,
    category: n < 200 ? "Shooters" : n < 1000 ? "Blasters" : n < 2000 ? "Rollers" : n < 3000 ? "Chargers" : "Sloshers",
    categoryId: n < 200 ? 0 : n < 1000 ? 2 : n < 2000 ? 3 : n < 3000 ? 4 : 5,
    subName: sub,
    subImg: null,
    specialName: special,
    specialImg: null,
    level: demoStars(i),
    expToLevelUp: i === 0 ? 0 : [0, 41_000, 270_000, 32_000, 18_400, 9_600][i % 6] + i * 370,
    win: i === 0 ? 2840 : Math.round(900 / (i + 1)),
    paint: i === 0 ? 3_912_550 : Math.round(410_000 / (i + 1)),
    vibes: i === 0 ? 5.5 : Math.round((4 - i * 0.3) * 10) / 10,
    lastUsed: new Date(Date.parse("2026-12-04T20:00:00Z") - i * 86400_000 * 9).toISOString(),
    powerNow: i === 0 ? 2187.4 : i > 0 && i <= 11 && i !== 3 ? Math.round((2120 - i * 23.1) * 10) / 10 : null,
    powerMax: i === 0 ? 2241.7 : i === 3 ? 1902.3 : i <= 11 ? Math.round((2150 - i * 21.3) * 10) / 10 : null,
  }));
  const stageRecords: RawStageRecord[] = STAGES.map(([id, name], i) => {
    const r = (k: number) => Math.round((0.44 + ((i * 7 + k * 5) % 17) / 100) * 1000) / 1000;
    return {
      id: btoa(`VsStage-${id}`),
      name,
      img: null,
      lastPlayed: new Date(Date.parse("2026-12-04T20:00:00Z") - i * 86400_000 * 3).toISOString(),
      rates: { turf: r(0), zones: r(1), tower: r(2), rainmaker: i % 5 === 4 ? null : r(3), clams: r(4) },
    };
  });
  const friends: RawFriend[] = [
    { id: "f1", name: "Kaito", nickname: "kaito", state: "playing", mode: "x", img: null },
    { id: "f2", name: "Mira", nickname: "mira", state: "matching", mode: "anarchy_series", img: null },
    { id: "f3", name: "Yuzu", nickname: "yuzu", state: "online", mode: null, img: null },
    { id: "f5", name: "Pip", nickname: "pip", state: "coop", mode: null, img: null },
    { id: "f4", name: "Nox", nickname: "nox", state: "offline", mode: null, img: null },
  ];
  return { battles, lists, profile, replays, weaponRecords, stageRecords, friends };
}

const DEMO_PLAYERS = ["Kumo", "Ren", "Aoi", "Mika", "Sora", "Yuki", "Hana", "Taro", "Nori", "Kai", "Mei", "Ryo"];

/** A deterministic X Ranking page for --demo and tests. */
const DEMO_X_SEASONS = [
  { n: 12, name: "Chill Season 2026", start: "2026-12-01T00:00:00Z", end: "2027-03-01T00:00:00Z" },
  { n: 11, name: "Drizzle Season 2026", start: "2026-09-01T00:00:00Z", end: "2026-12-01T00:00:00Z" },
  { n: 10, name: "Sizzle Season 2026", start: "2026-06-01T00:00:00Z", end: "2026-09-01T00:00:00Z" },
  { n: 9, name: "Fresh Season 2026", start: "2026-03-01T00:00:00Z", end: "2026-06-01T00:00:00Z" },
];
const seasonId = (region: XRegion, n: number) => btoa(`XRankingSeason-${region === "PACIFIC" ? "p" : "a"}:${n}`);

/** The demo's X Ranking seasons, current first. */
export function demoXSeasons(region: XRegion) {
  return DEMO_X_SEASONS.map((s, i) => ({ id: seasonId(region, s.n), name: s.name, start: s.start, end: s.end, updated: "2026-12-05T10:00:00Z", current: i === 0 }));
}

/** The best player of each weapon in the demo's top 500 (the game lists one per weapon). */
export function demoWeaponTops(region: XRegion, rule: RankedRule): RawXRanking {
  const best = new Map<string, RawXRanking["entries"][number]>();
  for (let page = 1; page <= 5; page++) {
    for (const e of demoXRanking(region, rule, page).entries) if (e.weaponId && !best.has(e.weaponId)) best.set(e.weaponId, e);
  }
  return { ...demoXRanking(region, rule, 1), entries: [...best.values()].sort((a, b) => a.rank - b.rank) };
}

export function demoXRanking(region: XRegion, rule: RankedRule, page: number, season?: string): RawXRanking {
  const past = DEMO_X_SEASONS.find((s) => seasonId(region, s.n) === season) ?? DEMO_X_SEASONS[0];
  const base = (region === "PACIFIC" ? 3650 : 3420) - (12 - past.n) * 18;
  const shift = { zones: 0, tower: 37, rainmaker: 71, clams: 113 }[rule];
  const entries = Array.from({ length: 100 }, (_, i) => {
    const rank = (page - 1) * 100 + i + 1;
    const w = WEAPONS[(rank * 7 + shift) % WEAPONS.length];
    const crowned = DEMO_CROWNS.find((c) => c.ranks.some(([r, ru, n]) => r === region && ru === rule && n === rank)
      || c.ex?.some(([r, ru, n, on]) => r === region && ru === rule && n === rank && on.includes(past.n)));
    if (crowned) {
      return { rank, uid: crowned.uid, power: Math.round((base - Math.sqrt(rank) * 38 - shift / 3) * 10) / 10, name: crowned.ex ? `${crowned.name}_old` : crowned.name, nameId: crowned.ex ? "1001" : crowned.nameId, byname: null, weaponId: btoa(`Weapon-${w[0]}`), weaponName: w[1], weaponImg: null, nameplate: null };
    }
    return {
      rank,
      uid: null,
      power: Math.round((base - Math.sqrt(rank) * 38 - shift / 3) * 10) / 10,
      name: `${DEMO_PLAYERS[(rank + shift) % DEMO_PLAYERS.length]}${rank % 3 === 0 ? "★" : ""}`,
      nameId: String(1000 + ((rank * 37 + shift) % 9000)),
      byname: null,
      weaponId: btoa(`Weapon-${w[0]}`),
      weaponName: w[1],
      weaponImg: null,
      nameplate: null,
    };
  });
  return {
    id: seasonId(region, past.n),
    name: past.name,
    start: past.start,
    end: past.end,
    updated: "2026-12-05T10:00:00Z",
    region,
    rule,
    page,
    entries,
  };
}

/** splatoon3.ink-shaped schedules around `now` (2-hour slots), using the fixture stages, for --demo. */
export function demoSchedulesJson(now = new Date()): unknown {
  const ruleList: [string, string][] = [["AREA", "Splat Zones"], ["CLAM", "Clam Blitz"], ["GOAL", "Rainmaker"], ["LOFT", "Tower Control"]];
  const start = new Date(now);
  start.setUTCMinutes(0, 0, 0);
  if (start.getUTCHours() % 2 === 0) start.setUTCHours(start.getUTCHours() - 1); // SplatNet slots start on odd UTC hours
  const slot = (i: number, k: number) => {
    const s = new Date(start.getTime() + i * 2 * 3600_000);
    const e = new Date(s.getTime() + 2 * 3600_000);
    const st = (n: number) => {
      const [id, name] = STAGES[(i * 2 + n + k) % 12];
      // Same URL shape as splatoon3.ink's mirror; the demo never downloads it (no network), so tiles show their fallback.
      const image = { url: `https://splatoon3.ink/assets/splatnet/v2/stage_img/icon/low_resolution/demo${id}_0.png` };
      return { vsStageId: id, name, image, id: btoa(`VsStage-${id}`) };
    };
    const [rule, name] = ruleList[(i + k) % 4];
    return { startTime: s.toISOString(), endTime: e.toISOString(), setting: { vsStages: [st(0), st(1)], vsRule: { rule, name, id: btoa(`VsRule-${rule}`) } } };
  };
  const nodes = (k: number, key: string) =>
    Array.from({ length: 6 }, (_, i) => {
      const s = slot(i, k);
      return { startTime: s.startTime, endTime: s.endTime, [key]: s.setting };
    });
  return {
    data: {
      xSchedules: { nodes: nodes(0, "xMatchSetting") },
      regularSchedules: { nodes: nodes(5, "regularMatchSetting").map((n) => ({ ...n, regularMatchSetting: { ...n.regularMatchSetting as object, vsRule: { rule: "TURF_WAR", name: "Turf War", id: "" } } })) },
      eventSchedules: {
        nodes: [{
          leagueMatchSetting: {
            ...slot(0, 3).setting,
            leagueMatchEvent: { name: "Demo Challenge", desc: "Demo event: fixed teams of four, two hours per window.", id: "TGVhZ3VlTWF0Y2hFdmVudC1kZW1v" },
          },
          timePeriods: [0, 2, 4].map((i) => ({ startTime: slot(i, 3).startTime, endTime: slot(i, 3).endTime })),
        }],
      },
      bankaraSchedules: {
        nodes: Array.from({ length: 6 }, (_, i) => {
          const a = slot(i, 1), b = slot(i, 2);
          return { startTime: a.startTime, endTime: a.endTime, bankaraMatchSettings: [{ ...a.setting, bankaraMode: "CHALLENGE" }, { ...b.setting, bankaraMode: "OPEN" }] };
        }),
      },
    },
  };
}

/** Demo: a Splatfest that started yesterday and ends tomorrow, so the home page shows its card. */
export function demoFestivalsJson(now = new Date()): unknown {
  const day = 86400_000;
  const start = new Date(Math.floor(now.getTime() / day) * day - day).toISOString();
  const end = new Date(Math.floor(now.getTime() / day) * day + 2 * day).toISOString();
  const team = (teamName: string, r: number, g: number, b: number) => ({ teamName, color: { r, g, b, a: 1 }, image: null });
  return {
    EU: {
      data: {
        festRecords: {
          nodes: [{
            __splatoon3ink_id: "DEMO-1", id: "demo-fest", title: "Pizza, burger ou tacos ?", startTime: start, endTime: end,
            state: "FIRST_HALF", image: null,
            teams: [team("Pizza", 0.93, 0.27, 0.27), team("Burger", 0.98, 0.75, 0.1), team("Tacos", 0.2, 0.75, 0.45)],
          }],
        },
      },
    },
  };
}

/**
 * The demo's Top 500 meta (1.3.15), counted from its rankings, with a count a week older where a few weapons had
 * fewer players: so "weapons on the rise" has something to show.
 */
export function demoMetaState(region: XRegion, rule: RankedRule, now = new Date()) {
  const pages = [1, 2, 3, 4, 5].map((p) => demoXRanking(region, rule, p));
  const counts = new Map<string, { weaponId: string; weaponName: string; n: number }>();
  for (const e of pages.flatMap((p) => p.entries)) {
    if (!e.weaponId) continue;
    const c = counts.get(e.weaponId) ?? { weaponId: e.weaponId, weaponName: e.weaponName ?? "?", n: 0 };
    c.n++;
    counts.set(e.weaponId, c);
  }
  const weapons = [...counts.values()].sort((a, b) => b.n - a.n);
  // A week ago: Range Blaster, Jet Squelcher and Splattershot Pro had 14, 9 and 7 players less (on every rule).
  const less: Record<string, number> = { [btoa("Weapon-210")]: 14, [btoa("Weapon-90")]: 9, [btoa("Weapon-70")]: 7 };
  const moved = Object.values(less).reduce((a, b) => a + b, 0);
  const before = weapons.map((w, i) => ({ ...w, n: Math.max(0, w.n - (less[w.weaponId] ?? 0) + (i === weapons.length - 1 ? moved : 0)) }));
  const total = 500;
  const at = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const count = (when: string, ws: typeof weapons) => ({ at: when, seasonId: pages[0].id, seasonName: pages[0].name, total, weapons: ws });
  return { current: count(at(0), weapons), reference: count(at(0), weapons), previous: count(at(8), before) };
}
