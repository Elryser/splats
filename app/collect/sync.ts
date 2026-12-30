import type { Repo } from "../db/repo.ts";
import type { Archive } from "./archive.ts";
import type { Logger } from "../log.ts";
import { type RawProfile, SourceError, type SplatnetSource, stopsAll } from "./source.ts";
import { type Cause, causeOf } from "./classify.ts";
import { imageKey } from "../images/cache.ts";
import { matchKey } from "./match_key.ts";
import { attachReplays } from "./replays.ts";
import { normalizeVs } from "./normalize.ts";
import { isWatched, type Result, watchedResult } from "../studio/result.ts";
import { recomputeXp } from "./xp.ts";
import { learn } from "../lexicon/learn.ts";
import type { ImageCache } from "../images/cache.ts";
import { type AnarchyGap, readGaps } from "../analyze/rank_points.ts";
import type { AppLang } from "../lang.ts";

export type SyncState = "idle" | "syncing" | "ok" | "auth_broken" | "network_error" | "paused";
export type SyncStatus = {
  state: SyncState;
  lastSyncAt: string | null;
  lastError: string | null;
  /** What went wrong (1.9.3): "upstream" when Nintendo answers but refuses or has changed, not the same news as "network". */
  reason: string | null;
  /** Whose fault it is (1.9.3), for the player: the banner and the page that explains. */
  cause: Cause | null;
  nextRunAt: string | null;
  matchesStored: number;
  progress: { done: number; total: number } | null;
  /** A match ended less than ACTIVE_MS ago: SPLATS looks for the next one every minute. */
  fastCheck: boolean;
};
export type SyncResult = { fetched: number; skipped: number; failed: number; newKeys: string[] };

const BACKOFF_MIN = [5, 10, 20, 40, 60];
/** nxapi said "too many attempts": it is left alone this long, whoever presses the button, a new sign-in or a restart included (1.9.9). */
const HOLD_MS = 15 * 60_000, HOLD_KEY = "nxapiHold";
const RECORDS_EVERY_MS = 6 * 3600_000;
const MINUTE = 60_000;
/** While playing, a light check (the latest battles list only) this often, so stop-loss alerts come quickly. */
export const FAST_CHECK_MS = MINUTE;
/** "Playing": the last match ended less than this long ago (a match plus the lobby fits well inside). */
const ACTIVE_MS = 12 * MINUTE;
/** On air (1.6), so that the players' table comes soon after a map. */
export const LIVE_CHECK_MS = 30_000;

export type SyncDeps = {
  repo: Repo;
  archive: Archive;
  source: SplatnetSource;
  accountId: string;
  log: Logger;
  intervalMin: number;
  now?: () => number;
  onNewMatches?: (keys: string[]) => void;
  /** 1.8: a private battle listed by SplatNet although the account did not play it: a spectator of the room. */
  onWatched?: (r: Result) => void;
  images?: ImageCache | null;
  /** 1.6: the studio is on air: the next match is looked for every 30 seconds. */
  live?: () => boolean;
};

/** SplatNet's lists (each keeps its latest 50 matches) and the modes they hold (1.3.15). Splatfest battles are left
 *  out: they are listed with the others, so a gap there cannot be told. */
export const MISSED_GROUPS: { group: MissedGroup; modes: string[] }[] = [
  { group: "x", modes: ["x"] },
  { group: "anarchy", modes: ["anarchy_series", "anarchy_open"] },
  { group: "turf", modes: ["turf"] },
  { group: "private", modes: ["private"] },
  { group: "challenge", modes: ["challenge"] },
];
export type MissedGroup = "x" | "anarchy" | "turf" | "private" | "challenge";
/** Matches missed between two syncs in one list: after `from` (the last one stored), before `to`. */
export type Missed = { group: MissedGroup; from: string; to: string; at: string };

export function readMissed(raw: string | null): Missed[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((g) => g && typeof g.from === "string" && typeof g.to === "string" && typeof g.group === "string") : [];
  } catch {
    return [];
  }
}

