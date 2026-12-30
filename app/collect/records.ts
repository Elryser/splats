// Records SplatNet keeps since the start of the game: trophies, badges and X ranks of the profile
// (HistoryRecordQuery), per-weapon records (WeaponQuery since web app 10.0, WeaponRecordQuery before),
// per-stage win rates (StageRecordQuery)
// and the X Rankings (XRankingQuery and its detail pages). Parsers are defensive: Nintendo adds fields
// with each web app version, and a missing field must leave a blank, not break the sync.
import { playerUidFromId } from "./match_key.ts";
import type { Rule } from "../types.ts";
import { put } from "../analyze/group.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

export type RankedRule = "zones" | "tower" | "rainmaker" | "clams";
export type Trophies = { attend: number; gold: number; silver: number; bronze: number };
export type RawBadge = { id: string; img: string | null; desc: string | null };
export type XSeasonRank = { season: string; rules: Partial<Record<RankedRule, { power: number | null; rank: number | null }>> };

/** What the profile adds to RawProfile beyond the basics. */
export type ProfileExtras = {
  trophies: { open: Trophies | null; challenge: Trophies | null };
  badges: RawBadge[];
  weaponPower: { measured: number | null; max: number | null };
  xRankNow: Partial<Record<RankedRule, number | null>>;
  xMaxDates: Partial<Record<RankedRule, string | null>>;
  xSeasons: XSeasonRank[];
};

export type RawWeaponRecord = {
  id: string;
  name: string;
  img: string | null;
  category: string | null;
  categoryId: number | null;
  subName: string | null;
  subImg: string | null;
  specialName: string | null;
  specialImg: string | null;
  /** Freshness stars, 0 to 10. */
  level: number;
  expToLevelUp: number | null;
  win: number;
  paint: number;
  /** "Jauge d'appréciation" / vibes. */
  vibes: number | null;
  lastUsed: string | null;
  /** Series Weapon Power: current (null when not measured) and highest. */
  powerNow: number | null;
  powerMax: number | null;
};

export type StageRates = Partial<Record<Exclude<Rule, "tricolor">, number | null>>;
export type RawStageRecord = { id: string; name: string; img: string | null; lastPlayed: string | null; rates: StageRates };

export type XRegion = "ATLANTIC" | "PACIFIC";
export type XRankingEntry = {
  rank: number;
  /** The player's own id, the same as in the matches: it stays when the name changes (1.9.9). */
  uid: string | null;
  power: number | null;
  name: string;
  nameId: string | null;
  byname: string | null;
  weaponId: string | null;
  weaponName: string | null;
  weaponImg: string | null;
  nameplate: { bg: string | null; text: string | null; badges: (string | null)[] } | null;
};
export type XRankingSeasonInfo = { id: string; name: string; start: string | null; end: string | null; updated: string | null };
export type RawXRanking = XRankingSeasonInfo & { region: XRegion; rule: RankedRule; page: number; entries: XRankingEntry[] };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const url = (x: unknown): string | null => str((x as Any)?.url) ?? (typeof x === "string" ? x : null);

export const RULE_SUFFIX: Record<RankedRule, "Ar" | "Lf" | "Gl" | "Cl"> = {
  zones: "Ar",
  tower: "Lf",
  rainmaker: "Gl",
  clams: "Cl",
};
const RANKED: RankedRule[] = ["zones", "tower", "rainmaker", "clams"];

function trophies(t: Any): Trophies | null {
  if (!t || typeof t !== "object") return null;
  const n = (v: unknown) => num(v) ?? 0;
  return { attend: n(t.attend), gold: n(t.gold), silver: n(t.silver), bronze: n(t.bronze) };
}

