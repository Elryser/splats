import { isSealed, SECRET_META, type Vault } from "../vault.ts";
import type { Db } from "./db.ts";
import type { Award, Filters, GearPiece, MatchRow, Nameplate, NormalizedMatch, NormalizedPlayer, Outcome, Rule, SeriesEnd, SetPosition } from "../types.ts";

import { type AppLang, appLangOf, isAppLang } from "../lang.ts";
import type { TitleTable } from "../lexicon/titles.ts";
import type { RawProfile } from "../collect/source.ts";
import type { TeamRow } from "../analyze/performance.ts";
import type { LabRow } from "../analyze/lab.ts";
import type { BuildMatch, OtherRow } from "../analyze/builds.ts";

export type UserTeam = {
  id: number;
  name: string;
  event: string | null;
  createdAt: string;
  /** sub: a substitute, listed after the starters; matches with them still count for the team. */
  members: { id: string; name: string; nameId: string | null; sub: boolean }[];
};

/** A player of a match, with their place in SplatNet's list (1.9.5). */
export type Seat = {
  ord: number; team: string; isSelf: boolean; uid: string | null; name: string; weaponId: string; weaponName: string;
  specialId: string | null; specialName: string | null; kills: number | null; assists: number | null; deaths: number | null; specials: number | null;
};

type Row = Record<string, unknown>;
/** v0.1 stored gear as ability names (main first); v0.2 stores GearPiece objects. */
export function parseGear(json: string): NormalizedPlayer["gear"] {
  const g = JSON.parse(json) as Record<string, unknown>;
  const piece = (v: unknown): GearPiece => {
    if (Array.isArray(v)) {
      const names = v.map(String);
      return {
        key: null,
        name: "",
        brandId: null,
        main: { key: null, name: names[0] ?? "" },
        subs: names.slice(1).map((name) => ({ key: null, name })),
      };
    }
    return (v as GearPiece) ?? { key: null, name: "", brandId: null, main: { key: null, name: "" }, subs: [] };
  };
  return { head: piece(g.head), clothes: piece(g.clothes), shoes: piece(g.shoes) };
}

export type PlayerHit = {
  uid: string | null;
  name: string;
  nameId: string | null;
  byname: string | null;
  team: string;
  nameplate: Nameplate | null;
  playedAt: string;
};

function toHit(r: Row): PlayerHit {
  return {
    uid: (r.uid as string) ?? null,
    name: r.name as string,
    nameId: (r.name_id as string) ?? null,
    byname: (r.byname as string) ?? null,
    team: r.team as string,
    nameplate: r.nameplate_json ? JSON.parse(r.nameplate_json as string) : null,
    playedAt: r.played_at as string,
  };
}

function splitTag(s: string): [string, string] {
  const i = s.lastIndexOf("#");
  return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + 1)];
}

export type Lexicon = {
  names: Map<string, string>;
  images: Map<string, string>;
  titles?: Map<AppLang, TitleTable>;
  /** Medal names per language, { award id: name } (1.3.7). */
  awards?: Map<AppLang, Record<string, string>>;
};

export type Account = { id: string; name: string; nameId: string | null; byname: string | null; level: number | null };
export type SyncLogEntry = {
  accountId: string | null;
  kind: string;
  fetched?: number;
  skipped?: number;
  failed?: number;
  error?: string | null;
};

function where(f: Filters): { sql: string; args: (string | number)[] } {
  const parts = ["m.account_id = ?"];
  const args: (string | number)[] = [f.accountId];
  if (f.modes?.length) {
    parts.push(`m.mode IN (${f.modes.map(() => "?").join(",")})`);
    args.push(...f.modes);
  }
  if (f.rules?.length) {
    parts.push(`m.rule IN (${f.rules.map(() => "?").join(",")})`);
    args.push(...f.rules);
  }
  if (f.from) {
    parts.push("m.played_at >= ?");
    args.push(f.from);
  }
  if (f.to) {
    parts.push("m.played_at < ?");
    args.push(f.to);
  }
  if (f.replayOnly) parts.push("m.replay_code IS NOT NULL AND m.replay_code <> ''");
  if (f.weaponId) {
    parts.push("m.weapon_id = ?");
    args.push(f.weaponId);
  }
  if (f.stageId) {
    parts.push("m.stage_id = ?");
    args.push(f.stageId);
  }
  const met = (side: string, id: string) => {
    parts.push(`EXISTS (SELECT 1 FROM players q WHERE q.account_id = m.account_id AND q.match_key = m.key AND ${side} AND q.weapon_id = ?)`);
    args.push(id);
  };
  if (f.enemyWeaponId) met("q.team <> 'mine'", f.enemyWeaponId);
  if (f.allyWeaponId) met("q.team = 'mine' AND q.is_self = 0", f.allyWeaponId);
  return { sql: parts.join(" AND "), args };
}

function toRow(r: Row): MatchRow {
  return {
    key: r.key as string,
    playedAt: r.played_at as string,
    mode: r.mode as MatchRow["mode"],
    rule: r.rule as MatchRow["rule"],
    stageId: r.stage_id as string,
    stageName: r.stage_name as string,
    outcome: r.outcome as MatchRow["outcome"],
    judgement: r.judgement as MatchRow["judgement"],
    knockout: (r.knockout as MatchRow["knockout"]) ?? null,
    durationSec: r.duration_sec as number,
    myScore: (r.my_score as number) ?? null,
    theirScore: (r.their_score as number) ?? null,
    myPaintRatio: (r.my_paint_ratio as number) ?? null,
    theirPaintRatio: (r.their_paint_ratio as number) ?? null,
    weaponId: r.weapon_id as string,
    weaponName: r.weapon_name as string,
    kills: (r.kills as number) ?? null,
    assists: (r.assists as number) ?? null,
    deaths: (r.deaths as number) ?? null,
    specials: (r.specials as number) ?? null,
    paint: r.paint as number,
    xpBefore: (r.xp_before as number) ?? null,
    xpAfter: (r.xp_after as number) ?? null,
    anarchyRank: (r.anarchy_rank as string) ?? null,
    anarchyPointsDelta: (r.anarchy_points_delta as number) ?? null,
    anarchyPower: (r.anarchy_power as number) ?? null,
    replayCode: (r.replay_code as string) ?? null,
    replayAt: (r.replay_at as string) ?? null,
    mmr: (r.mmr as number) ?? null,
    seriesPower: (r.series_power as number) ?? null,
    set: parseSet(r.set_json),
    awards: parseAwards(r.awards_json),
    seriesEnd: parseSeriesEnd(r.series_json),
  };
}

function parseAwards(v: unknown): Award[] {
  if (typeof v !== "string" || !v) return [];
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a.filter((x) => typeof x?.name === "string").map((x) => ({ name: x.name, gold: !!x.gold })) : [];
  } catch {
    return [];
  }
}

function parseSeriesEnd(v: unknown): SeriesEnd | null {
  if (typeof v !== "string" || !v) return null;
  try {
    const s = JSON.parse(v);
    return s && typeof s.state === "string" ? s : null;
  } catch {
    return null;
  }
}

function parseSet(v: unknown): SetPosition | null {
  if (typeof v !== "string" || !v) return null;
  try {
    const s = JSON.parse(v);
    return s && typeof s.wins === "number" && typeof s.losses === "number" ? s : null;
  } catch {
    return null;
  }
}

/** The same filters as where(), on rows already read. */
function keeps(f: Filters): (r: { mode: string; rule: string; playedAt: string }) => boolean {
  const modes = f.modes?.length ? new Set<string>(f.modes) : null, rules = f.rules?.length ? new Set<string>(f.rules) : null, { from, to } = f;
  return (r) => (!modes || modes.has(r.mode)) && (!rules || rules.has(r.rule)) && (!from || r.playedAt >= from) && (!to || r.playedAt < to);
}

/** What the page of a match needs to know of its neighbours. */
export type Near = Pick<MatchRow, "key" | "playedAt" | "outcome" | "mode" | "rule" | "stageId" | "stageName">;

/**
 * What was read, until a match changes (1.9.4): a page asks for the whole history several times. The database counts its own
 * changes, whoever makes them (a sync, a restored backup…). The rows are shared: nobody may change one.
 */