/** SplatNet lists 50 private battles: older ones never come back. */
const MAX_WATCHED = 100;
/** So many new matches, and not one that could be read. */
const NONE_READ = 3;

export class SyncService {
  private state: SyncState = "idle";
  private lastSyncAt: string | null = null;
  private lastError: string | null = null;
  private reason: string | null = null;
  private cause: Cause | null = null;
  private nextRunAt: number | null = null;
  private failures = 0;
  private paused = false;
  private lastReplaySummary = "";
  private readonly warnedReplays = new Set<string>();
  private running: Promise<SyncResult> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Set by stop(): a run in flight ends quietly and schedules nothing. */
  private stopped = false;
  private progress: SyncStatus["progress"] = null;
  private fast = false;
  /** Matches whose detail failed in the last full sync: the quick checks do not count them as new. */
  private failedKeys = new Set<string>();
  /** Those that failed while others were read: they say nothing about SplatNet. */
  private odd = new Set<string>();
  private now: () => number;

  constructor(private d: SyncDeps) {
    this.now = d.now ?? Date.now;
  }

  status(): SyncStatus {
    return {
      state: this.paused ? "paused" : this.state,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      reason: this.reason,
      cause: this.cause,
      nextRunAt: this.nextRunAt === null ? null : new Date(this.nextRunAt).toISOString(),
      matchesStored: this.d.repo.countMatches({ accountId: this.d.accountId }),
      progress: this.progress,
      fastCheck: this.fast,
    };
  }

  /** The private battles of the lists that the account only watched (1.8). */
  private watched(): Set<string> {
    try {
      return new Set(JSON.parse(this.d.repo.getMeta(`watched:${this.d.accountId}`) ?? "[]"));
    } catch {
      return new Set();
    }
  }

  /** Keeps the profile with image URLs replaced by cache keys, and teaches the lexicon its weapon names. */
  private storeProfile(p: RawProfile) {
    const { repo, accountId, images } = this.d;
    const key = (u: string | null | undefined) => (u ? (images ? images.want(u) : imageKey(u)) : null);
    const weapons = (p.frequentWeapons ?? []).map((w) => ({ ...w, img: key(w.img) }));
    repo.upsertNames(this.d.source.lang, weapons.map((w) => ({ kind: "weapon", key: w.id, name: w.name })));
    repo.upsertImages(weapons.filter((w) => w.img).map((w) => ({ kind: "weapon", key: w.id, img: w.img! })));
    repo.setProfile(accountId, {
      ...p,
      iconUrl: key(p.iconUrl),
      frequentWeapons: weapons,
      nameplate: p.nameplate
        ? { bg: key(p.nameplate.bg), text: p.nameplate.text, badges: p.nameplate.badges.map(key) }
        : p.nameplate ?? null,
      extras: p.extras ? { ...p.extras, badges: p.extras.badges.map((b) => ({ ...b, img: key(b.img) })) } : p.extras,
    });
  }