/** HistoryRecordQuery's playHistory → trophies, badges, Series Weapon Power and X ranks. */
export function parseProfileExtras(playHistory: Any): ProfileExtras {
  const h = playHistory ?? {};
  const xRankNow: ProfileExtras["xRankNow"] = {};
  const xMaxDates: ProfileExtras["xMaxDates"] = {};
  for (const r of RANKED) {
    xRankNow[r] = num(h[`xMatchRank${RULE_SUFFIX[r]}`]);
    xMaxDates[r] = str(h[`xMatchMax${RULE_SUFFIX[r]}`]?.powerUpdateTime);
  }
  const seasons = new Map<string, XSeasonRank>();
  const addSeason = (name: unknown, x: Any) => {
    const season = str(name);
    if (!season || !x) return;
    const rules: XSeasonRank["rules"] = {};
    for (const r of RANKED) {
      const power = num(x[`power${RULE_SUFFIX[r]}`]);
      const rank = num(x[`rank${RULE_SUFFIX[r]}`]);
      if (power !== null || rank !== null) rules[r] = { power, rank };
    }
    if (Object.keys(rules).length) seasons.set(season, { season, rules: { ...seasons.get(season)?.rules, ...rules } });
  };
  for (const e of h.xMatchSeasonHistory?.edges ?? h.xMatchSeasonHistory?.nodes ?? []) {
    const n = e?.node ?? e;
    addSeason(n?.xRankingSeason?.name, n);
  }
  for (const e of h.seasonHistories?.edges ?? h.seasonHistories?.nodes ?? []) {
    const n = e?.node ?? e;
    addSeason(n?.seasonName, n?.xMatchHistory);
  }
  const badges: RawBadge[] = [];
  const seen = new Set<string>();
  for (const b of Array.isArray(h.allBadges) ? h.allBadges : []) {
    const id = str(b?.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    badges.push({ id, img: url(b.image), desc: str(b.description) });
  }
  return {
    trophies: { open: trophies(h.bankaraMatchOpenPlayHistory), challenge: trophies(h.leagueMatchPlayHistory) },
    badges,
    weaponPower: { measured: num(h.weaponPowerMeasureNum), max: num(h.maxWeaponPowerTotal) },
    xRankNow,
    xMaxDates,
    xSeasons: [...seasons.values()],
  };
}

/** A weapon's id when this object is a weapon (weaponId, or an id that decodes to "Weapon-N"), else null. */
function weaponIdOf(n: Any): number | null {
  if (!n || typeof n !== "object" || Array.isArray(n)) return null;
  const wid = num(n.weaponId);
  if (wid !== null) return wid;
  if (typeof n.id !== "string") return null;
  try {
    const m = /^Weapon-(\d+)$/.exec(atob(n.id));
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

/** Every weapon object of a page, wherever Nintendo puts it (nodes, edges, Best Nine...), without descending into one. */
function findWeapons(data: Any, out: { wid: number; n: Any }[] = [], depth = 0): { wid: number; n: Any }[] {
  if (!data || typeof data !== "object" || depth > 8) return out;
  if (Array.isArray(data)) {
    for (const x of data) findWeapons(x, out, depth + 1);
    return out;
  }
  const wid = weaponIdOf(data);
  if (wid !== null && (str(data.name) || data.stats)) {
    out.push({ wid, n: data });
    return out;
  }
  for (const v of Object.values(data)) findWeapons(v, out, depth + 1);
  return out;
}

const RANKISH = /(order|rank|ranking|count|num|id|time|date|season)$/i;
const BEST = /max|best|highest|top|record|peak/i;

/**
 * Series Weapon Power read by key name, Nintendo renames it between web app versions: any number under a key
 * containing "weaponpower" (not a rank or a count); "max", "best", "highest"... in its path make it the best.
 */
function powersOf(n: Any): { now: number | null; max: number | null } {
  let now: number | null = null, max: number | null = null;
  const walk = (o: Any, path: string, depth: number) => {
    if (!o || typeof o !== "object" || depth > 4) return;
    for (const [k, v] of Object.entries(o)) {
      if (k === "subWeapon" || k === "specialWeapon" || k === "weaponCategory") continue;
      const p = path ? `${path}.${k}` : k;
      if (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 10000 && /weapon_?power/i.test(p) && !RANKISH.test(k)) {
        if (BEST.test(p)) max ??= v;
        else now ??= v;
      } else if (v && typeof v === "object") walk(v, p, depth + 1);
    }
  };
  walk(n, "", 0);
  return { now, max };
}

/** A page's key paths without any value (names, ids), so a log can show what Nintendo changed. */
export function keyPaths(data: Any, prefix = "", out: string[] = [], depth = 0): string[] {
  if (!data || typeof data !== "object" || depth > 5 || out.length >= 60) return out;
  const obj = Array.isArray(data) ? data[0] : data;
  if (!obj || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    const arr = Array.isArray(v);
    out.push(arr ? `${p}[]` : p);
    if (v && typeof v === "object") keyPaths(v, arr ? `${p}[]` : p, out, depth + 1);
  }
  return out;
}

/** WeaponQuery (WeaponRecordQuery before 10.0) → one record per weapon the player owns. */
export function parseWeaponRecords(data: Any): RawWeaponRecord[] {
  const byId = new Map<number, Any[]>();
  for (const { wid, n } of findWeapons(data)) put(byId, wid, n);
  const out: RawWeaponRecord[] = [];
  for (const [wid, ns] of byId) {
    // The richest object first (the full weapon page beats a Best Nine entry); blanks filled from the others.
    ns.sort((a, b) => Number(!!b.stats) - Number(!!a.stats) || Object.keys(b).length - Object.keys(a).length);
    const pick = <T>(f: (n: Any) => T | null): T | null => {
      for (const n of ns) {
        const v = f(n);
        if (v !== null && v !== undefined) return v;
      }
      return null;
    };
    const s = (n: Any) => n.stats ?? n;
    const powers = ns.map(powersOf);
    out.push({
      id: btoa(`Weapon-${wid}`),
      name: pick((n) => str(n.name)) ?? "",
      img: pick((n) => url(n.image2d) ?? url(n.image2dThumbnail) ?? url(n.image3dThumbnail) ?? url(n.image)),
      category: pick((n) => str(n.weaponCategory?.name)),
      categoryId: pick((n) => num(n.weaponCategory?.weaponCategoryId)),
      subName: pick((n) => str(n.subWeapon?.name)),
      subImg: pick((n) => url(n.subWeapon?.image)),
      specialName: pick((n) => str(n.specialWeapon?.name)),
      specialImg: pick((n) => url(n.specialWeapon?.image)),
      level: pick((n) => num(s(n).level)) ?? 0,
      expToLevelUp: pick((n) => num(s(n).expToLevelUp)),
      win: pick((n) => num(s(n).win)) ?? 0,
      paint: pick((n) => num(s(n).paint)) ?? 0,
      vibes: pick((n) => num(s(n).vibes)),
      lastUsed: pick((n) => str(s(n).lastUsedTime)),
      powerNow: powers.find((p) => p.now !== null)?.now ?? null,
      powerMax: powers.find((p) => p.max !== null)?.max ?? null,
    });
  }
  return out;
}

/** StageRecordQuery → lifetime win rate (0..1) per stage and rule, as Nintendo computes it. */
export function parseStageRecords(data: Any): RawStageRecord[] {
  const nodes: Any[] = data?.stageRecords?.nodes ?? data?.stageRecords?.edges?.map((e: Any) => e?.node) ?? [];
  const out: RawStageRecord[] = [];
  for (const n of nodes) {
    if (!n) continue;
    const sid = num(n.vsStageId);
    const id = sid !== null ? btoa(`VsStage-${sid}`) : str(n.id);
    if (!id) continue;
    const s = n.stats ?? {};
    out.push({
      id,
      name: str(n.name) ?? "",
      img: url(n.originalImage) ?? url(n.image),
      lastPlayed: str(s.lastPlayedTime),
      rates: {
        turf: num(s.winRateTw),
        zones: num(s.winRateAr),
        tower: num(s.winRateLf),
        rainmaker: num(s.winRateGl),
        clams: num(s.winRateCl),
      },
    });
  }
  return out;
}

/** XRankingQuery → the current season of the division (the previous one between seasons). */
export function parseXRankingSeason(data: Any): XRankingSeasonInfo | null {
  const x = data?.xRanking ?? data;
  const pick = (s: Any): XRankingSeasonInfo | null =>
    s && str(s.id)
      ? { id: s.id, name: str(s.name) ?? "", start: str(s.startTime), end: str(s.endTime), updated: str(s.lastUpdateTime) }
      : null;
  return pick(x?.currentSeason) ??
    pick((x?.pastSeasons?.nodes ?? x?.pastSeasons?.edges?.map((e: Any) => e?.node) ?? [])[0]);
}

/** Every X Ranking season XRankingQuery lists: the current one first, then the past ones, newest first. */
export function parseXSeasons(data: Any): (XRankingSeasonInfo & { current: boolean })[] {
  const x = data?.xRanking ?? data;
  const one = (s: Any, current: boolean) =>
    s && str(s.id) ? { id: s.id, name: str(s.name) ?? "", start: str(s.startTime), end: str(s.endTime), updated: str(s.lastUpdateTime), current } : null;
  const past: Any[] = x?.pastSeasons?.nodes ?? x?.pastSeasons?.edges?.map((e: Any) => e?.node) ?? [];
  return [one(x?.currentSeason, true), ...past.map((s) => one(s, false))].filter((s) => s !== null);
}

/**
 * SplatNet lists the ten seasons before the current one; the older ones can still be read, their id only counts down
 * (XRankingSeason-a:17, a:16…). The X Ranking began with season 2, in December 2022; a season lasts three months.
 */
export function withOlderSeasons<T extends XRankingSeasonInfo & { current: boolean }>(seasons: T[]): (XRankingSeasonInfo & { current: boolean })[] {
  const at = (s: T) => {
    try {
      const m = /^XRankingSeason-([ap]):(\d+)$/.exec(atob(s.id));
      return m && s.start ? { area: m[1], n: Number(m[2]), start: s.start } : null;
    } catch {
      return null;
    }
  };
  const known = seasons.map(at).filter((s) => s !== null), oldest = known.sort((a, b) => a.n - b.n)[0];
  if (!oldest) return seasons;
  const out: (XRankingSeasonInfo & { current: boolean })[] = [...seasons];
  const month = (iso: string, back: number) => {
    const d = new Date(iso);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1));
  };
  const iso = (d: Date) => d.toISOString().replace(".000Z", "Z");
  for (let n = oldest.n - 1; n >= 2; n--) {
    const start = month(oldest.start, (oldest.n - n) * 3), name = { 2: "Fresh", 5: "Sizzle", 8: "Drizzle", 11: "Chill" }[start.getUTCMonth()];
    if (!name || start.getTime() < Date.UTC(2022, 11, 1)) break;
    out.push({ id: btoa(`XRankingSeason-${oldest.area}:${n}`), name: `${name} Season ${start.getUTCFullYear()}`, start: iso(start), end: iso(month(iso(start), -3)), updated: null, current: false });
  }
  return out;
}

export type XRankingChunk = { entries: XRankingEntry[]; endCursor: string | null; hasNext: boolean };

function rgb(c: Any): string | null {
  if (!c || typeof c.r !== "number") return null;
  const hex = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
  return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
}

/**
 * One block of an X Ranking: the season node (XRankingDetailQuery or a DetailTabView refetch), one rule.
 * `field`: "xRanking" for the top 500, "weaponTops" for the best player of each weapon (same season node).
 */
export function parseXRankingChunk(data: Any, rule: RankedRule, field: "xRanking" | "weaponTops" = "xRanking"): XRankingChunk {
  const season = data?.xRanking ?? data?.node ?? data;
  const conn = season?.[`${field}${RULE_SUFFIX[rule]}`];
  const holders: Any[] = conn?.edges?.map((e: Any) => e?.node) ?? conn?.nodes ?? [];
  const entries: XRankingEntry[] = [];
  for (const p of holders) {
    const rank = num(p?.rank);
    if (rank === null) continue;
    const np = p.nameplate;
    entries.push({
      rank,
      uid: str(p.id) ? playerUidFromId(p.id) : null,
      power: num(p.xPower),
      name: str(p.name) ?? "",
      nameId: str(p.nameId),
      byname: str(p.byname),
      weaponId: str(p.weapon?.id),
      weaponName: str(p.weapon?.name),
      weaponImg: url(p.weapon?.image2dThumbnail) ?? url(p.weapon?.image2d) ?? url(p.weapon?.image),
      nameplate: np
        ? {
          bg: url(np.background?.image),
          text: rgb(np.background?.textColor),
          badges: [0, 1, 2].map((i) => url((np.badges ?? [])[i]?.image)),
        }
        : null,
    });
  }
  return { entries, endCursor: str(conn?.pageInfo?.endCursor), hasNext: conn?.pageInfo?.hasNextPage === true };
}

/** A friend of the Nintendo account as SplatNet's friend list gives it. */
export type RawFriend = {
  id: string;
  /** Splatoon name when known, else the Nintendo nickname. */
  name: string;
  nickname: string | null;
  state: "offline" | "online" | "matching" | "playing" | "coop" | "tableturf";
  mode: "turf" | "anarchy_open" | "anarchy_series" | "x" | "challenge" | "private" | "fest" | null;
  img: string | null;
};

const FRIEND_STATE: Record<string, RawFriend["state"]> = {
  OFFLINE: "offline", ONLINE: "online", VS_MODE_MATCHING: "matching", VS_MODE_FIGHTING: "playing",
  COOP_MODE_MATCHING: "coop", COOP_MODE_FIGHTING: "coop", MINI_GAME_PLAYING: "tableturf",
};

function friendMode(v: Any): RawFriend["mode"] {
  switch (v?.mode) {
    case "REGULAR": return "turf";
    case "X_MATCH": return "x";
    case "LEAGUE": return "challenge";
    case "PRIVATE": return "private";
    case "FEST": return "fest";
    case "BANKARA": {
      let id = "";
      try {
        id = atob(String(v.id ?? ""));
      } catch { /* unknown id */ }
      return id === "VsMode-2" ? "anarchy_series" : "anarchy_open";
    }
    default: return null;
  }
}

/** FriendListQuery → friends with their online state and the mode they play. */
export function parseFriends(data: Any): RawFriend[] {
  const nodes: Any[] = data?.friends?.nodes ?? data?.friends?.edges?.map((e: Any) => e?.node) ?? [];
  return nodes.filter((n) => n && str(n.id)).map((n) => ({
    id: str(n.id)!,
    name: str(n.playerName) ?? str(n.nickname) ?? "?",
    nickname: str(n.nickname),
    state: FRIEND_STATE[String(n.onlineState)] ?? "offline",
    mode: n.onlineState === "VS_MODE_FIGHTING" || n.onlineState === "VS_MODE_MATCHING" ? friendMode(n.vsMode) : null,
    img: url(n.userIcon),
  }));
}

export type SeriesState = { wins: number; losses: number; maxWins: number; maxLosses: number; promo: boolean };

/**
 * The Anarchy Series in progress, from BankaraBattleHistoriesQuery. History groups carry no mode: a Series group
 * is one with a challenge, newest first; only the newest can still be in progress.
 */
export function parseSeriesState(data: Any): SeriesState | null {
  const groups: Any[] = data?.bankaraBattleHistories?.historyGroups?.nodes ?? [];
  const ch = groups.find((g) => g?.bankaraMatchChallenge)?.bankaraMatchChallenge;
  if (!ch || ch.state !== "INPROGRESS") return null;
  return {
    wins: num(ch.winCount) ?? 0,
    losses: num(ch.loseCount) ?? 0,
    maxWins: num(ch.maxWinCount) ?? 5,
    maxLosses: num(ch.maxLoseCount) ?? 3,
    promo: ch.isPromo === true,
  };
}