type BuildRow = BuildMatch & { weaponId: string; weaponName: string };
type Read = { n: number; at: number; matches: Map<string, MatchRow[]>; team: Map<string, WeakRef<TeamRow[]>>; builds: Map<string, WeakRef<BuildRow[]>> };
const reads = new WeakMap<Db, Read>();
function watch(db: Db): Read {
  const known = reads.get(db);
  if (known) return known;
  const r: Read = { n: 0, at: 0, matches: new Map(), team: new Map(), builds: new Map() };
  reads.set(db, r);
  // deno-lint-ignore no-explicit-any
  (db as any).function("splats_changed", () => (r.n++, 0));
  for (const t of ["matches", "players", "mmr_entries"]) {
    for (const what of ["INSERT", "UPDATE", "DELETE"]) db.exec(`CREATE TEMP TRIGGER splats_${t}_${what} AFTER ${what} ON main.${t} BEGIN SELECT splats_changed(); END`);
  }
  return r;
}
/** In the tests (tests/_assert.ts), a shared row that somebody changes is an error. */
const shared = <T>(l: T[]) => ((globalThis as { splatsFreeze?: boolean }).splatsFreeze && l.forEach((x) => Object.freeze(x)), l);

export class Repo {
  private reads: Read;
  /** `vault`: seals the settings that hold a key or a password (1.9.3); none in development. */
  constructor(readonly db: Db, private vault: Vault | null = null) {
    this.reads = watch(db);
  }
  /** What was read before the last change is forgotten. */
  private fresh(): Read {
    const r = this.reads;
    if (r.at !== r.n) r.at = r.n, r.matches.clear(), r.team.clear(), r.builds.clear();
    return r;
  }