  /** Weapon and stage records: after new matches, and at least every 6 hours. */
  private async refreshRecords(force: boolean) {
    const { repo, accountId, source, log, images } = this.d;
    if (!source.getWeaponRecords && !source.getStageRecords) return;
    const at = Number(repo.getMeta(`recordsAt:${accountId}`) ?? 0);
    if (!force && this.now() - at < RECORDS_EVERY_MS) return;
    const key = (u: string | null | undefined) => (u ? (images ? images.want(u) : imageKey(u)) : null);
    const stamp = new Date(this.now()).toISOString();
    const soft = (what: string, e: unknown) => {
      if (stopsAll(e)) throw e;
      log.warn(`${what} unavailable`, e);
    };
    if (source.getWeaponRecords) {
      try {
        const records = (await source.getWeaponRecords()).map((w) => ({
          ...w,
          img: key(w.img),
          subImg: key(w.subImg),
          specialImg: key(w.specialImg),
        }));
        repo.upsertNames(source.lang, records.filter((w) => w.name).map((w) => ({ kind: "weapon", key: w.id, name: w.name })));
        repo.upsertImages(records.filter((w) => w.img).map((w) => ({ kind: "weapon", key: w.id, img: w.img! })));
        repo.setMeta(`weaponRecords:${accountId}`, JSON.stringify({ at: stamp, records }));
      } catch (e) {
        soft("weapon records", e);
      }
    }
    if (source.getStageRecords) {
      try {
        const records = (await source.getStageRecords()).map((st) => ({ ...st, img: key(st.img) }));
        repo.upsertNames(source.lang, records.filter((st) => st.name).map((st) => ({ kind: "stage", key: st.id, name: st.name })));
        repo.upsertImages(records.filter((st) => st.img).map((st) => ({ kind: "stage", key: st.id, img: st.img! })));
        repo.setMeta(`stageRecords:${accountId}`, JSON.stringify({ at: stamp, records }));
      } catch (e) {
        soft("stage records", e);
      }
    }
    repo.setMeta(`recordsAt:${accountId}`, String(this.now()));
  }

  setLang(lang: AppLang) {
    this.d.source.setLang(lang);
  }

  get source() {
    return this.d.source;
  }

  setInterval(min: number) {
    this.d.intervalMin = min;
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (!p) this.schedule(0);
  }

  runOnce(): Promise<SyncResult> {
    if (this.running) return this.running;
    this.running = this.doRun().finally(() => (this.running = null));
    return this.running;
  }