  private tx<T>(fn: () => T): T {
    this.db.exec("BEGIN");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      this.reads.n++; // what was read inside never was
      throw e;
    }
  }

  upsertAccount(a: { id: string; name: string; nameId: string | null; byname?: string | null; level?: number | null }) {
    this.db.prepare(
      `INSERT INTO accounts (id, name, name_id, byname, level, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, name_id = excluded.name_id,
         byname = COALESCE(excluded.byname, accounts.byname), level = COALESCE(excluded.level, accounts.level),
         updated_at = excluded.updated_at`,
    ).run(a.id, a.name, a.nameId, a.byname ?? null, a.level ?? null, new Date().toISOString());
  }

  setProfile(accountId: string, p: RawProfile) {
    this.db.prepare("UPDATE accounts SET profile_json = ? WHERE id = ?").run(JSON.stringify(p), accountId);
  }

  getProfile(accountId: string): RawProfile | null {
    const r = this.db.prepare("SELECT profile_json FROM accounts WHERE id = ?").get(accountId) as Row | undefined;
    return r?.profile_json ? JSON.parse(r.profile_json as string) : null;
  }

  getAccount(id: string): Account | null {
    const r = this.db.prepare("SELECT * FROM accounts WHERE id = ?").get(id) as Row | undefined;
    return r
      ? {
        id: r.id as string,
        name: r.name as string,
        nameId: (r.name_id as string) ?? null,
        byname: (r.byname as string) ?? null,
        level: (r.level as number) ?? null,
      }
      : null;
  }

  listAccounts(): Account[] {
    return (this.db.prepare("SELECT id FROM accounts ORDER BY updated_at DESC").all() as Row[]).map((r) =>
      this.getAccount(r.id as string)!
    );
  }

  hasMatch(accountId: string, key: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM matches WHERE account_id = ? AND key = ?").get(accountId, key);
  }

  private insertPlayers(m: NormalizedMatch) {
    const ins = this.db.prepare(
      `INSERT INTO players (account_id, match_key, ord, team, is_self, uid, name, name_id, weapon_id, weapon_name,
        sub_name, special_name, kills, assists, deaths, specials, paint, gear_json, sub_id, special_id, byname,
        nameplate_json, crown)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    m.players.forEach((p, i) => {
      if (typeof p.weaponId !== "string") throw new TypeError(`player ${i} has no weapon id`);
      ins.run(
        m.accountId, m.key, i, p.team, p.isSelf ? 1 : 0, p.uid, p.name, p.nameId, p.weaponId, p.weaponName,
        p.subName, p.specialName, p.kills, p.assists, p.deaths, p.specials, p.paint, JSON.stringify(p.gear),
        p.subId, p.specialId, p.byname, p.nameplate ? JSON.stringify(p.nameplate) : null, p.crown ? 1 : 0,
      );
    });
  }

  /** Rewrites a stored match's players (and its language) from a fresh normalization. */
  /** Fields added after a match was stored (reindex from the archive). */
  updateDerived(m: NormalizedMatch) {
    this.db.prepare("UPDATE matches SET series_power = ?, set_json = ?, awards_json = ?, series_json = ?, their_paint_ratio = ? WHERE account_id = ? AND key = ?")
      .run(m.seriesPower ?? null, m.set ? JSON.stringify(m.set) : null, JSON.stringify(m.awards ?? []),
        m.seriesEnd ? JSON.stringify(m.seriesEnd) : null, m.theirPaintRatio ?? null, m.accountId, m.key);
  }

  /** The game's weapon table (meta "weaponInfo"): range and family by weapon number; empty until downloaded. */
  weaponInfo(): Map<number, { range: number; family: string; sub?: number; special?: number }> {
    try {
      const v = JSON.parse(this.getMeta("weaponInfo") ?? "null");
      return new Map(Object.entries(v?.weapons ?? {}).map(([k, w]) => [Number(k), w as { range: number; family: string; sub?: number; special?: number }]));
    } catch {
      return new Map();
    }
  }

  /** Medal names of every language loaded (meta "awards:<lang>"), each as { award id: name }. */
  awardTables(): Record<string, string>[] {
    return [...this.awardsByLang().values()];
  }

  awardsByLang(): Map<AppLang, Record<string, string>> {
    const out = new Map<AppLang, Record<string, string>>();
    for (const [lang, v] of this.metaByPrefix("awards:")) {
      if (!isAppLang(lang)) continue;
      try {
        const names = JSON.parse(v)?.names;
        if (names && typeof names === "object") out.set(lang, names);
      } catch { /* a broken entry is skipped */ }
    }
    return out;
  }

  replacePlayers(m: NormalizedMatch) {
    this.tx(() => {
      this.db.prepare("DELETE FROM players WHERE account_id = ? AND match_key = ?").run(m.accountId, m.key);
      this.db.prepare("UPDATE matches SET lang = ?, stage_image = ? WHERE account_id = ? AND key = ?")
        .run(m.lang, m.stageImage, m.accountId, m.key);
      this.insertPlayers(m);
    });
  }

  insertMatch(m: NormalizedMatch): boolean {
    return this.tx(() => {
      const res = this.db.prepare(
        `INSERT OR IGNORE INTO matches (account_id, key, played_at, mode, rule, stage_id, stage_name, stage_image,
          judgement, outcome, knockout, duration_sec, my_score, their_score, my_paint_ratio, xp_before, anarchy_rank,
          anarchy_points_delta, anarchy_power, fest_power, replay_code, weapon_id, weapon_name, kills, assists, deaths,
          specials, paint, lang, series_power, set_json, awards_json, series_json, their_paint_ratio)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        m.accountId, m.key, m.playedAt, m.mode, m.rule, m.stageId, m.stageName, m.stageImage,
        m.judgement, m.outcome, m.knockout, m.durationSec, m.myScore, m.theirScore, m.myPaintRatio, m.xpBefore,
        m.anarchyRank, m.anarchyPointsDelta, m.anarchyPower, m.festPower, m.replayCode, m.self.weaponId,
        m.self.weaponName, m.self.kills, m.self.assists, m.self.deaths, m.self.specials, m.self.paint, m.lang,
        m.seriesPower ?? null, m.set ? JSON.stringify(m.set) : null, JSON.stringify(m.awards ?? []),
        m.seriesEnd ? JSON.stringify(m.seriesEnd) : null, m.theirPaintRatio ?? null,
      );
      if (Number(res.changes) === 0) return false;
      this.insertPlayers(m);
      return true;
    });
  }

  /** When each match began, for an import (1.9.4): two matches at the same second are one. */
  startTimes(accountId: string): number[] {
    return (this.db.prepare("SELECT played_at FROM matches WHERE account_id = ?").all(accountId) as Row[]).map((r) => Date.parse(r.played_at as string));
  }

  /** The player's own id at SplatNet, in their last match; null before the first. */
  selfUid(accountId: string): string | null {
    const r = this.db.prepare("SELECT uid FROM players WHERE account_id = ? AND is_self = 1 AND uid IS NOT NULL ORDER BY match_key DESC LIMIT 1").get(accountId) as Row | undefined;
    return (r?.uid as string) ?? null;
  }

  /** Matches taken back (an import undone), with all that hangs on them. */
  deleteMatches(accountId: string, keys: string[]): number {
    let n = 0;
    this.tx(() => {
      const st = ["players", "mmr_entries", "reviews", "films", "film_notes", "film_views"].map((t) => this.db.prepare(`DELETE FROM ${t} WHERE account_id = ? AND match_key = ?`)), m = this.db.prepare("DELETE FROM matches WHERE account_id = ? AND key = ?");
      for (const k of keys) {
        for (const s of st) s.run(accountId, k);
        n += Number(m.run(accountId, k).changes);
      }
    });
    return n;
  }

  countMatches(f: Filters): number {
    const w = where(f);
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM matches m WHERE ${w.sql}`).get(...w.args) as { n: number }).n;
  }

  listMatches(f: Filters, page: { limit: number; offset: number }): MatchRow[] {
    const w = where(f);
    const rows = this.db.prepare(
      `SELECT m.*, e.value AS mmr FROM matches m
       LEFT JOIN mmr_entries e ON e.account_id = m.account_id AND e.match_key = m.key
       WHERE ${w.sql} ORDER BY m.played_at DESC LIMIT ? OFFSET ?`,
    ).all(...w.args, page.limit, page.offset) as Row[];
    return rows.map(toRow);
  }

  /** The results of the matches the filters keep, oldest first. */
  results(f: Filters): { key: string; playedAt: string; outcome: Outcome; stageName: string }[] {
    const w = where(f);
    return (this.db.prepare(`SELECT m.key, m.played_at, m.outcome, m.stage_name FROM matches m WHERE ${w.sql} ORDER BY m.played_at, m.key`).all(...w.args) as Row[])
      .map((r) => ({ key: r.key as string, playedAt: r.played_at as string, outcome: r.outcome as Outcome, stageName: r.stage_name as string }));
  }

  /** A match among its neighbours in time, oldest first, in the list the filters keep (1.9.4): the one before, the one after. */
  around(f: Filters, key: string, span = 4): { items: Near[]; at: number; pos: number; total: number } | null {
    const w = where(f), cols = "m.key, m.played_at, m.outcome, m.mode, m.rule, m.stage_id, m.stage_name";
    const me = this.db.prepare(`SELECT ${cols} FROM matches m WHERE ${w.sql} AND m.key = ?`).get(...w.args, key) as Row | undefined;
    if (!me) return null;
    const side = (op: "<" | ">", dir: "ASC" | "DESC") =>
      this.db.prepare(`SELECT ${cols} FROM matches m WHERE ${w.sql} AND (m.played_at, m.key) ${op} (?, ?) ORDER BY m.played_at ${dir}, m.key ${dir} LIMIT ?`)
        .all(...w.args, me.played_at as string, key, span) as Row[];
    const before = side("<", "DESC").reverse(), after = side(">", "ASC");
    const older = (this.db.prepare(`SELECT COUNT(*) AS n FROM matches m WHERE ${w.sql} AND (m.played_at, m.key) < (?, ?)`)
      .get(...w.args, me.played_at as string, key) as { n: number }).n;
    return {
      items: [...before, me, ...after].map((r) => ({
        key: r.key as string, playedAt: r.played_at as string, outcome: r.outcome as Near["outcome"], mode: r.mode as Near["mode"], rule: r.rule as Near["rule"],
        stageId: r.stage_id as string, stageName: r.stage_name as string,
      })),
      at: before.length, pos: older + 1, total: this.countMatches(f),
    };
  }

  /** Every match matching the filters, oldest first (analytics). */
  /** The 8 players of every match matching the filters, with the match outcome and length. */
  teamRows(f: Filters): TeamRow[] {
    // Eight rows per match: kept only as long as the memory is not needed elsewhere.
    const r = this.fresh(), narrow = f.weaponId || f.replayOnly || f.stageId || f.enemyWeaponId || f.allyWeaponId;
    const key = JSON.stringify([f.accountId, f.modes, f.rules, f.from, f.to, f.weaponId, f.replayOnly, f.stageId, f.enemyWeaponId, f.allyWeaponId]), whole = JSON.stringify([f.accountId, ...Array(9).fill(null)]);
    const had = r.team.get(key)?.deref();
    if (had) return had.slice();
    const all = narrow ? undefined : r.team.get(whole)?.deref();
    const l = all ? all.filter(keeps(f)) : shared(this.readTeam(f));
    r.team.set(key, new WeakRef(l));
    return l.slice();
  }

  /** The sub and the special of each weapon met (1.9.4), as last seen: a patch may change a kit. */
  kits(accountId: string): Map<string, { subId: string | null; specialId: string | null }> {
    const rows = this.db.prepare("SELECT weapon_id, sub_id, special_id, MAX(match_key) FROM players WHERE account_id = ? AND sub_id IS NOT NULL GROUP BY weapon_id").all(accountId) as Row[];
    return new Map(rows.map((r) => [r.weapon_id as string, { subId: (r.sub_id as string) ?? null, specialId: (r.special_id as string) ?? null }]));
  }
  /** The sub and the special of any weapon (1.9.6): as SplatNet gave them when it was met, from the game's tables otherwise. */
  kitOf(accountId: string): (weaponId: string) => { subId: string | null; specialId: string | null } | null {
    const met = this.kits(accountId), info = this.weaponInfo();
    return (id) => {
      const had = met.get(id);
      if (had) return had;
      let n = NaN;
      try {
        n = Number(/^Weapon-(\d+)$/.exec(atob(id))?.[1]);
      } catch { /* not one of the game's ids */ }
      const w = info.get(n);
      return w?.special === undefined ? null : { subId: w.sub === undefined ? null : btoa(`SubWeapon-${w.sub}`), specialId: btoa(`SpecialWeapon-${w.special}`) };
    };
  }

  private readTeam(f: Filters): TeamRow[] {
    const w = where(f);
    const rows = this.db.prepare(
      `SELECT p.match_key, p.team, p.is_self, p.uid, p.name, p.name_id, p.weapon_id, p.weapon_name, p.special_id, p.special_name, p.kills, p.assists,
         p.deaths, p.specials, p.paint, p.crown, m.outcome, m.rule, m.mode, m.duration_sec, m.played_at
       FROM matches m JOIN players p ON p.account_id = m.account_id AND p.match_key = m.key
       WHERE ${w.sql} ORDER BY m.played_at ASC, p.ord ASC`,
    ).all(...w.args) as Row[];
    return rows.map((r) => ({
      key: r.match_key as string,
      outcome: r.outcome as TeamRow["outcome"],
      rule: r.rule as TeamRow["rule"],
      mode: r.mode as TeamRow["mode"],
      durationSec: Number(r.duration_sec),
      playedAt: r.played_at as string,
      team: r.team as TeamRow["team"],
      isSelf: r.is_self === 1,
      uid: (r.uid as string) ?? null,
      name: r.name as string,
      nameId: (r.name_id as string) ?? null,
      weaponId: r.weapon_id as string,
      weaponName: r.weapon_name as string,
      specialId: (r.special_id as string) ?? null,
      specialName: (r.special_name as string) ?? null,
      kills: r.kills as number | null,
      assists: r.assists as number | null,
      deaths: r.deaths as number | null,
      specials: r.specials as number | null,
      paint: Number(r.paint ?? 0),
      crown: r.crown === 1,
    }));
  }

  /** Every crowned appearance (1.3.15), oldest first; since: an ISO date. */
  crownedPlayers(accountId: string, since?: string): { matchKey: string; name: string; nameId: string | null; uid: string | null; playedAt: string; isSelf: boolean }[] {
    return (this.db.prepare(
      `SELECT p.match_key, p.name, p.name_id, p.uid, p.is_self, m.played_at FROM players p
       JOIN matches m ON m.account_id = p.account_id AND m.key = p.match_key
       WHERE p.account_id = ? AND p.crown = 1 AND m.played_at >= ? ORDER BY m.played_at ASC, p.ord ASC`,
    ).all(accountId, since ?? "") as Row[]).map((r) => ({
      matchKey: r.match_key as string,
      name: r.name as string,
      nameId: (r.name_id as string) ?? null,
      uid: (r.uid as string) ?? null,
      playedAt: r.played_at as string,
      isSelf: r.is_self === 1,
    }));
  }

  /** Your own gear in every match matching the filters (for the build lab). */
  selfGearRows(f: Filters): LabRow[] {
    const w = where(f);
    const rows = this.db.prepare(
      `SELECT m.key, m.outcome, p.weapon_id, p.weapon_name, p.gear_json
       FROM matches m JOIN players p ON p.account_id = m.account_id AND p.match_key = m.key AND p.is_self = 1
       WHERE ${w.sql} ORDER BY m.played_at ASC`,
    ).all(...w.args) as Row[];
    return rows.map((r) => ({
      key: r.key as string,
      outcome: r.outcome as LabRow["outcome"],
      weaponId: r.weapon_id as string,
      weaponName: r.weapon_name as string,
      gear: parseGear(r.gear_json as string),
    }));
  }

  /** Your gear, stats and XP in every match matching the filters, oldest first (Builds, 1.3.20). */
  buildMatches(f: Filters): BuildRow[] {
    const r = this.fresh(), all = r.builds.get(f.accountId)?.deref() ?? shared(this.readBuilds(f.accountId)), keep = keeps(f);
    if (r.builds.get(f.accountId)?.deref() !== all) r.builds.set(f.accountId, new WeakRef(all));
    return all.filter((m) => keep(m) && (!f.weaponId || m.weaponId === f.weaponId));
  }

  private readBuilds(accountId: string): BuildRow[] {
    const w = where({ accountId });
    return (this.db.prepare(
      `SELECT m.key, m.played_at, m.mode, m.rule, m.stage_id, m.stage_name, m.outcome, m.duration_sec, m.xp_before, m.xp_after, m.anarchy_power, m.series_power,
         p.weapon_id, p.weapon_name, p.kills, p.deaths, p.specials, p.paint, p.gear_json
       FROM matches m JOIN players p ON p.account_id = m.account_id AND p.match_key = m.key AND p.is_self = 1
       WHERE ${w.sql} ORDER BY m.played_at ASC`,
    ).all(...w.args) as Row[]).map((r) => ({
      key: r.key as string,
      playedAt: r.played_at as string,
      mode: r.mode as BuildMatch["mode"],
      rule: r.rule as BuildMatch["rule"],
      stageId: r.stage_id as string,
      stageName: r.stage_name as string,
      outcome: r.outcome as BuildMatch["outcome"],
      durationSec: Number(r.duration_sec),
      xpBefore: (r.xp_before as number) ?? null,
      xpAfter: (r.xp_after as number) ?? null,
      anarchyPower: (r.anarchy_power as number) ?? null,
      seriesPower: (r.series_power as number) ?? null,
      weaponId: r.weapon_id as string,
      weaponName: r.weapon_name as string,
      kills: (r.kills as number) ?? null,
      deaths: (r.deaths as number) ?? null,
      specials: (r.specials as number) ?? null,
      paint: (r.paint as number) ?? null,
      gear: parseGear(r.gear_json as string),
    }));
  }

  /** The other players with this weapon in your matches (Builds, 1.3.20); outcome from their side, tricolor left out. */
  weaponOthers(f: Filters, weaponId: string): OtherRow[] {
    const w = where(f);
    return (this.db.prepare(
      `SELECT p.team, p.kills, p.deaths, p.specials, p.paint, p.gear_json, m.outcome, m.duration_sec, m.rule
       FROM matches m JOIN players p ON p.account_id = m.account_id AND p.match_key = m.key AND p.is_self = 0
       WHERE ${w.sql} AND p.weapon_id = ? AND m.rule != 'tricolor'`,
    ).all(...w.args, weaponId) as Row[]).map((r) => {
      const o = r.outcome as OtherRow["outcome"];
      return {
        outcome: r.team === "mine" || o === "excluded" ? o : o === "win" ? "loss" : "win",
        durationSec: Number(r.duration_sec),
        deaths: (r.deaths as number) ?? null,
        specials: (r.specials as number) ?? null,
        paint: (r.paint as number) ?? null,
        gear: parseGear(r.gear_json as string),
      };
    });
  }

  allMatches(f: Filters): MatchRow[] {
    const r = this.fresh();
    let all = r.matches.get(f.accountId);
    if (!all) {
      all = shared((this.db.prepare(
        `SELECT m.*, e.value AS mmr FROM matches m
         LEFT JOIN mmr_entries e ON e.account_id = m.account_id AND e.match_key = m.key
         WHERE m.account_id = ? ORDER BY m.played_at ASC`,
      ).all(f.accountId) as Row[]).map(toRow));
      r.matches.set(f.accountId, all);
    }
    const keep = keeps(f);
    return all.filter((m) => keep(m) && (!f.weaponId || m.weaponId === f.weaponId) && (!f.replayOnly || !!m.replayCode));
  }

  getMatch(accountId: string, key: string): (NormalizedMatch & { xpAfter: number | null; mmr: number | null; replayAt: string | null }) | null {
    const r = this.db.prepare(
      `SELECT m.*, e.value AS mmr FROM matches m
       LEFT JOIN mmr_entries e ON e.account_id = m.account_id AND e.match_key = m.key
       WHERE m.account_id = ? AND m.key = ?`,
    ).get(accountId, key) as Row | undefined;
    if (!r) return null;
    const players = (this.db.prepare(
      "SELECT * FROM players WHERE account_id = ? AND match_key = ? ORDER BY ord",
    ).all(accountId, key) as Row[]).map((p): NormalizedPlayer => ({
      team: p.team as NormalizedPlayer["team"],
      isSelf: p.is_self === 1,
      uid: (p.uid as string) ?? null,
      name: p.name as string,
      nameId: (p.name_id as string) ?? null,
      byname: (p.byname as string) ?? null,
      weaponId: p.weapon_id as string,
      weaponName: p.weapon_name as string,
      subId: (p.sub_id as string) ?? null,
      subName: p.sub_name as string,
      specialId: (p.special_id as string) ?? null,
      specialName: (p.special_name as string) ?? null,
      kills: (p.kills as number) ?? null,
      assists: (p.assists as number) ?? null,
      deaths: (p.deaths as number) ?? null,
      specials: (p.specials as number) ?? null,
      paint: p.paint as number,
      gear: parseGear(p.gear_json as string),
      nameplate: p.nameplate_json ? JSON.parse(p.nameplate_json as string) : null,
      crown: p.crown === 1,
    }));
    return {
      accountId,
      key,
      lang: appLangOf(r.lang as string),
      playedAt: r.played_at as string,
      mode: r.mode as NormalizedMatch["mode"],
      rule: r.rule as NormalizedMatch["rule"],
      stageId: r.stage_id as string,
      stageName: r.stage_name as string,
      stageImage: (r.stage_image as string) ?? null,
      judgement: r.judgement as NormalizedMatch["judgement"],
      outcome: r.outcome as NormalizedMatch["outcome"],
      knockout: (r.knockout as NormalizedMatch["knockout"]) ?? null,
      durationSec: r.duration_sec as number,
      myScore: (r.my_score as number) ?? null,
      theirScore: (r.their_score as number) ?? null,
      myPaintRatio: (r.my_paint_ratio as number) ?? null,
      theirPaintRatio: (r.their_paint_ratio as number) ?? null,
      xpBefore: (r.xp_before as number) ?? null,
      xpAfter: (r.xp_after as number) ?? null,
      anarchyRank: (r.anarchy_rank as string) ?? null,
      anarchyPointsDelta: (r.anarchy_points_delta as number) ?? null,
      anarchyPower: (r.anarchy_power as number) ?? null,
      seriesPower: (r.series_power as number) ?? null,
      set: parseSet(r.set_json),
      awards: parseAwards(r.awards_json),
      seriesEnd: parseSeriesEnd(r.series_json),
      festPower: (r.fest_power as number) ?? null,
      replayCode: (r.replay_code as string) ?? null,
      replayAt: (r.replay_at as string) ?? null,
      mmr: (r.mmr as number) ?? null,
      self: players.find((p) => p.isSelf)!,
      players,
    };
  }

  /** The players of a match with their place in SplatNet's list, which a film refers to (1.9.5). */
  seats(accountId: string, key: string): Seat[] {
    return (this.db.prepare("SELECT ord, team, is_self, uid, name, weapon_id, weapon_name, special_id, special_name, kills, assists, deaths, specials FROM players WHERE account_id = ? AND match_key = ? ORDER BY ord").all(accountId, key) as Row[])
      .map((r) => ({
        ord: Number(r.ord), team: r.team as string, isSelf: r.is_self === 1, uid: r.uid as string | null, name: r.name as string, weaponId: r.weapon_id as string, weaponName: r.weapon_name as string,
        specialId: r.special_id as string | null, specialName: r.special_name as string | null, kills: r.kills as number | null, assists: r.assists as number | null, deaths: r.deaths as number | null, specials: r.specials as number | null,
      }));
  }
  /** What was read on the game's picture during a match (1.9.5): the film, and the same in a few numbers. A key that starts with "w-" is
   * a match watched, which is not in the history. */
  saveFilm(accountId: string, key: string, via: string, film: unknown, digest: unknown, at: string) {
    if (key.startsWith("w-")) return void this.db.prepare("UPDATE watched SET via = ?, film = ?, digest = ? WHERE account_id = ? AND id = ?").run(via, JSON.stringify(film), JSON.stringify(digest), accountId, key);
    this.db.prepare("INSERT OR REPLACE INTO films (account_id, match_key, at, via, film, digest) VALUES (?, ?, ?, ?, ?, ?)").run(accountId, key, at, via, JSON.stringify(film), JSON.stringify(digest));
  }
  film(accountId: string, key: string): { at: string; via: string; film: unknown; digest: unknown } | null {
    const r = this.db.prepare(key.startsWith("w-") ? "SELECT at, via, film, digest FROM watched WHERE account_id = ? AND id = ?" : "SELECT at, via, film, digest FROM films WHERE account_id = ? AND match_key = ?").get(accountId, key) as Row | undefined;
    return r ? { at: r.at as string, via: r.via as string, film: JSON.parse(r.film as string), digest: JSON.parse(r.digest as string) } : null;
  }
  /** Every film but one, to look for the same situation elsewhere. */
  films(accountId: string, but: string): { key: string; film: unknown }[] {
    return (this.db.prepare("SELECT match_key, film FROM films WHERE account_id = ? AND match_key <> ?").all(accountId, but) as Row[]).map((r) => ({ key: r.match_key as string, film: JSON.parse(r.film as string) }));
  }
  /** The ways on the plan read in the recordings of a match, by player; and by `s` and the player whose recording it is, who the opened map showed (1.9.8). */
  trails(accountId: string, key: string): Record<string, number[][]> {
    const r = this.db.prepare("SELECT trails FROM film_trails WHERE account_id = ? AND match_key = ?").get(accountId, key) as Row | undefined;
    return r ? JSON.parse(r.trails as string) : {};
  }
  /** Keeps the way of one player; `null` for all of them: they go when the film is read again. */
  saveTrail(accountId: string, key: string, who: number | null, trail: number[][] = [], seen: number[][] | null = null) {
    if (who === null) return void this.db.prepare("DELETE FROM film_trails WHERE account_id = ? AND match_key = ?").run(accountId, key);
    this.db.prepare("INSERT OR REPLACE INTO film_trails (account_id, match_key, trails) VALUES (?, ?, ?)").run(accountId, key, JSON.stringify({ ...this.trails(accountId, key), [who]: trail, ...(seen ? { [`s${who}`]: seen } : {}) }));
  }
  /** The names known by the way the game writes them (1.9.6): in how many matches, `last` the latest one; a hundred for one the player typed. */
  /** The matches of the history with somebody of one of these names: on which side, with what, how it ended. */
  metAs(accountId: string, names: string[]): { name: string; uid: string | null; mate: boolean; weaponId: string; outcome: string; at: string }[] {
    if (!names.length) return [];
    return (this.db.prepare(`SELECT p.name, p.uid, p.team, p.weapon_id, m.outcome, m.played_at FROM players p JOIN matches m ON m.account_id = p.account_id AND m.key = p.match_key
      WHERE p.account_id = ? AND p.is_self = 0 AND p.name IN (${names.map(() => "?").join(", ")}) ORDER BY m.played_at DESC`).all(accountId, ...names) as Row[])
      .map((r) => ({ name: r.name as string, uid: (r.uid as string | null) ?? null, mate: r.team === "mine", weaponId: r.weapon_id as string, outcome: r.outcome as string, at: r.played_at as string }));
  }
  /** Every name met in the history, each once. */
  namesMet(): string[] {
    return (this.db.prepare("SELECT DISTINCT name FROM players WHERE is_self = 0 AND name <> ''").all() as { name: string }[]).map((r) => r.name);
  }
  namePics(): { id: number; name: string; w: number; px: string; n: number; last: string }[] {
    return this.db.prepare("SELECT id, name, w, px, n, last FROM name_pics").all() as never;
  }
  /** Keeps a name as it is written, or counts one more match for it; `id` null for a new one. The oldest ones go when there are too many. */
  saveNamePic(id: number | null, p: { name: string; w: number; px: string; n: number; last: string }, at: string) {
    if (id !== null) return void this.db.prepare("UPDATE name_pics SET name = ?, n = ?, last = ?, at = ? WHERE id = ?").run(p.name, p.n, p.last, at, id);
    this.db.prepare("INSERT INTO name_pics (name, w, px, n, last, at) VALUES (?, ?, ?, ?, ?, ?)").run(p.name, p.w, p.px, p.n, p.last, at);
    this.db.prepare("DELETE FROM name_pics WHERE id NOT IN (SELECT id FROM name_pics ORDER BY n > 1 DESC, at DESC LIMIT 700)").run();
  }
  dropFilm(accountId: string, key: string): boolean {
    this.saveTrail(accountId, key, null);
    return Number(this.db.prepare("DELETE FROM films WHERE account_id = ? AND match_key = ?").run(accountId, key).changes) > 0;
  }
  /** What the player put on a film: their notes, in the order of the match, and the other recordings that show it. */
  filmExtra(accountId: string, key: string, what: "notes" | "views"): unknown[] {
    const r = this.db.prepare(key.startsWith("w-") ? `SELECT ${what} AS v FROM watched WHERE account_id = ? AND id = ?` : `SELECT ${what} AS v FROM film_${what} WHERE account_id = ? AND match_key = ?`).get(accountId, key) as Row | undefined;
    return r ? JSON.parse(r.v as string) : [];
  }
  saveFilmExtra(accountId: string, key: string, what: "notes" | "views", list: unknown[]) {
    if (key.startsWith("w-")) return void this.db.prepare(`UPDATE watched SET ${what} = ? WHERE account_id = ? AND id = ?`).run(JSON.stringify(list), accountId, key);
    if (list.length) this.db.prepare(`INSERT OR REPLACE INTO film_${what} (account_id, match_key, ${what}) VALUES (?, ?, ?)`).run(accountId, key, JSON.stringify(list));
    else this.db.prepare(`DELETE FROM film_${what} WHERE account_id = ? AND match_key = ?`).run(accountId, key);
  }
  /** The boards drawn on the plans, the latest first. */
  boards(accountId: string): { id: string; at: string; board: unknown }[] {
    return (this.db.prepare("SELECT id, at, board FROM boards WHERE account_id = ? ORDER BY at DESC").all(accountId) as Row[]).map((r) => ({ id: r.id as string, at: r.at as string, board: JSON.parse(r.board as string) }));
  }
  board(accountId: string, id: string): unknown {
    const r = this.db.prepare("SELECT board FROM boards WHERE account_id = ? AND id = ?").get(accountId, id) as Row | undefined;
    return r ? JSON.parse(r.board as string) : null;
  }
  saveBoard(accountId: string, id: string, at: string, board: unknown) {
    this.db.prepare("INSERT OR REPLACE INTO boards (account_id, id, at, board) VALUES (?, ?, ?, ?)").run(accountId, id, at, JSON.stringify(board));
  }
  dropBoard(accountId: string, id: string): boolean {
    return Number(this.db.prepare("DELETE FROM boards WHERE account_id = ? AND id = ?").run(accountId, id).changes) > 0;
  }

  /** The matches watched, the latest first: what is known of each. */
  watched(accountId: string, id?: string): { id: string; at: string; info: unknown }[] {
    const rows = id ? this.db.prepare("SELECT id, at, info FROM watched WHERE account_id = ? AND id = ?").all(accountId, id) : this.db.prepare("SELECT id, at, info FROM watched WHERE account_id = ? ORDER BY at DESC").all(accountId);
    return (rows as Row[]).map((r) => ({ id: r.id as string, at: r.at as string, info: JSON.parse(r.info as string) }));
  }
  /** Keeps a match watched, or changes what is known of it. `film`: with the digest, for a new one. */
  saveWatched(accountId: string, id: string, info: unknown, made?: { at: string; via: string; film: unknown; digest: unknown }) {
    if (made) this.db.prepare("INSERT OR REPLACE INTO watched (account_id, id, at, info, via, film, digest) VALUES (?, ?, ?, ?, ?, ?, ?)").run(accountId, id, made.at, JSON.stringify(info), made.via, JSON.stringify(made.film), JSON.stringify(made.digest));
    else this.db.prepare("UPDATE watched SET info = ? WHERE account_id = ? AND id = ?").run(JSON.stringify(info), accountId, id);
  }
  dropWatched(accountId: string, id: string): boolean {
    this.saveTrail(accountId, id, null);
    return Number(this.db.prepare("DELETE FROM watched WHERE account_id = ? AND id = ?").run(accountId, id).changes) > 0;
  }
  /** The digests of every film, by match. */
  digests(accountId: string): Map<string, unknown> {
    return new Map((this.db.prepare("SELECT match_key, digest FROM films WHERE account_id = ?").all(accountId) as Row[]).map((r) => [r.match_key as string, JSON.parse(r.digest as string)]));
  }

  playerCount(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM players").get() as { n: number }).n;
  }

  setXpAfter(accountId: string, key: string, xp: number | null) {
    this.db.prepare("UPDATE matches SET xp_after = ? WHERE account_id = ? AND key = ?").run(xp, accountId, key);
  }

  xMatchesByRule(accountId: string, rule: Rule): { key: string; playedAt: string; xpBefore: number | null; xpAfter: number | null }[] {
    return this.allMatches({ accountId, modes: ["x"], rules: [rule] });
  }

  /** Key of the stored match played nearest to playedAt, if it is within toleranceSec. */
  findMatchNear(accountId: string, playedAt: string, toleranceSec: number): string | null {
    const near = this.nearest(accountId, playedAt);
    return near && near.sec <= toleranceSec ? near.key : null;
  }

  /** Seconds between playedAt and the nearest stored match (null when there is none or the time is invalid). */
  nearestMatchSec(accountId: string, playedAt: string): number | null {
    return this.nearest(accountId, playedAt)?.sec ?? null;
  }

  private nearest(accountId: string, playedAt: string): { key: string; sec: number } | null {
    const t = Date.parse(playedAt);
    if (Number.isNaN(t)) return null;
    const iso = new Date(t).toISOString();
    const r = this.db.prepare(
      `SELECT key, ABS(julianday(played_at) - julianday(?)) * 86400 AS sec FROM matches
       WHERE account_id = ? ORDER BY sec LIMIT 1`,
    ).get(iso, accountId) as { key: string; sec: number } | undefined;
    return r ? { key: r.key, sec: Math.round(r.sec) } : null;
  }

  /** The stored match whose key starts with a "yyyymmddThhmmss" timestamp, if exactly one. */
  findMatchByTimestamp(accountId: string, ts: string): string | null {
    const rows = this.db.prepare("SELECT key FROM matches WHERE account_id = ? AND key LIKE ? LIMIT 2")
      .all(accountId, `${ts}_%`) as { key: string }[];
    return rows.length === 1 ? rows[0].key : null;
  }

  /** Wins and losses per "stageId|rule" (private battles and excluded results left out). */
  stageRuleRecords(accountId: string): Map<string, { w: number; l: number }> {
    const rows = this.db.prepare(
      `SELECT stage_id, rule, SUM(outcome = 'win') AS w, SUM(outcome = 'loss') AS l FROM matches
       WHERE account_id = ? AND mode != 'private' GROUP BY stage_id, rule`,
    ).all(accountId) as Row[];
    return new Map(rows.map((r) => [`${r.stage_id}|${r.rule}`, { w: Number(r.w), l: Number(r.l) }]));
  }

  /** Other players' appearances, newest first. pattern is a LIKE pattern with "\\" as escape character. */
  searchPlayerRows(accountId: string, pattern: string, limit = 2000): PlayerHit[] {
    return (this.db.prepare(
      `SELECT p.uid, p.name, p.name_id, p.byname, p.team, p.nameplate_json, m.played_at FROM players p
       JOIN matches m ON m.account_id = p.account_id AND m.key = p.match_key
       WHERE p.account_id = ?1 AND p.is_self = 0 AND (p.name LIKE ?2 ESCAPE '\\' OR p.byname LIKE ?2 ESCAPE '\\'
         OR (p.name || '#' || COALESCE(p.name_id, '')) LIKE ?2 ESCAPE '\\')
       ORDER BY m.played_at DESC LIMIT ?3`,
    ).all(accountId, pattern, limit) as Row[]).map(toHit);
  }

  /** Every appearance of one player: id is their uid, or "n:<name>#<tag>" when SplatNet gave no uid. */
  playerRows(accountId: string, id: string): (PlayerHit & { matchKey: string; weaponId: string; weaponName: string; outcome: string; crown: boolean })[] {
    const byName = id.startsWith("n:");
    const [name, nameId] = byName ? splitTag(id.slice(2)) : ["", ""];
    const rows = this.db.prepare(
      `SELECT p.uid, p.name, p.name_id, p.byname, p.team, p.nameplate_json, p.match_key, p.weapon_id, p.weapon_name,
         p.crown, m.played_at, m.outcome FROM players p
       JOIN matches m ON m.account_id = p.account_id AND m.key = p.match_key
       WHERE p.account_id = ? AND p.is_self = 0 AND ${byName ? "p.name = ? AND COALESCE(p.name_id, '') = ?" : "p.uid = ?"}
       ORDER BY m.played_at DESC`,
    ).all(accountId, ...(byName ? [name, nameId] : [id])) as Row[];
    return rows.map((r) => ({
      ...toHit(r),
      matchKey: r.match_key as string,
      weaponId: r.weapon_id as string,
      weaponName: r.weapon_name as string,
      outcome: r.outcome as string,
      crown: r.crown === 1,
    }));
  }

  teams(accountId: string): UserTeam[] {
    const teams = this.db.prepare("SELECT id, name, event, created_at FROM teams WHERE account_id = ? ORDER BY id").all(accountId) as Row[];
    const members = this.db.prepare("SELECT player_id, name, name_id, sub FROM team_members WHERE team_id = ? ORDER BY sub, name COLLATE NOCASE");
    return teams.map((t) => ({
      id: Number(t.id),
      name: t.name as string,
      event: (t.event as string) || null,
      createdAt: t.created_at as string,
      members: (members.all(Number(t.id)) as Row[]).map((m) => ({
        id: m.player_id as string, name: m.name as string, nameId: (m.name_id as string) ?? null, sub: Number(m.sub) === 1,
      })),
    }));
  }

  /** Creates the team (id null) or replaces its name, event and members. Returns its id, or null if not found. */
  saveTeam(accountId: string, id: number | null, team: { name: string; event: string | null; members: UserTeam["members"] }): number | null {
    let out: number | null = id;
    this.tx(() => {
      if (id == null) {
        const r = this.db.prepare("INSERT INTO teams (account_id, name, event, created_at) VALUES (?, ?, ?, ?)")
          .run(accountId, team.name, team.event, new Date().toISOString());
        out = Number(r.lastInsertRowid);
      } else {
        const r = this.db.prepare("UPDATE teams SET name = ?, event = ? WHERE id = ? AND account_id = ?").run(team.name, team.event, id, accountId);
        if (!Number(r.changes)) {
          out = null;
          return;
        }
        this.db.prepare("DELETE FROM team_members WHERE team_id = ?").run(id);
      }
      const ins = this.db.prepare("INSERT OR IGNORE INTO team_members (team_id, player_id, name, name_id, sub) VALUES (?, ?, ?, ?, ?)");
      for (const m of team.members) ins.run(out, m.id, m.name, m.nameId, m.sub ? 1 : 0);
    });
    return out;
  }

  deleteTeam(accountId: string, id: number): boolean {
    return Number(this.db.prepare("DELETE FROM teams WHERE id = ? AND account_id = ?").run(id, accountId).changes) > 0;
  }

  matchRows(accountId: string, keys: string[]): MatchRow[] {
    if (!keys.length) return [];
    const rows = this.db.prepare(
      `SELECT m.*, e.value AS mmr FROM matches m
       LEFT JOIN mmr_entries e ON e.account_id = m.account_id AND e.match_key = m.key
       WHERE m.account_id = ? AND m.key IN (${keys.map(() => "?").join(",")}) ORDER BY m.played_at DESC`,
    ).all(accountId, ...keys) as Row[];
    return rows.map(toRow);
  }

  /** The weapons the player used, most played first. */
  weaponCounts(accountId: string): { weaponId: string; weaponName: string; n: number }[] {
    return (this.db.prepare(
      `SELECT weapon_id, MAX(weapon_name) AS weapon_name, COUNT(*) AS n FROM matches WHERE account_id = ?
       GROUP BY weapon_id ORDER BY n DESC`,
    ).all(accountId) as Row[]).map((r) => ({ weaponId: r.weapon_id as string, weaponName: r.weapon_name as string, n: Number(r.n) }));
  }

  /** When the latest stored match was played, any mode, or null (1.3.26: session goals). */
  latestMatchAt(accountId: string): string | null {
    const r = this.db.prepare("SELECT MAX(played_at) AS t FROM matches WHERE account_id = ?").get(accountId) as Row | undefined;
    return (r?.t as string | null | undefined) ?? null;
  }

  /** When the latest stored Anarchy match was played, or null. */
  latestAnarchyAt(accountId: string): string | null {
    const r = this.db.prepare(
      "SELECT MAX(played_at) AS t FROM matches WHERE account_id = ? AND mode IN ('anarchy_series', 'anarchy_open')",
    ).get(accountId) as Row | undefined;
    return (r?.t as string | null | undefined) ?? null;
  }

  /** Latest stored match among these modes (1.3.15: missed matches, for every SplatNet list). */
  /** How many matches of each kind since a date: what this player plays (1.9.3). */
  playsOf(accountId: string, since: string): { x: number; anarchy: number; turf: number; private: number } {
    const n = Object.fromEntries((this.db.prepare("SELECT mode, COUNT(*) AS n FROM matches WHERE account_id = ? AND played_at >= ? GROUP BY mode").all(accountId, since) as Row[]).map((r) => [r.mode as string, r.n as number]));
    return { x: n.x ?? 0, anarchy: (n.anarchy_series ?? 0) + (n.anarchy_open ?? 0), turf: (n.turf ?? 0) + (n.fest ?? 0), private: n.private ?? 0 };
  }

  /** The hours (ms) of the matches of these modes since a date: the player's pace (1.9.3). */
  playedSince(accountId: string, modes: string[], since: string): number[] {
    return (this.db.prepare(`SELECT played_at AS t FROM matches WHERE account_id = ? AND played_at >= ? AND mode IN (${modes.map(() => "?").join(", ")})`).all(accountId, since, ...modes) as Row[]).map((r) => Date.parse(r.t as string));
  }

  latestAt(accountId: string, modes: string[]): string | null {
    const r = this.db.prepare(
      `SELECT MAX(played_at) AS t FROM matches WHERE account_id = ? AND mode IN (${modes.map(() => "?").join(", ")})`,
    ).get(accountId, ...modes) as Row | undefined;
    return (r?.t as string | null | undefined) ?? null;
  }

  /** How many of these match keys are stored matches of these modes. */
  countIn(accountId: string, keys: string[], modes: string[]): number {
    let n = 0;
    for (let i = 0; i < keys.length; i += 500) {
      const part = keys.slice(i, i + 500);
      const r = this.db.prepare(
        `SELECT COUNT(*) AS n FROM matches WHERE account_id = ? AND mode IN (${modes.map(() => "?").join(", ")})
         AND key IN (${part.map(() => "?").join(", ")})`,
      ).get(accountId, ...modes, ...part) as Row;
      n += Number(r.n);
    }
    return n;
  }

  /** How many of these match keys are stored Anarchy matches. */
  countAnarchy(accountId: string, keys: string[]): number {
    let n = 0;
    for (let i = 0; i < keys.length; i += 500) {
      const part = keys.slice(i, i + 500);
      const r = this.db.prepare(
        `SELECT COUNT(*) AS n FROM matches WHERE account_id = ? AND mode IN ('anarchy_series', 'anarchy_open')
         AND key IN (${part.map(() => "?").join(", ")})`,
      ).get(accountId, ...part) as Row;
      n += Number(r.n);
    }
    return n;
  }

  /** When the latest stored match ended (start + duration), or null. */
  lastMatchEnd(accountId: string): string | null {
    const r = this.db.prepare(
      "SELECT played_at, duration_sec FROM matches WHERE account_id = ? ORDER BY played_at DESC LIMIT 1",
    ).get(accountId) as Row | undefined;
    if (!r) return null;
    return new Date(Date.parse(r.played_at as string) + Number(r.duration_sec ?? 0) * 1000).toISOString();
  }

  upsertReview(accountId: string, key: string, sessionId: string, reason: string) {
    this.db.prepare("INSERT OR IGNORE INTO reviews (account_id, match_key, session_id, reason) VALUES (?, ?, ?, ?)")
      .run(accountId, key, sessionId, reason);
  }

  /** False when the match is not in the review list of this account. */
  setReview(accountId: string, key: string, done: boolean, note: string | null): boolean {
    const r = this.db.prepare("UPDATE reviews SET done = ?, note = ? WHERE account_id = ? AND match_key = ?")
      .run(done ? 1 : 0, note, accountId, key) as { changes: number | bigint };
    return Number(r.changes) > 0;
  }

  reviewsOf(accountId: string, sessionId: string): { key: string; reason: string; done: boolean; note: string | null }[] {
    return (this.db.prepare("SELECT match_key, reason, done, note FROM reviews WHERE account_id = ? AND session_id = ?")
      .all(accountId, sessionId) as Row[]).map((r) => ({
        key: r.match_key as string,
        reason: r.reason as string,
        done: r.done === 1,
        note: (r.note as string) ?? null,
      }));
  }

  setJournal(accountId: string, target: string, feel: string | null, tag: string | null, at: string) {
    this.db.prepare(
      `INSERT INTO journal (account_id, target, feel, tag, at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET feel = excluded.feel, tag = excluded.tag, at = excluded.at`,
    ).run(accountId, target, feel, tag, at);
  }

  journal(accountId: string): { target: string; feel: string | null; tag: string | null; at: string }[] {
    return (this.db.prepare("SELECT target, feel, tag, at FROM journal WHERE account_id = ?").all(accountId) as Row[])
      .map((r) => ({
        target: r.target as string,
        feel: (r.feel as string) ?? null,
        tag: (r.tag as string) ?? null,
        at: r.at as string,
      }));
  }

  alertSent(accountId: string, key: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM alerts_sent WHERE account_id = ? AND alert_key = ?").get(accountId, key);
  }

  markAlert(accountId: string, key: string, at: string, title: string, body: string) {
    this.db.prepare("INSERT OR IGNORE INTO alerts_sent (account_id, alert_key, at, title, body) VALUES (?, ?, ?, ?, ?)")
      .run(accountId, key, at, title, body);
  }

  recentAlerts(accountId: string, limit: number): { key: string; at: string; title: string; body: string }[] {
    return (this.db.prepare(
      "SELECT alert_key, at, title, body FROM alerts_sent WHERE account_id = ? ORDER BY at DESC LIMIT ?",
    ).all(accountId, limit) as Row[]).map((r) => ({
      key: r.alert_key as string,
      at: r.at as string,
      title: (r.title as string) ?? "",
      body: (r.body as string) ?? "",
    }));
  }

  countReplayCodes(accountId: string): number {
    const r = this.db.prepare("SELECT COUNT(*) AS n FROM matches WHERE account_id = ? AND replay_code IS NOT NULL")
      .get(accountId) as { n: number };
    return r.n;
  }

  /** A match's replay code; `at` is kept from the first time this code was seen (a new code starts again). */
  setReplay(accountId: string, key: string, code: string, at = new Date()) {
    this.db.prepare(
      `UPDATE matches SET replay_at = CASE WHEN replay_code = ? AND replay_at IS NOT NULL THEN replay_at ELSE ? END,
         replay_code = ? WHERE account_id = ? AND key = ?`,
    ).run(code, at.toISOString(), code, accountId, key);
  }

  setMmr(accountId: string, key: string, value: number) {
    if (!Number.isFinite(value) || value < 1000 || value > 4000) throw new RangeError("MMR must be between 1000 and 4000");
    if (!this.hasMatch(accountId, key)) throw new RangeError("Unknown match");
    this.db.prepare(
      `INSERT INTO mmr_entries (account_id, match_key, value, source, entered_at) VALUES (?, ?, ?, 'inksight', ?)
       ON CONFLICT(account_id, match_key) DO UPDATE SET value = excluded.value, entered_at = excluded.entered_at`,
    ).run(accountId, key, value, new Date().toISOString());
  }

  mmrPoints(accountId: string, rule?: Rule): { key: string; playedAt: string; rule: Rule; value: number }[] {
    const rows = this.db.prepare(
      `SELECT m.key, m.played_at, m.rule, e.value FROM mmr_entries e
       JOIN matches m ON m.account_id = e.account_id AND m.key = e.match_key
       WHERE e.account_id = ? ${rule ? "AND m.rule = ?" : ""} ORDER BY m.played_at ASC`,
    ).all(...(rule ? [accountId, rule] : [accountId])) as Row[];
    return rows.map((r) => ({ key: r.key as string, playedAt: r.played_at as string, rule: r.rule as Rule, value: r.value as number }));
  }

  /** One name of the lexicon in this language, else in the one it was learned in. */
  nameOf(kind: string, key: string, lang: AppLang): string | null {
    const r = this.db.prepare("SELECT name FROM lexicon_names WHERE kind = ? AND key = ? ORDER BY lang = ? DESC LIMIT 1").get(kind, key, lang) as Row | undefined;
    return (r?.name as string) ?? null;
  }
  upsertNames(lang: AppLang, names: { kind: string; key: string; name: string }[]) {
    const st = this.db.prepare(
      "INSERT INTO lexicon_names (kind, key, lang, name) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET name = excluded.name",
    );
    this.tx(() => {
      for (const n of names) if (n.key && n.name) st.run(n.kind, n.key, lang, n.name);
    });
  }

  /** Adds names without replacing those already known (SplatNet's own names win). */
  insertMissingNames(lang: AppLang, names: { kind: string; key: string; name: string }[]) {
    const st = this.db.prepare("INSERT OR IGNORE INTO lexicon_names (kind, key, lang, name) VALUES (?, ?, ?, ?)");
    this.tx(() => {
      for (const n of names) if (n.key && n.name) st.run(n.kind, n.key, lang, n.name);
    });
  }

  upsertImages(images: { kind: string; key: string; img: string }[]) {
    const st = this.db.prepare(
      "INSERT INTO lexicon_images (kind, key, img) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET img = excluded.img",
    );
    this.tx(() => {
      for (const i of images) if (i.key && i.img) st.run(i.kind, i.key, i.img);
    });
  }

  /** Every learned name ("kind|key|lang") and image ("kind|key"). Small (a few thousand rows at most). */
  lexicon(): Lexicon {
    const names = new Map<string, string>();
    for (const r of this.db.prepare("SELECT kind, key, lang, name FROM lexicon_names").all() as Row[]) {
      names.set(`${r.kind}|${r.key}|${r.lang}`, r.name as string);
    }
    const images = new Map<string, string>();
    for (const r of this.db.prepare("SELECT kind, key, img FROM lexicon_images").all() as Row[]) {
      images.set(`${r.kind}|${r.key}`, r.img as string);
    }
    return { names, images, titles: titleTables(this.metaByPrefix("titles:")), awards: this.awardsByLang() };
  }

  /** Languages the stored matches were fetched in. */
  matchLangs(): AppLang[] {
    const out = new Set<AppLang>();
    for (const r of this.db.prepare("SELECT DISTINCT lang FROM matches WHERE lang IS NOT NULL").all() as Row[]) {
      out.add(appLangOf(r.lang as string));
    }
    return [...out];
  }

  /** Meta values whose key starts with the prefix, keyed by the rest of the key. */
  metaByPrefix(prefix: string): Map<string, string> {
    const out = new Map<string, string>();
    for (const r of this.db.prepare("SELECT k, v FROM meta WHERE k >= ? AND k < ?").all(prefix, prefix + "\uffff") as Row[]) {
      out.set(String(r.k).slice(prefix.length), r.v as string);
    }
    return out;
  }

  getMeta(k: string): string | null {
    const r = this.db.prepare("SELECT v FROM meta WHERE k = ?").get(k) as { v: string } | undefined;
    if (!r) return null;
    return isSealed(r.v) && SECRET_META.includes(k) ? this.vault?.open(r.v, k) ?? null : r.v;
  }

  deleteMeta(k: string) {
    this.db.prepare("DELETE FROM meta WHERE k = ?").run(k);
  }

  setMeta(k: string, v: string) {
    this.db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v")
      .run(k, this.vault && SECRET_META.includes(k) ? this.vault.seal(v, k) : v);
  }

  /**
   * Seals the settings still in plain text (before 1.9.3). How many. The database keeps old values in the pages it no
   * longer uses: the whole table is written again with its pages wiped, then the free pages, then the journal.
   */
  sealSecrets(): number {
    const all = this.db.prepare("SELECT k, v FROM meta").all() as { k: string; v: string }[];
    const plain = this.vault ? all.filter((r) => SECRET_META.includes(r.k) && !isSealed(r.v)) : [];
    if (!plain.length) return 0;
    const pragma = (name: string) => Number(Object.values(this.db.prepare(`PRAGMA ${name}`).get() as Row)[0]);
    const usual = pragma("secure_delete");
    this.db.exec("PRAGMA secure_delete = ON");
    try {
      this.tx(() => {
        this.db.exec("DELETE FROM meta");
        const put = this.db.prepare("INSERT INTO meta (k, v) VALUES (?, ?)");
        for (const r of all) put.run(r.k, plain.includes(r) ? this.vault!.seal(r.v, r.k) : r.v);
        // Taken and given back: a page is wiped when it is given back.
        this.db.exec("CREATE TABLE wipe (b BLOB)");
        const size = pragma("page_size"), fill = this.db.prepare("INSERT INTO wipe (b) VALUES (zeroblob(?))");
        for (let left = pragma("freelist_count"); left > 0; left = pragma("freelist_count")) fill.run(Math.min(left, 256) * size);
        this.db.exec("DROP TABLE wipe");
      });
      this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    } finally {
      this.db.exec(`PRAGMA secure_delete = ${usual}`);
    }
    return plain.length;
  }

  logSync(e: SyncLogEntry) {
    this.db.prepare(
      "INSERT INTO sync_log (at, account_id, kind, fetched, skipped, failed, error) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(new Date().toISOString(), e.accountId, e.kind, e.fetched ?? null, e.skipped ?? null, e.failed ?? null, e.error ?? null);
  }

  /** The last sync that worked, and the first failure since then (1.9.3); null when nothing is wrong. */
  outage(accountId: string): { lastOk: string | null; since: string | null } {
    const ok = this.db.prepare("SELECT id, at FROM sync_log WHERE account_id = ? AND kind = 'sync' ORDER BY id DESC LIMIT 1").get(accountId) as Row | undefined;
    const bad = this.db.prepare("SELECT at FROM sync_log WHERE account_id = ? AND id > ? AND kind LIKE 'error:%' ORDER BY id LIMIT 1").get(accountId, (ok?.id as number) ?? 0) as Row | undefined;
    return { lastOk: (ok?.at as string) ?? null, since: (bad?.at as string) ?? null };
  }

  recentSyncLog(limit = 50): Row[] {
    return this.db.prepare("SELECT * FROM sync_log ORDER BY id DESC LIMIT ?").all(limit) as Row[];
  }
}

const parsedTitles = new Map<string, { raw: string; table: TitleTable }>();
/** Title tables stored by the datamine refresh, parsed once per stored version. */
function titleTables(raw: Map<string, string>): Map<AppLang, TitleTable> {
  const out = new Map<AppLang, TitleTable>();
  for (const [lang, v] of raw) {
    if (!isAppLang(lang)) continue;
    const hit = parsedTitles.get(lang);
    if (hit && hit.raw === v) {
      out.set(lang, hit.table);
      continue;
    }
    try {
      const table = JSON.parse(v)?.table as TitleTable;
      if (table?.adj && table?.subj) {
        parsedTitles.set(lang, { raw: v, table });
        out.set(lang, table);
      }
    } catch { /* corrupt: skip that language */ }
  }
  return out;
}