  private async doRun(): Promise<SyncResult> {
    const result: SyncResult = { fetched: 0, skipped: 0, failed: 0, newKeys: [] };
    if (this.paused) return result;
    const { repo, archive, source, accountId, log } = this.d;
    const hold = Number(repo.getMeta(HOLD_KEY) ?? 0), left = hold - this.now();
    if (left > 0 && left <= HOLD_MS) {
      this.state = "network_error";
      this.reason = "busy";
      this.cause = "wait";
      this.lastError ??= "nxapi: too many attempts, waiting.";
      this.nextRunAt = hold;
      return result;
    }
    this.state = "syncing";
    try {
      try {
        const p = await source.getProfile();
        repo.upsertAccount({ id: accountId, name: p.name, nameId: p.nameId, byname: p.byname ?? null, level: p.level });
        this.storeProfile(p);
      } catch (e) {
        if (stopsAll(e)) throw e;
        log.warn("profile unavailable", e);
      }

      const ids = await source.listBattleIds();
      const unique = new Map<string, string>();
      for (const id of ids) {
        let key: string;
        try {
          key = matchKey(id);
        } catch {
          continue;
        }
        if (!unique.has(key)) unique.set(key, id);
      }
      const todo = [...unique].filter(([key]) => {
        if (repo.hasMatch(accountId, key) || this.watched().has(key)) {
          result.skipped++;
          return false;
        }
        return true;
      });
      // SplatNet lists only the latest Anarchy battles: if none of those it lists was stored before (and older
      // ones were), battles were missed in between. The points count needs to know (1.3.11).
      const anarchyBefore = repo.latestAnarchyAt(accountId);
      const todoKeys = new Set(todo.map(([key]) => key));
      const anarchyKnown = anarchyBefore ? repo.countAnarchy(accountId, [...unique.keys()].filter((k) => !todoKeys.has(k))) : 0;
      const anarchyNew: string[] = [];
      // 1.3.15: the same for every SplatNet list (each keeps its latest 50): stats over a missed stretch are incomplete.
      const known = [...unique.keys()].filter((k) => !todoKeys.has(k));
      const groups = MISSED_GROUPS.map((g) => ({ ...g, before: repo.latestAt(accountId, g.modes), fresh: [] as string[] }))
        .map((g) => ({ ...g, known: g.before ? repo.countIn(accountId, known, g.modes) : 0 }));
      this.progress = { done: 0, total: todo.length };
      const unreadable: string[] = [];
      let read = 0, lastFailure: unknown = null;
      for (const [key, id] of todo) {
        try {
          const info = await source.fetchBattle(id);
          read++;
          await archive.write(accountId, key, info);
          if (isWatched(info)) {
            // Not one of the player's matches: it counts nowhere, and is not asked again.
            repo.setMeta(`watched:${accountId}`, JSON.stringify([...this.watched(), key].slice(-MAX_WATCHED)));
            log.info(`match ${key}: watched, not played`);
            const r = watchedResult(info);
            if (r) this.d.onWatched?.(r);
            this.progress = { done: this.progress.done + 1, total: todo.length };
            continue;
          }
          const m = normalizeVs(info, accountId, (w) => log.warn(w), source.lang);
          learn(repo, this.d.images ?? null, source.lang, info);
          if (repo.insertMatch(m)) {
            result.fetched++;
            result.newKeys.push(key);
            if (m.mode === "anarchy_series" || m.mode === "anarchy_open") anarchyNew.push(m.playedAt);
            groups.find((g) => g.modes.includes(m.mode))?.fresh.push(m.playedAt);
          }
          this.failedKeys.delete(key);
        } catch (e) {
          if (stopsAll(e)) throw e;
          result.failed++;
          lastFailure = e;
          unreadable.push(key);
          this.failedKeys.add(key);
          log.error(`match ${key} skipped`, e);
        }
        this.progress = { done: this.progress.done + 1, total: todo.length };
      }
      // A match that cannot be read while others can is odd, and skipped. Several and not one readable: SplatNet has
      // changed, and the player must know (1.9.3).
      if (read) for (const k of this.failedKeys) this.odd.add(k);
      if (!read && unreadable.filter((k) => !this.odd.has(k)).length >= NONE_READ) throw lastFailure instanceof SourceError ? lastFailure : new SourceError("upstream", String(lastFailure));
      if (anarchyBefore && anarchyNew.length && anarchyKnown === 0) {
        const gap: AnarchyGap = { from: anarchyBefore, to: anarchyNew.reduce((a, b) => (a < b ? a : b)) };
        const k = `anarchyGaps:${accountId}`;
        repo.setMeta(k, JSON.stringify([...readGaps(repo.getMeta(k)), gap].slice(-20)));
        log.warn("anarchy battles missed between two syncs", gap);
      }
      const missed = groups.filter((g) => g.before && g.fresh.length && g.known === 0)
        .map((g) => ({ group: g.group, from: g.before!, to: g.fresh.reduce((a, b) => (a < b ? a : b)), at: new Date(this.now()).toISOString() }));
      if (missed.length) {
        const k = `missed:${accountId}`;
        repo.setMeta(k, JSON.stringify([...readMissed(repo.getMeta(k)), ...missed].slice(-30)));
        log.warn("matches missed between two syncs", missed);
      }
      if (result.fetched > 0) await recomputeXp(repo, archive, accountId);

      try {
        const report = attachReplays(repo, accountId, await source.listReplays(), new Date(this.now()));
        repo.setMeta(`replays:${accountId}`, JSON.stringify(report));
        // Log only what changed: the same report every 5 minutes buried everything else in the log.
        const summary = `replays: listed ${report.listed}, attached ${report.attached}`;
        if (summary !== this.lastReplaySummary) log.info(summary);
        this.lastReplaySummary = summary;
        for (const u of report.unmatched) {
          const id = `${u.reason}|${u.playedTime}|${u.idShape ?? ""}`;
          if (this.warnedReplays.has(id)) continue;
          this.warnedReplays.add(id);
          log.warn(`replay not attached (${u.reason})`, { playedTime: u.playedTime });
        }
      } catch (e) {
        log.warn("replays unavailable", e);
      }

      await this.refreshRecords(result.fetched > 0);

      if (this.d.images) {
        const r = await this.d.images.drain();
        if (r.ok || r.failed) log.info(`images: ${r.ok} downloaded, ${r.failed} failed`);
      }

      this.state = "ok";
      this.failures = 0;
      this.lastError = this.reason = this.cause = null;
      this.lastSyncAt = new Date(this.now()).toISOString();
      this.planNext();
      repo.logSync({ accountId, kind: "sync", fetched: result.fetched, skipped: result.skipped, failed: result.failed });
      if (result.newKeys.length) this.d.onNewMatches?.(result.newKeys);
    } catch (e) {
      const kind = e instanceof SourceError ? e.kind : "unknown";
      this.state = kind === "auth" ? "auth_broken" : "network_error";
      this.lastError = e instanceof Error ? e.message : String(e);
      this.reason = kind;
      this.cause = causeOf(e);
      // A sign-in that never brought a match has not run out: it is the wrong account, more often than not (1.9.9).
      if (this.cause === "signed_out" && !repo.outage(accountId).lastOk) this.cause = "refused";
      const wait = BACKOFF_MIN[Math.min(this.failures, BACKOFF_MIN.length - 1)];
      this.failures++;
      this.fast = false;
      this.nextRunAt = this.now() + wait * MINUTE;
      if (this.cause === "wait") {
        const until = this.now() + HOLD_MS;
        this.nextRunAt = until;
        repo.setMeta(HOLD_KEY, String(until));
      }
      log.error(`sync failed (${kind}), retry in ${wait} min`, e);
      repo.logSync({ accountId, kind: `error:${kind}`, fetched: result.fetched, failed: result.failed, error: this.lastError });
    } finally {
      this.progress = null;
    }
    return result;
  }

  /** Every minute right after a match, else the chosen interval. */
  private planNext() {
    const end = this.d.repo.lastMatchEnd(this.d.accountId), live = this.d.live?.() ?? false;
    this.fast = !!this.d.source.latestBattleIds && (live || end !== null && this.now() - Date.parse(end) < ACTIVE_MS);
    this.nextRunAt = this.now() + (!this.fast ? this.d.intervalMin * MINUTE : live ? LIVE_CHECK_MS : FAST_CHECK_MS);
  }

  /**
   * What the timer runs: a full sync, or during play a light check of the latest battles that only turns
   * into a full sync when a new match is listed.
   */
  async tick(): Promise<void> {
    if (!this.fast || this.running || this.paused || !this.d.source.latestBattleIds) {
      await this.runOnce();
      return;
    }
    let ids: string[];
    try {
      ids = await this.d.source.latestBattleIds();
    } catch {
      await this.runOnce(); // reports the error and backs off
      return;
    }
    const known = (id: string) => {
      try {
        const key = matchKey(id);
        return this.failedKeys.has(key) || this.watched().has(key) || this.d.repo.hasMatch(this.d.accountId, key);
      } catch {
        return true;
      }
    };
    if (ids.some((id) => !known(id))) await this.runOnce();
    else this.planNext();
  }

  private schedule(delayMs: number) {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      this.timer = null;
      try {
        await this.tick();
      } catch (e) {
        // A run still in flight when the account is stopped (logout, app closing) fails on the closed
        // database: that is expected, and the run must not come back.
        if (!this.stopped) this.d.log.error("sync run failed", e);
      }
      if (!this.stopped && this.nextRunAt !== null && !this.paused) this.schedule(Math.max(0, this.nextRunAt - this.now()));
    }, delayMs);
  }

  start() {
    this.stopped = false;
    this.schedule(0);
  }

  triggerNow() {
    if (!this.paused && !this.stopped) this.schedule(0);
  }

  /**
   * The refresh button: a full sync now (profile, Series, X Power, new matches), even in the minutes after a
   * match when the timer only does its light check. Then the timer goes on from the new plan.
   */
  async syncNow(): Promise<void> {
    if (this.paused || this.stopped) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    try {
      await this.runOnce();
    } catch (e) {
      if (!this.stopped) this.d.log.error("sync run failed", e);
    }
    if (!this.stopped && this.nextRunAt !== null && !this.paused) this.schedule(Math.max(0, this.nextRunAt - this.now()));
  }

  stop() {
    this.stopped = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
