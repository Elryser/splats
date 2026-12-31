// Wires storage, sync, rotations and login into one object the HTTP layer uses.
import { checkNewPatch } from "./coach/patch_watch.ts";
import { Localizer } from "./lexicon/localize.ts";
import { postDueRecaps } from "./share/discord_service.ts";
import { autoBackup, checkCopyDir, copyBackup, type CopyDirError, makeBackup, restoreBackup, writeLocalBackup } from "./backup/backup.ts";
import { englishNames, refreshDatamine, refreshTitles } from "./lexicon/datamine.ts";
import { LOCALES, type AppLang, appLangOf, isAppLang } from "./lang.ts";
import { goalAlerts } from "./coach/goal_alerts.ts";
import { cueKey } from "./analyze/deaths.ts";
import { goalsPayload } from "./analyze/analysis_api.ts";
import { readPatchNotes } from "./coach/patch_read.ts";
import { dueReminders, reminders } from "./coach/reminders.ts";
import { cleanPatches, DEFAULT_PATCHES, type Patch } from "./analyze/patches.ts";
import { seedFromLocale } from "./lexicon/localize.ts";
import { reindex } from "./collect/reindex.ts";
import { fetchBytesWithUA, ImageCache } from "./images/cache.ts";
import { wantModeIcons } from "./images/mode_icons.ts";
import { Notifier } from "./coach/notifier.ts";
import { stopLossAlerts } from "./coach/stoploss.ts";
import { bestMapAlerts, bestStages, dueRotationAlerts } from "./coach/rotation_alerts.ts";
import { noteAlerts, noteLines, readBook } from "./analyze/map_book.ts";
import { followTeamTop } from "./team/top500_team.ts";
import { buildSessions } from "./analyze/sessions.ts";
import { sessionForm, sessionGoals } from "./coach/coach_api.ts";
import { buildFatigue, pauseGain } from "./analyze/fatigue.ts";
import { buildRecords, newRecords } from "./analyze/personal_records.ts";
import { join } from "node:path";
import { APP_VERSION, COLORS, DISCORD_APP_ID, type Paths, resolvePaths, SYNC_DEFAULT_MIN, SYNC_MAX, SYNC_MIN, THEMES, UPDATE_REPO, USER_AGENT } from "./config.ts";
import { Updater } from "./update/updater.ts";
import { RANKED_RULES } from "./types.ts";
import { addSnapshot, type MetaState, power500, rollMeta, type Snapshot, weaponShares } from "./analyze/top500.ts";
import { buildCrownIndex, type CrownIndex, type CrownInfo, findCrown, type PastCrown, pastCrown, seasonsAround } from "./analyze/crowns.ts";
import { compareVersions } from "./update/version.ts";
import { dict, fill } from "./i18n_server.ts";
import { createLogger, type Logger } from "./log.ts";
import { openDb, MIGRATIONS } from "./db/db.ts";
import type { Vault } from "./vault.ts";
import { isLoggedIn, sealStates, STATE_FILE } from "./collect/state_file.ts";
import { Repo } from "./db/repo.ts";
import { Archive } from "./collect/archive.ts";
import { Importer } from "./import/importer.ts";
import { Mover } from "./move/move.ts";
import { type Names, plainName } from "./import/statink.ts";
import { SyncService } from "./collect/sync.ts";
import { FakeSource } from "./collect/fake_source.ts";
import { demoBadgeTable, demoBadgeText } from "./demo/badges.ts";
import { DEFAULT_START, DEMO_AWARD_NAMES, DEMO_WEAPON_INFO, WEAPONS as DEMO_WEAPONS, demoFestivalsJson, demoMetaState, demoSchedulesJson, generateFixtures } from "./demo/fixtures.ts";
import { Schedules } from "./schedules/schedules.ts";
import { SourceError, type SplatnetSource } from "./collect/source.ts";
import type { RankedRule, RawFriend, RawXRanking, XRegion } from "./collect/records.ts";
import type { Rule } from "./types.ts";
import { bestNineOf, friendNamesKey } from "./analyze/research_api.ts";
import { friendAlert, friendArrivals } from "./coach/friend_alerts.ts";
import { lossSoundFile, removeCustomSound, saveCustomSound, soundDir, unlockSoundFile } from "./coach/sound.ts";
import { achAlert, achInput, achText, countAch, topOf } from "./coach/achievements.ts";
import { countDefis, defiAlerts, defiText, saText } from "./coach/challenges.ts";
import { weekNotice } from "./coach/week_notice.ts";
import { askVoices, choose, cleanVoice, endLine, hush, inWords, matchLines, type MatchTalk, nextLine, type Part, quietNow, sampleLine, speak, varied, type VoiceSettings, voiceState, WEB } from "./coach/voice.ts";
import { VoiceRoom } from "./coach/voice_live.ts";
import { cleanMicro, Micro, type MicroSettings } from "./micro/service.ts";
import { type AccessSettings, cleanAccess } from "./coach/access.ts";
import { cleanPresence, Presence, type PresenceSettings, shown as shownStatus } from "./share/presence.ts";
import { forecast } from "./analyze/forecast.ts";
import { SET_GAP_MIN } from "./team/sets.ts";
import type { Speaker } from "./news/deepcut.ts";
import { Studio } from "./studio/service.ts";
import { Journal } from "./diag/journal.ts";
import { VideoShelf } from "./film/videos.ts";
import { LiveApp } from "./film/live_app.ts";
import { knownNames } from "./studio/studio_api.ts";
import { Bot } from "./bot/bot.ts";
import { demoBot } from "./demo/bot.ts";

export type StopLoss = {
  lossStreak: number;
  lossStreakOn: boolean;
  xpDrop: number;
  xpDropOn: boolean;
  /** Matches in a row under the usual level (form), wins included. */
  formStreak: number;
  formOn: boolean;
  /** Warn once when the session goes past the ideal length (matches) measured by the fatigue analysis. */
  idealOn: boolean;
};
export type Settings = {
  syncIntervalMin: number;
  /** Start with Windows. The launcher's own file (run/autostart) wins: the tray menu and the installer write it. */
  autostart: boolean;
  /** That file exists: the choice was made (installer, tray menu or settings), the welcome wizard does not ask. */
  autostartChosen: boolean;
  /** How the launcher opens SPLATS (1.3.14, run/window): its own window (Edge in app mode) or the browser. */
  window: "app" | "browser";
  lang: AppLang;
  /** Minutes without playing that end a session. */
  sessionGapMin: number;
  stopLoss: StopLoss;
  /** Windows notifications (stop-loss, rotation alerts). */
  notify: boolean;
  /** "<mode>:<rule>" rotations to be warned about, e.g. "x:zones". */
  rotationAlerts: string[];
  /** Balance patches, oldest first: the "patch" filter and the before/after split. */
  patches: Patch[];
  /** X Ranking division: Tentatek (ATLANTIC) or Takoroka (PACIFIC). */
  xRegion: XRegion;
  /** Look for a new SPLATS on the public releases page (at start and every 6 hours). */
  updateCheck: boolean;
  /** Announce a ranked rotation that starts with one of your best maps for its rule. */
  bestMapAlerts: boolean;
  /** Focus mode: no live win % or power on screen while playing; the alerts stay. */
  focus: boolean;
  /** A sound with the losing streak alert, played by the PC (1.3.3). */
  lossSound: boolean;
  /** A sound with an achievement, played by the PC (1.9). */
  unlockSound: boolean;
  /** The week in one notification, Sunday at 20:00 (1.9.1). */
  weekNotice: boolean;
  /** What the PC says between two matches (1.9.1): off until asked for. */
  voice: VoiceSettings;
  /** Talking to SPLATS (1.9.1): off, and nothing that listens is on the PC, until asked for. */
  micro: MicroSettings;
  /** The Discord status (1.9.1). */
  presence: PresenceSettings;
  /** Playing without the sound (1.9.2): subtitles, lights, vibrations. */
  access: AccessSettings;
  /** SPLATS' background: black (default) or one of the others (1.3.18, 1.6). */
  theme: typeof THEMES[number];
  /** 1.6: the pair of a win and a loss; "safe" is made for colour blindness. */
  colors: typeof COLORS[number];
  /** 1.3.18: Christmas, New Year, Halloween... and Splatfests: a light decoration the week before. */
  eventThemes: boolean;
};

const DEFAULT_STOP_LOSS: StopLoss = {
  lossStreak: 3, lossStreakOn: true, xpDrop: 40, xpDropOn: true, formStreak: 4, formOn: true, idealOn: true,
};
const ROTATION_ALERT_RE = /^(x|anarchy_series|anarchy_open|challenge):(zones|tower|rainmaker|clams)$/;
const clamp = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
/** Past X seasons whose top 500 cut is shown (a year). */
const PAST_SEASONS = 4;

function readJson<T>(raw: string | null, dflt: T): T {
  try {
    return raw ? { ...dflt, ...JSON.parse(raw) } : dflt;
  } catch {
    return dflt;
  }
}
async function fetchJsonWithUA(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "application/json" } });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return await res.json();
}
/** A public page, read as it is: five megabytes and twenty seconds at most. */
async function fetchPage(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "text/html" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > 5_000_000) {
    await res.body?.cancel();
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return (await res.text()).slice(0, 5_000_000);
}
function readPatches(raw: string | null): Patch[] {
  try {
    return raw ? cleanPatches(JSON.parse(raw)) : DEFAULT_PATCHES;
  } catch {
    return DEFAULT_PATCHES;
  }
}
function readList(raw: string | null): string[] {
  try {
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.map(String).filter((x) => ROTATION_ALERT_RE.test(x)) : [];
  } catch {
    return [];
  }
}
function cleanStopLoss(v: Partial<StopLoss> | undefined, cur: StopLoss): StopLoss {
  const x = { ...cur, ...(v ?? {}) };
  return {
    lossStreak: clamp(x.lossStreak, 2, 10, cur.lossStreak),
    lossStreakOn: x.lossStreakOn !== false,
    xpDrop: clamp(x.xpDrop, 10, 300, cur.xpDrop),
    xpDropOn: x.xpDropOn !== false,
    formStreak: clamp(x.formStreak, 2, 10, cur.formStreak),
    formOn: x.formOn !== false,
    idealOn: x.idealOn !== false,
  };
}

export type AccountInfo = {
  id: string;
  name: string;
  nameId: string | null;
  level: number | null;
  loggedIn: boolean;
  active: boolean;
  syncing: boolean;
};

/** How accounts log in and reach SplatNet. The real one wraps s3si.ts; tests and the demo bring their own. */
export type AccountBackend = {
  isLoggedIn(stateFile: string): Promise<boolean>;
  startLogin(): Promise<{ url: string; verifier: string }>;
  finishLogin(stateFile: string, verifier: string, callbackUrl: string): Promise<void>;
  makeSource(stateFile: string, lang: AppLang): SplatnetSource | Promise<SplatnetSource>;
};

export type App = {
  version: string;
  demo: boolean;
  paths: Paths;
  log: Logger;
  repo: Repo;
  archive: Archive;
  /** 1.9.4: from one PC to another, over the home network. */
  mover: Mover;
  /** 1.9.4: an old history brought in from another program, and the names it is read with. */
  importer: Importer;
  importNames(accountId: string): Promise<Names>;
  schedules: Schedules;
  images: ImageCache;
  /** The active account's sync service and id; every data endpoint reads this account. */
  sync: SyncService | null;
  accountId: string | null;
  /** One sync service per logged-in account: they all sync in the background. */
  syncs: Map<string, SyncService>;
  settings(): Settings;
  saveSettings(s: Partial<Settings>): Promise<Settings>;
  hasConsent(): boolean;
  giveConsent(): void;
  isLoggedIn(): Promise<boolean>;
  loginStart(opts?: { add?: boolean }): Promise<{ url: string }>;
  loginFinish(callbackUrl: string): Promise<void>;
  accounts(): Promise<AccountInfo[]>;
  setActive(id: string): Promise<void>;
  logout(id: string): Promise<void>;
  close(): void;
  /** Fetches the item names of the app language if they are older than a week. */
  refreshNames(): void;
  /** 1.6: the studio (OBS, the set on air, the caster's page). */
  studio: Studio;
  /** The player's own recordings (1.9.5), where they said they are. */
  shelf: VideoShelf;
  /** The game read while it is on screen, through OBS (1.9.5). */
  live: LiveApp;
  /** What was read on a stream or in OBS, for the support zip (1.9.8). */
  journal: Journal;
  /** One sentence the player asked for, aloud (1.9.5). */
  speak(text: string): void;
  /** The phone server (set by startServer). */
  phone?: { apply(): Promise<void>; stop(): Promise<void>; readonly running: boolean };
  /** A .splats file with the database and the raw archive (no Nintendo tokens). */
  backup(): Promise<Uint8Array>;
  /** 1.3.15: the folder off the PC (OneDrive, a USB key) the weekly backup is copied to; null: none. */
  setBackupCopyDir(dir: string | null): Promise<{ dir?: string | null; error?: CopyDirError }>;
  /** A backup now, copied to that folder. */
  copyBackupNow(now?: Date): Promise<{ ok: boolean; file?: string; error?: string }>;
  /** The weekly copy, when a week has passed since the last one (or the last one failed). */
  weeklyCopy(now?: Date): Promise<{ ok: boolean; file?: string; error?: string } | null>;
  /** The folder, the last copy and its failure, and the OneDrive folder to suggest. */
  backupCopy(): { dir: string | null; at: string | null; error: { at: string; message: string } | null; suggest: string | null };
  /** Replaces all data with a backup's; syncing stops during the restore and starts again after. */
  restore(bytes: Uint8Array): Promise<{ matches: number }>;
  /** One page (100 players) of the current X Ranking of the chosen division; cached for an hour. */
  /** One page of the top 500; `region` defaults to the chosen division. */
  xRanking(rule: RankedRule, page: number, region?: XRegion): Promise<RawXRanking & { at: string }>;
  /** The best player of each weapon in a division's top 500 (1.3), counted at most once a day. */
  weaponTops(rule: RankedRule, region: XRegion): Promise<RawXRanking & { at: string }>;
  /** The pictures and the names of the weapons this PC has never met (1.9.8): a stream may show any of them. Asked once a week. */
  everyWeapon(now?: number): Promise<void>;
  /** The 500th X Power of past seasons (1.3): what is known, and how many seasons are still being fetched. */
  pastCuts(rule: RankedRule, region: XRegion): Promise<{ seasons: { id: string; name: string; power500: number | null }[]; pending: number }>;
  /** The 500th player's power in your division (page 5, cached 1 h), recorded once a day through the season. */
  top500(rule: RankedRule, region?: XRegion): Promise<{ region: XRegion; season: { id: string; name: string }; power500: number | null; at: string; history: Snapshot[] }>;
  /** Weapons of the whole top 500 (5 pages, counted at most once a day), with the count of a week before. */
  top500Meta(rule: RankedRule, region?: XRegion): Promise<MetaState & { region: XRegion }>;
  /** Division and ranks of a crowned player at the time of a match, from the top 500 lists SPLATS read (1.3.15). */
  crownOf(name: string, nameId: string | null, playedAt: string, opts?: { ownSeason?: boolean; uid?: string | null }): CrownInfo | null;
  /** The top 500s of the seasons before (1.9.9). */
  pastCrownOf(name: string, nameId: string | null, playedAt: string, uid?: string | null): PastCrown | null;
  /** Reads one past season's top 500 of one division not read yet; false when there is none left. */
  readPastCrowns(pauseMs?: number): Promise<boolean>;
  /**
   * Reads the top 500 lists (both divisions) that crowned players met are still missing from: their match's season,
   * then the one before. The season in progress is read again at most once a day, and only for a player met since.
   */
  ensureCrowns(wanted?: { name: string; nameId: string | null; playedAt: string; uid?: string | null }[]): Promise<void>;
  /** The Nintendo account's friends and what they play now; cached a minute, names kept for duo detection. */
  friends(): Promise<{ at: string; friends: RawFriend[] }>;
  /** The stop-loss sound (1.3.3): the player's own file (its kind and name) or SPLATS's chime. */
  soundState(): Promise<{ custom: "wav" | "mp3" | null; name: string | null }>;
  /** Keeps the player's WAV or MP3 (false when it is not one, or over 2 MB). */
  setSound(bytes: Uint8Array, name: string): Promise<boolean>;
  clearSound(): Promise<void>;
  /** Plays the stop-loss sound, or the one of a gold achievement, on the PC now. */
  testSound(kind?: "loss" | "unlock"): Promise<void>;
  /** The voice (1.9.1): the voices of the PC and how the last try went; `scan` asks the launcher for the list again. */
  voice(scan?: boolean): Promise<Awaited<ReturnType<typeof voiceState>> & { preview: string; web: VoiceRoom["last"] }>;
  /** The windows that can speak with a natural voice. */
  voiceRoom: VoiceRoom;
  testVoice(): Promise<void>;
  /** Talking to SPLATS (1.9.1). */
  micro: Micro;
  /** The player's own Discord bot (1.9.3). */
  bot: Bot;
  /** The Discord status (1.9.1): what it shows now, or what it would show for the last match. */
  discordKnown: boolean;
  presence(): Promise<{ available: boolean; link: Awaited<ReturnType<Presence["link"]>>; live: boolean; shows: ReturnType<typeof shownStatus> }>;
  /** Counts the achievements again after something that is not a match: a review, a goal, a note (1.9). */
  checkAchievements(id: string): void;
  /** Friend ids the player wants a notification for when they come online (1.3). */
  friendWatch(): string[];
  setFriendWatch(friendId: string, on: boolean): string[];
  /** Cache keys of the two division logos (official brand icons). */
  divisionLogos(): Record<XRegion, string | null>;
  /** Cache keys of Deep Cut's icons (Shiver, Frye, Big Man), from the game data. */
  deepCutIcons(): Record<Speaker, string | null>;
  /** Self-update (packaged app only). */
  updater: Updater;
  /** Set by main.ts: stops the engine with EXIT_UPDATE so the launcher swaps in the staged update. */
  exitForUpdate: (() => void) | null;
  /** The version SPLATS ran before an update, until the "updated" notice is dismissed. */
  updatedFrom(): string | null;
  /** The version this PC had before the last update, kept after its notice (1.9.9). */
  cameFrom(): string | null;
  markUpdateSeen(): void;
};

const FIRST_ACCOUNT = "default";
/** Official brand icons (Tentatek B10, Takoroka B11): the X Ranking division logos. */
const BRAND_IMG = "https://raw.githubusercontent.com/Leanny/splat3/main/images/brand";
/** Character icons of the game data (Deep Cut: IdolA Shiver, IdolB Frye, IdolC Big Man). */
const NPC_IMG = "https://raw.githubusercontent.com/Leanny/splat3/main/images/npc";
const DEMO_ACCOUNT = "demo";
export const CALLBACK_PREFIX = "npf71b963c1b7b6d119://auth";

export async function createApp(
  opts: {
    dataDir?: string;
    demo?: boolean;
    startTimers?: boolean;
    backend?: AccountBackend;
    /** The packaged app folder, when the engine runs from it (enables self-update). */
    installDir?: string | null;
    updater?: Updater;
    /** What seals the secrets (1.9.3): made from the key that SPLATS.exe gives; none in development. */
    vault?: Vault | null;
  },
): Promise<App> {
  const paths = resolvePaths(opts.dataDir);
  for (const d of [paths.data, paths.raw, paths.accounts, paths.cache, paths.logs, paths.run]) {
    await Deno.mkdir(d, { recursive: true });
  }
  const log = createLogger(paths.logs);
  const demo = !!opts.demo;
  const images = new ImageCache(
    paths.images,
    demo ? () => Promise.reject(new Error("demo: no network")) : (url) => fetchBytesWithUA(url, USER_AGENT),
    log,
  );
  if (!demo) {
    wantModeIcons(images);
    images.drain().catch(() => {});
  }
  const vault = opts.vault ?? null;
  const repo = new Repo(openDb(paths.db), vault);
  try {
    const n = [await sealStates(paths.accounts, vault), repo.sealSecrets()];
    if (n[0] + n[1]) log.info(`sealed: ${n[0]} sign-in(s), ${n[1]} setting(s)`);
  } catch (e) {
    log.warn("secrets not sealed", e); // as before 1.9.3: SPLATS works, and tries again at its next start
  }
  const archive = new Archive(paths.raw);
  // The demo runs offline: its medal names come with it instead of the game text.
  if (demo) for (const [lang, names] of Object.entries(DEMO_AWARD_NAMES)) repo.setMeta(`awards:${lang}`, JSON.stringify({ at: "2026-12-09T00:00:00Z", names }));
  if (demo) repo.setMeta("weaponInfo", JSON.stringify({ at: "2026-12-09T00:00:00Z", weapons: DEMO_WEAPON_INFO }));
  if (demo) {
    const table = demoBadgeTable(DEMO_WEAPONS.map((w) => w[0]));
    repo.setMeta("badgeInfo", JSON.stringify({ at: "2026-12-09T00:00:00Z", table }));
    for (const l of LOCALES) repo.setMeta(`badgeText:${l}`, JSON.stringify({ at: "2026-12-09T00:00:00Z", text: demoBadgeText(table, l.startsWith("fr")) }));
  }
  if (demo) {
    for (const region of ["ATLANTIC", "PACIFIC"] as XRegion[]) {
      for (const rule of RANKED_RULES as RankedRule[]) repo.setMeta(`top500meta:${region}:${rule}`, JSON.stringify(demoMetaState(region, rule)));
    }
  }
  const startTimers = opts.startTimers ?? true;
  const firstId = demo ? DEMO_ACCOUNT : FIRST_ACCOUNT;
  const stateFileOf = (id: string) => join(paths.accounts, id, STATE_FILE);

  // The launcher's files in run/ (shared with SPLATS.exe and the installer); null when absent or unreadable.
  const runFile = (name: string): string | null => {
    try {
      return Deno.readTextFileSync(join(paths.run, name)).trim();
    } catch {
      return null;
    }
  };
  const settings = (): Settings => ({
    syncIntervalMin: Math.min(SYNC_MAX, Math.max(SYNC_MIN, Number(repo.getMeta("syncIntervalMin") ?? SYNC_DEFAULT_MIN))),
    autostart: (runFile("autostart") ?? repo.getMeta("autostart")) === "1",
    autostartChosen: runFile("autostart") !== null,
    window: runFile("window") === "browser" ? "browser" : "app",
    lang: appLangOf(repo.getMeta("lang") ?? "fr-FR"),
    sessionGapMin: clamp(repo.getMeta("sessionGapMin") ?? 20, 10, 60, 20),
    stopLoss: cleanStopLoss(readJson(repo.getMeta("stopLoss"), DEFAULT_STOP_LOSS), DEFAULT_STOP_LOSS),
    notify: repo.getMeta("notify") !== "0",
    rotationAlerts: readList(repo.getMeta("rotationAlerts")),
    patches: readPatches(repo.getMeta("patches")),
    xRegion: repo.getMeta("xRegion") === "PACIFIC" ? "PACIFIC" : "ATLANTIC",
    updateCheck: repo.getMeta("updateCheck") !== "0",
    bestMapAlerts: repo.getMeta("bestMapAlerts") !== "0",
    focus: repo.getMeta("focus") === "1",
    lossSound: repo.getMeta("lossSound") !== "0",
    unlockSound: repo.getMeta("unlockSound") !== "0",
    weekNotice: repo.getMeta("weekNotice") !== "0",
    voice: cleanVoice(readJson<Record<string, unknown>>(repo.getMeta("voice"), {})),
    micro: cleanMicro(readJson<Record<string, unknown>>(repo.getMeta("micro"), {})),
    presence: cleanPresence(readJson<Record<string, unknown>>(repo.getMeta("presence"), {})),
    access: cleanAccess(readJson<Record<string, unknown>>(repo.getMeta("access"), {})),
    theme: THEMES.find((x) => x === repo.getMeta("theme")) ?? "black",
    colors: COLORS.find((x) => x === repo.getMeta("colors")) ?? "lime",
    eventThemes: repo.getMeta("eventThemes") !== "0",
  });
  // After a self-update (or any newer version), remember where we came from until the user saw the notice.
  const lastRun = repo.getMeta("lastRunVersion");
  if (lastRun && compareVersions(lastRun, APP_VERSION) < 0) {
    repo.setMeta("updatedFrom", lastRun);
    repo.setMeta("cameFrom", lastRun);
  }
  repo.setMeta("lastRunVersion", APP_VERSION);
  const updater = opts.updater ?? new Updater({
    installDir: demo ? null : opts.installDir ?? null,
    current: APP_VERSION,
    repo: UPDATE_REPO,
    log,
    userAgent: USER_AGENT,
    schema: MIGRATIONS.length,
  });
  await updater.init();
  const schedules = new Schedules(
    paths.cache,
    demo
      ? (url: string) => Promise.resolve(url.includes("/locale/") ? {} : url.includes("festivals.json") ? demoFestivalsJson() : demoSchedulesJson())
      : undefined,
    settings().lang,
    (lang, slots, locale, pictures) => {
      seedFromLocale(repo, lang, locale);
      repo.upsertImages(pictures.map((p) => ({ kind: "stageL", key: p.id, img: images.want(p.url) ?? "" })));
      for (const sl of slots) for (const st of sl.stages) images.want(st.img);
      const fest = schedules.fest();
      if (fest) for (const u of [fest.img, ...fest.teams.map((tm) => tm.img)]) images.want(u);
      images.drain().catch(() => {});
    },
  );

  // deno-lint-ignore no-explicit-any
  let s3si: any = null;
  // Non-literal specifier: keeps the type checker and `deno cache app/main.ts` away from deno.land / jsr modules,
  // which only the packaged app (and CI) has. The packager caches this module explicitly.
  const S3SI_MODULE = "./collect/s3si_source.ts";
  const loadS3si = async () => (s3si ??= await import(S3SI_MODULE));
  const backend: AccountBackend = opts.backend ?? (demo ? demoBackend() : {
    isLoggedIn: (f) => isLoggedIn(f, vault),
    startLogin: async () => (await loadS3si()).startLogin(),
    finishLogin: async (f, v, url) => (await loadS3si()).finishLogin(f, v, url, vault),
    makeSource: async (f, lang) => new (await loadS3si()).S3siSource({ stateFile: f, vault, log, cacheDir: paths.cache, lang }),
  });

  let pending: { verifier: string; until: number; accountId: string; add: boolean } | null = null;
  const syncs = new Map<string, SyncService>();

  async function knownIds(): Promise<string[]> {
    const ids = new Set(repo.listAccounts().map((a) => a.id));
    try {
      for await (const e of Deno.readDir(paths.accounts)) if (e.isDirectory) ids.add(e.name);
    } catch { /* no accounts yet */ }
    if (demo) ids.delete(FIRST_ACCOUNT);
    else ids.delete(DEMO_ACCOUNT);
    return [...ids].sort((a, b) => (a === firstId ? -1 : b === firstId ? 1 : a.localeCompare(b, "en", { numeric: true })));
  }

  async function newAccountId(): Promise<string> {
    const ids = new Set(await knownIds());
    if (!ids.has(firstId)) return firstId;
    for (let i = 2;; i++) if (!ids.has(`a${i}`)) return `a${i}`;
  }

  async function startAccount(id: string) {
    if (syncs.has(id)) return;
    const source = await backend.makeSource(stateFileOf(id), settings().lang);
    source.setLang(settings().lang);
    // Matches stored before v0.2 were fetched in English: rebuild their players and names once.
    try {
      const n = await reindex(repo, archive, images, id, "en-US");
      if (n) log.info(`reindexed ${n} archived matches of ${id}`);
    } catch (e) {
      log.error("reindex failed", e);
    }
    const sync = new SyncService({
      repo, archive, source, accountId: id, log, intervalMin: settings().syncIntervalMin, images,
      live: () => app.studio.live(id),
      onWatched: (r) => {
        const s = app.studio.show(id);
        if (!s.onAir || s.kind !== "set" || !s.look.auto || r.playedAt < (s.startedAt ?? "")) return;
        app.studio.onResults(id, [...app.studio.pending, r], (x) => knownNames(app, id, x)).catch((e) => log.warn("studio update failed", e));
      },
      onNewMatches: (keys) => {
        app.studio.onMatches(id, keys).catch((e) => log.warn("studio update failed", e));
        app.live.onMatches(id, keys).catch((e) => log.warn("films of the new matches failed", e));
        app.bot.onMatches(id);
        if (demo) seedDemoMmr(repo, id);
        coach(id, keys.length).catch((e) => log.warn("coach check failed", e));
        showStatus();
        // Crowned players in the new matches: their division and rank (reads a top 500 only when needed).
        if (id === app.accountId) {
          app.ensureCrowns().then(async () => {
            while (demo && await app.readPastCrowns(0)) { /* the demo has them all at once */ }
          }).catch(() => {});
        }
      },
    });
    syncs.set(id, sync);
    if (startTimers) sync.start();
  }

  const notifier = new Notifier(paths.run, repo, log);

  /** When a session or a private set that was still going will be over: it is counted then, with no new match. */
  const overAt = new Map<string, number>();
  type Told = MatchTalk["done"] & { sound: boolean };
  /** Counts the achievements, the week's challenges and the season's; what was announced: one sound, whatever their number. */
  async function tellAchievements(id: string, matches: number): Promise<Told> {
    const st = settings(), over = Date.parse(repo.lastMatchEnd(id) ?? "") + Math.max(st.sessionGapMin, SET_GAP_MIN) * 60_000 + 30_000;
    if (over > Date.now()) overAt.set(id, over);
    const loc = new Localizer(repo.lexicon(), st.lang), d = dict(st.lang);
    const now = new Date(), all = achInput(repo, id, st.sessionGapMin, now); // read once for both
    const loud = countAch(repo, id, st.sessionGapMin, matches, now, all), news = countDefis(repo, id, st.sessionGapMin, matches, now, all);
    const more = defiAlerts(news, st.lang, loc), alerts = [...(loud.length ? [{ ...achAlert(loud, st.lang), tier: topOf(loud).tier }] : []), ...more];
    const sound = alerts.length && st.unlockSound && st.access.sound && !demo ? await unlockSoundFile(paths.data, topOf(alerts).tier).catch(() => null) : null;
    for (const [i, a] of alerts.entries()) await notifier.send(id, { key: a.key, title: a.title, body: a.body }, st.notify, i ? null : sound);
    if (loud.length) app.studio.onAchievements(id, loud.map((a) => a.id));
    if (loud.length) app.bot.onFeats(id, { done: loud.map((a) => ({ ...achText(a, st.lang, d), tier: a.tier })) });
    const words = (l: typeof news.challenges) => l.map((c) => defiText(c, st.lang, loc, d).name);
    return { challenges: words(news.challenges), near: words(news.near), achievements: loud.map((a) => achText(a, st.lang, d).name), season: news.season.map((x) => saText(x, d)), sound: !!sound };
  }

  /** A session that did better than the forecast: said once, at its tenth match or when it is over. */
  async function tellForecast(id: string, rows: ReturnType<typeof repo.allMatches>) {
    const st = settings(), end = Date.parse(repo.lastMatchEnd(id) ?? "");
    if (!(Date.now() - end < 60 * 60_000)) return null;
    const f = forecast(rows, st.sessionGapMin, new Date()), j = f.judged[f.judged.length - 1], [cur] = buildSessions(rows.filter((r) => r.mode !== "private" && r.outcome !== "excluded"), st.sessionGapMin, new Date());
    const mine = j && cur && j.id === cur.id ? j : null, t = dict(st.lang).prono;
    if (mine?.who === "you") await notifier.send(id, { key: `prono:${j.id}`, title: t.notify, body: fill(t.notifyBody, { a: j.wins, n: j.n, b: j.call }) }, st.notify);
    return { live: f.live, judged: mine };
  }

  // ---------- the voice (1.9.1)
  /** The match the voice spoke about last: never twice about the same one. */
  let spokenOf = "";
  /** What is said without having been asked: aloud while the voice may speak, in writing while the player reads it (1.9.2). */
  const aloud = (v: VoiceSettings) => v.on && !quietNow(v, new Date());
  const tells = () => !demo && !app.micro.hushed() && (aloud(settings().voice) || settings().access.captions);
  const pick = varied(), shown = varied(), voiceRoom = new VoiceRoom();
  /** `asked`: an answer, given even while the voice says nothing by itself. */
  const say = (parts: Part[], wait = 0, asked = false, light: string | null = null) => {
    if (!parts.length) return;
    const go = () => {
      const { voice: v, lang, access } = settings();
      // 1.9.2: written on screen, with the voice or in its place.
      if (access.captions || (light && (access.flash || access.vibrate))) voiceRoom.write(parts, light);
      if (!access.sound || (!asked && !aloud(v))) return;
      const pc = () => void speak(paths.run, parts, v, lang).catch((e) => log.warn("voice not written", e));
      if (v.id?.startsWith(WEB)) voiceRoom.say({ parts, voice: v.id.slice(WEB.length), rate: v.rate, volume: v.volume }, pc);
      else pc();
    };
    if (wait) setTimeout(go, wait); // after the sound of an achievement or of a losing streak
    else go();
  };
  function talkOf(id: string, rows: ReturnType<typeof repo.allMatches>, done: MatchTalk["done"], more: Partial<MatchTalk> = {}): MatchTalk | null {
    const st = settings(), sorted = [...rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt)), [session] = buildSessions(sorted, st.sessionGapMin, new Date());
    if (!session) return null;
    return { rows: sorted, session, lossStreak: st.stopLoss.lossStreak, tooLong: false, done, goals: sessionGoals(repo, id, session, sorted), forecast: null, judged: null, cue: null, ...more };
  }

  // ---------- the Discord status (1.9.1)
  const discord = new Presence(paths.run, demo ? "demo" : DISCORD_APP_ID);
  /** The session of the account on screen, going or over, with its last match. */
  const lastSession = (now = new Date()) => {
    const rows = app.accountId ? repo.allMatches({ accountId: app.accountId }) : [], [s] = buildSessions(rows, settings().sessionGapMin, now);
    return { session: s ?? null, last: s ? rows.find((r) => r.key === s.keys[s.keys.length - 1]) ?? null : null };
  };
  const showStatus = async () => {
    if (!discord.available()) return;
    const { presence: p, lang } = settings(), { session, last } = p.on ? lastSession() : { session: null, last: null };
    await discord.show(shownStatus(p, session, last, lang), p.on, lang).catch((e) => log.warn("discord status not written", e));
  };

  /** After new matches: achievements, stop-loss alerts for the account's current session, and reached XP goals. */
  async function coach(id: string, matches: number) {
    const st = settings();
    const told = await tellAchievements(id, matches).catch((e): Told => {
      log.warn("achievements not counted", e);
      return { challenges: [], near: [], achievements: [], season: [], sound: false };
    });
    for (const a of goalAlerts(goalsPayload(repo, id).rules, st.lang)) await notifier.send(id, a, st.notify);
    const rows = repo.allMatches({ accountId: id });
    const [cur] = buildSessions(rows, st.sessionGapMin, new Date());
    if (!cur) return;
    if (cur.current && matches && cur.streak > 1) app.bot.onFeats(id, { streak: cur.streak, from: Math.max(0, cur.streak - matches) });
    // 1.5: the line the player wrote after a review, back at the first match of the session.
    const cue = repo.getMeta(cueKey(id));
    if (cue && cur.current && cur.keys.length <= 2) {
      await notifier.send(id, { key: `cue:${cur.id}`, title: dict(st.lang).server.notify.cueTitle, body: cue }, st.notify);
    }
    const form = sessionForm(rows, cur);
    const fat = buildFatigue(rows, st.sessionGapMin);
    const extra = { formLow: form.formLow, held: form.held, ideal: fat.idealLength, pause: pauseGain(fat) };
    let tooLong = false, noise = told.sound;
    for (const a of stopLossAlerts(cur, st.stopLoss, st.lang, extra)) {
      const sound = a.sound === "loss" && st.lossSound && st.access.sound && !demo ? await lossSoundFile(paths.data).catch(() => null) : null;
      const sent = await notifier.send(id, a, st.notify, sound);
      if (sent && sound) noise = true;
      if (sent && a.key.endsWith(":ideal")) tooLong = true;
    }
    await recordAlerts(id, rows, told.achievements.length > 0);
    const fc = await tellForecast(id, rows).catch((e) => (log.warn("forecast not made", e), null));
    // 1.9.1: one sentence about the match that has just ended, not about old ones coming in.
    const v = st.voice, last = cur.keys[cur.keys.length - 1];
    if (!tells() || !cur.current || matches > 3 || spokenOf === last || Date.now() - Date.parse(cur.end) > 8 * 60_000) return;
    spokenOf = last;
    const tenth = fc?.judged && fc.judged.n === 10 && rows.filter((r) => cur.keys.includes(r.key) && r.mode !== "private" && r.outcome !== "excluded").length === 10;
    const talk = talkOf(id, rows, told, { tooLong, forecast: fc?.live?.n === 1 ? fc.live : null, judged: tenth ? fc!.judged : null, cue: cue && cur.keys.length === 1 ? cue : null });
    if (!talk) return;
    const lines = matchLines(talk, st.lang, pick), parts = choose(lines, v), tired = lines.some((l) => l.topic === "break" && l.mood === "soft" && parts.some((p) => p.text === l.text));
    say([...parts, ...(tired ? app.micro.offerBreak() : app.micro.coach())], noise ? 3500 : 0); // 1.9.2: a word of the coach, now and then
  }

  /** A session that has just ended: its achievements, the forecast, and its summary aloud. */
  async function sessionOver(id: string) {
    app.micro.sessionOver();
    const st = settings(), rows = repo.allMatches({ accountId: id });
    const told = await tellAchievements(id, 0);
    await tellForecast(id, rows);
    const [s] = buildSessions(rows, st.sessionGapMin, new Date());
    if (s && !s.current && s.keys.length > 1 && tells() && st.voice.topics.includes("end") && Date.now() - Date.parse(s.end) < 60 * 60_000) say(endLine(st.lang, s, pick), told.sound ? 3500 : 0);
  }

  /** Ten minutes before the maps change, while a session is being played: the next ones of the same mode. */
  let nextSaid = "";
  function sayNext(id: string, now = new Date()) {
    const st = settings();
    if (!tells() || !st.voice.topics.includes("next")) return;
    const end = Date.parse(repo.lastMatchEnd(id) ?? "");
    if (!(now.getTime() - end < st.sessionGapMin * 60_000)) return;
    const last = repo.allMatches({ accountId: id }).reduce((a, r) => (r.playedAt > a.playedAt ? r : a)), slots = schedules.all(now).filter((s) => s.mode === last.mode);
    const next = slots.find((s) => Date.parse(s.start) > now.getTime() && Date.parse(s.start) - now.getTime() <= 10 * 60_000);
    if (!next || nextSaid === `${next.mode}${next.start}`) return;
    nextSaid = `${next.mode}${next.start}`;
    const loc = new Localizer(repo.lexicon(), st.lang), d = dict(st.lang);
    say(nextLine(st.lang, Math.max(2, Math.round((Date.parse(next.start) - now.getTime()) / 60_000)), d.rules[next.rule] ?? next.rule, next.stages.map((x) => loc.name("stage", x.id, x.name)), pick));
  }

  /** New personal records since the last count (the first count only remembers, it announces nothing). */
  async function recordAlerts(id: string, rows: ReturnType<typeof repo.allMatches>, silent: boolean) {
    const st = settings();
    const now = buildRecords(rows, st.sessionGapMin);
    const k = `records:${id}`;
    const stored = readJson<Record<string, number> | null>(repo.getMeta(k), null);
    const d = dict(st.lang);
    const fmt = (rid: string, v: number) => (rid.startsWith("xp:") || rid === "seriesPower" ? v.toFixed(1) : String(v));
    const labelOf = (rid: string) => (rid.startsWith("xp:") ? fill(d.records.xp, { rule: d.rules[rid.slice(3) as keyof typeof d.rules] ?? rid.slice(3) }) : d.records[rid as "kills"] ?? rid), news = newRecords(stored, now);
    if (news.length) app.bot.onFeats(id, { records: news.map((r) => ({ what: labelOf(r.id), value: fmt(r.id, r.value), old: fmt(r.id, r.old) })) });
    // An achievement has just been announced for the same match: one notification is enough (1.9).
    for (const r of silent ? [] : news) {
      const label = labelOf(r.id);
      await notifier.send(id, {
        key: `record:${r.id}:${r.value}`,
        title: fill(d.server.notify.recordTitle, { what: label }),
        body: fill(d.server.notify.recordBody, { value: fmt(r.id, r.value), old: fmt(r.id, r.old) }),
      }, st.notify);
    }
    repo.setMeta(k, JSON.stringify(Object.fromEntries(now.map((r) => [r.id, r.value]))));
  }

  function stopAccount(id: string) {
    syncs.get(id)?.stop();
    syncs.delete(id);
  }

  async function pickActive(): Promise<string> {
    const saved = repo.getMeta("activeAccount");
    const ids = await knownIds();
    if (saved && ids.includes(saved)) return saved;
    return ids.find((id) => syncs.has(id)) ?? ids[0] ?? firstId;
  }

  function applyActive(id: string) {
    app.accountId = id;
    app.sync = syncs.get(id) ?? null;
  }

  /** A rule's meta count from its 500 entries, rolled into the stored state (a week-old count kept to compare). */
  const rollTop500 = (
    st: MetaState | null,
    season: { id: string; name: string },
    entries: { weaponId: string | null; weaponName: string | null; weaponImg: string | null; power: number | null }[],
  ) => {
    const counted = weaponShares(entries, null);
    return rollMeta(st, {
      at: new Date().toISOString(),
      seasonId: season.id,
      seasonName: season.name,
      total: counted.reduce((a, w) => a + w.n, 0),
      weapons: counted.map((w) => ({ weaponId: w.weaponId, weaponName: w.weaponName, n: w.n })),
      powers: entries.map((e) => e.power).filter((v): v is number => v != null).sort((a, b) => b - a),
    });
  };
  let crownCache: CrownIndex[] | null = null;
  let crownJob: Promise<void> | null = null;
  const crownLists = () =>
    crownCache ??= [...repo.metaByPrefix("crowns:").values()].map((v) => readJson<CrownIndex | null>(v, null)).filter((i): i is CrownIndex => !!i?.players);
  let friendCache: { accountId: string; at: string; friends: RawFriend[] } | null = null;
  const pastCutJobs = new Set<string>();
  /** 1.9.4: American names to the game's ids (stat.ink's words), and back to the player's language. Without the Internet, its numbers do. */
  async function importNames(id: string): Promise<Names> {
    const loc = new Localizer(repo.lexicon(), settings().lang), kits = repo.kits(id), weapon = new Map<string, string>(), stage = new Map<string, string>(), num = (k: string) => Number(atob(k).split("-").at(-1));
    const [w, s] = demo ? [[], null] : await Promise.all([englishNames(fetchJsonWithUA).catch(() => []), fetchJsonWithUA("https://splatoon3.ink/data/locale/en-US.json").catch(() => null)]);
    // The copies of the story mode carry the same name: the lowest number is the weapon itself.
    for (const x of w.filter((x) => x.kind === "weapon").sort((a, b) => num(a.key) - num(b.key))) if (!weapon.has(plainName(x.name))) weapon.set(plainName(x.name), x.key);
    for (const [k, v] of Object.entries((s as { stages?: Record<string, { name?: string }> } | null)?.stages ?? {})) if (v?.name) stage.set(plainName(v.name), k);
    return {
      weapon, stage, stageName: (k) => loc.name("stage", k, ""), weaponName: (k) => loc.name("weapon", k, ""),
      kit: (k) => {
        const kit = kits.get(k);
        return { subId: kit?.subId ?? null, subName: loc.name("sub", kit?.subId ?? null, ""), specialId: kit?.specialId ?? null, specialName: kit?.specialId ? loc.name("special", kit.specialId, "") : null };
      },
    };
  }

  const app: App = {
    refreshNames: () => {},
    version: APP_VERSION,
    demo,
    paths,
    log,
    repo,
    archive,
    importer: new Importer({ repo, archive, log, names: (id) => app.importNames(id), done: (id) => app.checkAchievements(id) }),
    importNames,
    mover: null as unknown as Mover, // just below: it needs the app
    schedules,
    images,
    sync: null,
    accountId: null,
    syncs,
    updater,
    exitForUpdate: null,
    studio: null as unknown as Studio, // just below: they need the app
    live: null as unknown as LiveApp,
    shelf: new VideoShelf(),
    journal: new Journal(paths.logs),
    micro: null as unknown as Micro,
    bot: null as unknown as Bot,
    updatedFrom: () => repo.getMeta("updatedFrom"),
    cameFrom: () => repo.getMeta("cameFrom"),
    markUpdateSeen: () => repo.deleteMeta("updatedFrom"),
    settings,
    async saveSettings(s) {
      const cur = settings();
      const next: Settings = {
        syncIntervalMin: Math.min(SYNC_MAX, Math.max(SYNC_MIN, Math.round(Number(s.syncIntervalMin ?? cur.syncIntervalMin)))),
        autostart: typeof s.autostart === "boolean" ? s.autostart : cur.autostart,
        autostartChosen: typeof s.autostart === "boolean" || cur.autostartChosen,
        window: s.window === "app" || s.window === "browser" ? s.window : cur.window,
        lang: isAppLang(s.lang) ? s.lang : s.lang === "fr" || s.lang === "en" ? appLangOf(s.lang) : cur.lang,
        sessionGapMin: s.sessionGapMin === undefined ? cur.sessionGapMin : clamp(s.sessionGapMin, 10, 60, cur.sessionGapMin),
        stopLoss: s.stopLoss === undefined ? cur.stopLoss : cleanStopLoss(s.stopLoss, cur.stopLoss),
        notify: typeof s.notify === "boolean" ? s.notify : cur.notify,
        rotationAlerts: Array.isArray(s.rotationAlerts)
          ? [...new Set(s.rotationAlerts.map(String).filter((x) => ROTATION_ALERT_RE.test(x)))]
          : cur.rotationAlerts,
        patches: s.patches === undefined ? cur.patches : cleanPatches(s.patches),
        xRegion: s.xRegion === "PACIFIC" || s.xRegion === "ATLANTIC" ? s.xRegion : cur.xRegion,
        updateCheck: typeof s.updateCheck === "boolean" ? s.updateCheck : cur.updateCheck,
        bestMapAlerts: typeof s.bestMapAlerts === "boolean" ? s.bestMapAlerts : cur.bestMapAlerts,
        focus: typeof s.focus === "boolean" ? s.focus : cur.focus,
        lossSound: typeof s.lossSound === "boolean" ? s.lossSound : cur.lossSound,
        unlockSound: typeof s.unlockSound === "boolean" ? s.unlockSound : cur.unlockSound,
        weekNotice: typeof s.weekNotice === "boolean" ? s.weekNotice : cur.weekNotice,
        voice: s.voice === undefined ? cur.voice : cleanVoice(s.voice, cur.voice),
        micro: s.micro === undefined ? cur.micro : cleanMicro(s.micro, cur.micro),
        presence: s.presence === undefined ? cur.presence : cleanPresence(s.presence, cur.presence),
        access: s.access === undefined ? cur.access : cleanAccess(s.access, cur.access),
        theme: THEMES.find((x) => x === s.theme) ?? cur.theme,
        colors: COLORS.find((x) => x === s.colors) ?? cur.colors,
        eventThemes: typeof s.eventThemes === "boolean" ? s.eventThemes : cur.eventThemes,
      };
      repo.setMeta("syncIntervalMin", String(next.syncIntervalMin));
      repo.setMeta("autostart", next.autostart ? "1" : "0");
      repo.setMeta("lang", next.lang);
      repo.setMeta("sessionGapMin", String(next.sessionGapMin));
      repo.setMeta("stopLoss", JSON.stringify(next.stopLoss));
      repo.setMeta("notify", next.notify ? "1" : "0");
      repo.setMeta("rotationAlerts", JSON.stringify(next.rotationAlerts));
      repo.setMeta("patches", JSON.stringify(next.patches));
      repo.setMeta("xRegion", next.xRegion);
      repo.setMeta("updateCheck", next.updateCheck ? "1" : "0");
      repo.setMeta("bestMapAlerts", next.bestMapAlerts ? "1" : "0");
      repo.setMeta("focus", next.focus ? "1" : "0");
      repo.setMeta("lossSound", next.lossSound ? "1" : "0");
      repo.setMeta("unlockSound", next.unlockSound ? "1" : "0");
      repo.setMeta("weekNotice", next.weekNotice ? "1" : "0");
      repo.setMeta("voice", JSON.stringify(next.voice));
      repo.setMeta("micro", JSON.stringify(next.micro));
      repo.setMeta("presence", JSON.stringify(next.presence));
      repo.setMeta("access", JSON.stringify(next.access));
      repo.setMeta("theme", next.theme);
      repo.setMeta("colors", next.colors);
      repo.setMeta("eventThemes", next.eventThemes ? "1" : "0");
      await Deno.writeTextFile(join(paths.run, "autostart"), next.autostart ? "1\n" : "0\n");
      await Deno.writeTextFile(join(paths.run, "window"), `${next.window}\n`);
      for (const sync of syncs.values()) {
        sync.setInterval(next.syncIntervalMin);
        sync.setLang(next.lang);
      }
      schedules.setLang(next.lang);
      if (next.lang !== cur.lang) {
        // Weapon and stage records hold names: fetch them again in the new language at the next sync.
        for (const id of syncs.keys()) repo.deleteMeta(`recordsAt:${id}`);
        app.refreshNames();
      }
      if (next.lang !== cur.lang || JSON.stringify(next.micro) !== JSON.stringify(cur.micro)) await app.micro.apply();
      await showStatus();
      if (next.lang !== cur.lang) app.bot.refresh();
      return next;
    },
    hasConsent: () => repo.getMeta("nxapiConsent") === "1",
    giveConsent: () => repo.setMeta("nxapiConsent", "1"),
    async isLoggedIn() {
      return app.accountId ? await backend.isLoggedIn(stateFileOf(app.accountId)) : false;
    },
    async loginStart(o = {}) {
      const r = await backend.startLogin();
      const accountId = o.add ? await newAccountId() : (app.accountId ?? firstId);
      pending = { verifier: r.verifier, until: Date.now() + 15 * 60_000, accountId, add: !!o.add };
      return { url: r.url };
    },
    async loginFinish(callbackUrl) {
      if (!callbackUrl.trim().startsWith(CALLBACK_PREFIX)) throw new LoginError("bad_link");
      if (!pending || pending.until < Date.now()) throw new LoginError("expired");
      const { accountId, add, verifier } = pending;
      await backend.finishLogin(stateFileOf(accountId), verifier, callbackUrl.trim());
      pending = null;
      // A new login means new tokens: drop the running source (it caches the old ones) and start a fresh one.
      stopAccount(accountId);
      let id = accountId;
      if (add) id = await mergeIfKnown(accountId);
      await startAccount(id);
      repo.setMeta("activeAccount", id);
      applyActive(id);
      syncs.get(id)?.triggerNow();
    },
    async accounts() {
      const out: AccountInfo[] = [];
      for (const id of await knownIds()) {
        const a = repo.getAccount(id);
        out.push({
          id,
          name: a?.name ?? "",
          nameId: a?.nameId ?? null,
          level: a?.level ?? null,
          loggedIn: await backend.isLoggedIn(stateFileOf(id)),
          active: id === app.accountId,
          syncing: syncs.get(id)?.status().state === "syncing",
        });
      }
      return out;
    },
    async setActive(id) {
      if (!(await knownIds()).includes(id)) throw new LoginError("unknown_account");
      repo.setMeta("activeAccount", id);
      applyActive(id);
      await app.micro.apply();
      await showStatus();
    },
    async logout(id) {
      stopAccount(id);
      await Deno.remove(stateFileOf(id)).catch(() => {});
      if (id === app.accountId) {
        const other = (await knownIds()).find((x) => x !== id && syncs.has(x));
        if (other) {
          repo.setMeta("activeAccount", other);
          applyActive(other);
        } else applyActive(id);
      }
    },
    backup: () => makeBackup(repo, paths, APP_VERSION),
    async setBackupCopyDir(dir) {
      const d = dir?.trim() || null;
      if (!d) {
        for (const k of ["backupCopyDir", "backupCopyAt", "backupCopyError"]) repo.setMeta(k, "");
        return { dir: null };
      }
      const error = await checkCopyDir(d, paths);
      if (error) return { error };
      repo.setMeta("backupCopyDir", d);
      repo.setMeta("backupCopyAt", ""); // a new folder gets its copy at the next check
      repo.setMeta("backupCopyError", "");
      return { dir: d };
    },
    async copyBackupNow(now = new Date()) {
      if (!repo.getMeta("backupCopyDir")) return { ok: false, error: "no folder" };
      await writeLocalBackup(repo, paths, APP_VERSION, now);
      return (await copyBackup(repo, paths, now, true)) ?? { ok: false, error: "no backup" };
    },
    async weeklyCopy(now = new Date()) {
      // A failed copy (unplugged key) is tried again at each check until it works.
      const failed = !!repo.getMeta("backupCopyError");
      return await copyBackup(repo, paths, now, failed);
    },
    backupCopy() {
      let err: { at: string; message: string } | null = null;
      try {
        const v = JSON.parse(repo.getMeta("backupCopyError") || "null");
        if (v && typeof v.at === "string") err = { at: v.at, message: String(v.message ?? "") };
      } catch { /* none */ }
      const one = ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"].map((k) => {
        try {
          return Deno.env.get(k);
        } catch {
          return undefined;
        }
      }).find((v) => v);
      return {
        dir: repo.getMeta("backupCopyDir") || null,
        at: repo.getMeta("backupCopyAt") || null,
        error: err,
        suggest: one ? join(one, "SPLATS") : null,
      };
    },
    async top500(rule, region = settings().xRegion) {
      const r = await app.xRanking(rule, 5, region);
      const p = power500(r.entries);
      const k = `top500:${region}:${rule}`;
      let st = readJson<{ seasonId: string; snaps: Snapshot[] } | null>(repo.getMeta(k), null);
      if (!st || st.seasonId !== r.id) st = { seasonId: r.id, snaps: [] };
      if (p != null) st.snaps = addSnapshot(st.snaps, new Date().toISOString().slice(0, 10), p);
      repo.setMeta(k, JSON.stringify(st));
      return { region, season: { id: r.id, name: r.name }, power500: p, at: r.at, history: st.snaps };
    },
    async friends() {
      const id = app.accountId;
      if (friendCache && friendCache.accountId === id && Date.now() - Date.parse(friendCache.at) < 60_000) return friendCache;
      const src = app.sync?.source;
      if (!id || !src?.getFriends) throw new SourceError("upstream", "friend list unavailable");
      const friends = await src.getFriends();
      friendCache = { accountId: id, at: new Date().toISOString(), friends };
      repo.setMeta(friendNamesKey(id), JSON.stringify(friends.map((f) => f.name)));
      return friendCache;
    },
    async soundState() {
      for (const kind of ["wav", "mp3"] as const) {
        try {
          if ((await Deno.stat(join(soundDir(paths.data), `custom.${kind}`))).isFile) return { custom: kind, name: repo.getMeta("lossSoundName") };
        } catch { /* not this one */ }
      }
      return { custom: null, name: null };
    },
    async setSound(bytes, name) {
      const kind = await saveCustomSound(paths.data, bytes);
      if (kind) repo.setMeta("lossSoundName", name.slice(0, 120));
      return kind !== null;
    },
    async clearSound() {
      await removeCustomSound(paths.data);
      repo.setMeta("lossSoundName", "");
    },
    async testSound(kind = "loss") {
      await notifier.play(await (kind === "unlock" ? unlockSoundFile(paths.data, "o") : lossSoundFile(paths.data)));
    },
    async voice(scan = false) {
      if (scan) {
        await Deno.remove(join(paths.run, "voice")).catch(() => {});
        await askVoices(paths.run);
      }
      const id = app.accountId, st = settings(), talk = id ? talkOf(id, repo.allMatches({ accountId: id }), { challenges: [], near: [], achievements: [], season: [] }) : null;
      return { ...await voiceState(paths.run), preview: talk ? inWords(choose(matchLines(talk, st.lang, shown), st.voice)) : "", web: st.voice.id?.startsWith(WEB) ? voiceRoom.last : null };
    },
    async testVoice() {
      await Deno.remove(join(paths.run, "voice")).catch(() => {});
      say(sampleLine(settings().lang, pick), 0, true);
    },
    speak: (text) => say([{ text, mood: "even" }], 0, true),
    voiceRoom,
    discordKnown: discord.available(),
    async presence() {
      const { presence: p, lang } = settings(), { session, last } = lastSession();
      return { available: discord.available(), link: await discord.link(), live: !!session?.current, shows: shownStatus({ ...p, on: true, quietPrivate: !!session?.current && p.quietPrivate }, session && { ...session, current: true }, last, lang) };
    },
    checkAchievements: (id) => void tellAchievements(id, 0).catch((e) => log.warn("achievements not counted", e)),
    friendWatch() {
      if (!app.accountId) return [];
      try {
        const v = JSON.parse(repo.getMeta(`friendWatch:${app.accountId}`) ?? "[]");
        return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
      } catch {
        return [];
      }
    },
    setFriendWatch(friendId, on) {
      const id = app.accountId;
      if (!id) return [];
      const next = [...new Set([...app.friendWatch().filter((x) => x !== friendId), ...(on ? [friendId] : [])])].slice(0, 50);
      repo.setMeta(`friendWatch:${id}`, JSON.stringify(next));
      return next;
    },
    crownOf(name, nameId, playedAt, opts) {
      return findCrown(crownLists(), name, nameId, playedAt, opts);
    },
    pastCrownOf(name, nameId, playedAt, uid) {
      return pastCrown(crownLists(), name, nameId, playedAt, uid);
    },
    async readPastCrowns(pauseMs = 1500) {
      const src = app.sync?.source;
      if (!src?.getXSeasons || !src.getXRanking) return false;
      const mine = settings().xRegion, regions: XRegion[] = [mine, mine === "PACIFIC" ? "ATLANTIC" : "PACIFIC"];
      const todo: { region: XRegion; s: Awaited<ReturnType<NonNullable<typeof src.getXSeasons>>>[number] }[] = [];
      for (const region of regions) {
        for (const s of await src.getXSeasons(region)) {
          if (s.current || !s.end || Date.parse(s.end) > Date.now()) continue;
          const old = crownLists().find((i) => i.region === region && i.seasonId === s.id);
          if (old?.final && old.uids) continue;
          if (Number(repo.getMeta(`crownskip:${region}:${s.id}`) ?? 0) > Date.now()) continue;
          todo.push({ region, s });
        }
      }
      // The latest season first, your division before the other.
      const next = todo.sort((a, b) => (b.s.start ?? "").localeCompare(a.s.start ?? ""))[0];
      if (!next) return false;
      const { region, s } = next, pages: { rule: RankedRule; entries: RawXRanking["entries"] }[] = [];
      const later = (days: number) => repo.setMeta(`crownskip:${region}:${s.id}`, String(Date.now() + days * 86_400_000));
      try {
        for (const rule of RANKED_RULES as RankedRule[]) {
          for (let pg = 1; pg <= 5; pg++) {
            pages.push({ rule, entries: (await src.getXRanking(region, rule, pg, s.id)).entries });
            if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
          }
        }
      } catch (e) {
        // A season Nintendo does not give must not stop the others.
        if (e instanceof SourceError && e.kind === "upstream") later(1);
        throw e;
      }
      if (!pages.some((p) => p.entries.length)) return later(30), true;
      repo.setMeta(`crowns:${region}:${s.id}`, JSON.stringify(buildCrownIndex({ region, id: s.id, name: s.name, start: s.start, end: s.end }, pages, new Date())));
      crownCache = null;
      return todo.length > 1;
    },
    ensureCrowns(wanted) {
      if (crownJob) return crownJob;
      const id = app.accountId, src = app.sync?.source;
      if (!id || !src?.getXSeasons || !src.getXRanking) return Promise.resolve();
      const list = wanted ?? repo.crownedPlayers(id, new Date(Date.now() - 120 * 86_400_000).toISOString());
      // 1.9.9: found in a season before is not enough: a rank of the match's own season is looked for first.
      const missing = (phase: "own" | "before") => list.filter((w) => !app.crownOf(w.name, w.nameId, w.playedAt, { uid: w.uid, ownSeason: phase === "own" }));
      if (!missing("own").length) return Promise.resolve();
      const mine = settings().xRegion;
      const regions: XRegion[] = [mine, mine === "PACIFIC" ? "ATLANTIC" : "PACIFIC"];
      crownJob = (async () => {
        const seasonsOf = new Map<XRegion, Awaited<ReturnType<NonNullable<typeof src.getXSeasons>>>>();
        // The match's own season in both divisions first, then the season before it.
        for (const phase of ["own", "before"] as const) {
          for (const region of regions) {
            const left = missing(phase);
            if (!left.length) break;
            if (!seasonsOf.has(region)) seasonsOf.set(region, await src.getXSeasons!(region));
            const seasons = seasonsOf.get(region)!;
            const need = new Map<string, (typeof seasons)[number]>();
            for (const w of left) for (const s of seasonsAround(seasons, w.playedAt)[phase]) need.set(s.id, s);
            for (const s of need.values()) {
              const k = `crowns:${region}:${s.id}`;
              const old = readJson<CrownIndex | null>(repo.getMeta(k), null);
              const ended = s.end != null && Date.parse(s.end) <= Date.now();
              const metSince = missing(phase).some((w) => w.playedAt > (old?.at ?? "") && seasonsAround([s], w.playedAt)[phase].length);
              if (old && (old.final || (!ended && (Date.now() - Date.parse(old.at) < 86_400_000 || !metSince)))) continue;
              const pages: { rule: RankedRule; entries: RawXRanking["entries"] }[] = [];
              for (const rule of RANKED_RULES as RankedRule[]) {
                for (let pg = 1; pg <= 5; pg++) pages.push({ rule, entries: (await src.getXRanking!(region, rule, pg, s.id)).entries });
              }
              repo.setMeta(k, JSON.stringify(buildCrownIndex({ region, id: s.id, name: s.name, start: s.start, end: s.end }, pages, new Date())));
              crownCache = null;
              if (!missing(phase).length) break;
            }
          }
        }
      })().catch((e) => log.warn("top 500 lists for crowns unavailable", e)).finally(() => {
        crownJob = null;
      });
      return crownJob;
    },
    async top500Meta(rule, region = settings().xRegion) {
      const k = `top500meta:${region}:${rule}`;
      let st = readJson<MetaState | null>(repo.getMeta(k), null);
      if (!st || Date.now() - Date.parse(st.current.at) > 86_400_000 || !st.current.powers) {
        const pages = [];
        for (let pg = 1; pg <= 5; pg++) pages.push(await app.xRanking(rule, pg, region));
        st = rollTop500(st, pages[0], pages.flatMap((x) => x.entries));
        repo.setMeta(k, JSON.stringify(st));
      }
      return { ...st, region };
    },
    async weaponTops(rule, region) {
      const k = `weapontops:${region}:${rule}`;
      try {
        const c = JSON.parse(repo.getMeta(k) ?? "null");
        if (c && Date.now() - Date.parse(c.at) < 86_400_000) return c;
      } catch { /* refetch */ }
      const src = app.sync?.source;
      if (!src?.getWeaponTops) throw new SourceError("upstream", "weapon tops unavailable");
      const r = await src.getWeaponTops(region, rule);
      const out = { ...r, at: new Date().toISOString(), entries: r.entries.map((e) => ({ ...e, weaponImg: images.want(e.weaponImg), nameplate: null })) };
      // One player per weapon: every weapon of the game is there, those of the player's own matches or not.
      const guns = out.entries.filter((e) => e.weaponId);
      repo.upsertNames(src.lang, guns.filter((e) => e.weaponName).map((e) => ({ kind: "weapon", key: e.weaponId!, name: e.weaponName! })));
      repo.upsertImages(guns.filter((e) => e.weaponImg).map((e) => ({ kind: "weapon", key: e.weaponId!, img: e.weaponImg! })));
      if (out.entries.length) repo.setMeta(k, JSON.stringify(out));
      images.drain().catch(() => {});
      return out;
    },
    async everyWeapon(now = Date.now()) {
      if (!app.sync?.source.getWeaponTops || now < Number(repo.getMeta("weaponPicsNext") ?? 0)) return;
      repo.setMeta("weaponPicsNext", String(now + 3600_000));
      try {
        // What was asked today already is not asked again.
        repo.setMeta(`weapontops:${settings().xRegion}:zones`, "");
        await app.weaponTops("zones", settings().xRegion);
        repo.setMeta("weaponPicsNext", String(now + 7 * 86_400_000));
      } catch (e) {
        log.info("the pictures of the other weapons will be asked for later", e);
      }
    },
    async pastCuts(rule, region) {
      const src = app.sync?.source;
      if (!src?.getXSeasons || !src.getXRanking) throw new SourceError("upstream", "X Ranking unavailable");
      // Newest first, whatever order Nintendo lists them in.
      const past = (await src.getXSeasons(region)).filter((s) => !s.current)
        .sort((a, b) => (b.start ?? "").localeCompare(a.start ?? "")).slice(0, PAST_SEASONS);
      const known = (id: string) => readJson<Record<string, number | null> | null>(repo.getMeta(`pastcut:${region}:${id}`), null);
      const missing = past.filter((s) => known(s.id)?.[rule] === undefined);
      if (missing.length && !pastCutJobs.has(`${region}:${rule}`)) {
        // A past season's 500th power never changes: fetched once, one season after the other, in the background.
        pastCutJobs.add(`${region}:${rule}`);
        (async () => {
          for (const s of missing) {
            const page = await src.getXRanking!(region, rule, 5, s.id);
            repo.setMeta(`pastcut:${region}:${s.id}`, JSON.stringify({ ...known(s.id), [rule]: power500(page.entries) }));
          }
        })().catch((e) => log.warn(`past top 500 ${region} ${rule} unavailable`, e)).finally(() => pastCutJobs.delete(`${region}:${rule}`));
      }
      return {
        seasons: past.map((s) => ({ id: s.id, name: s.name, power500: known(s.id)?.[rule] ?? null })),
        pending: missing.length,
      };
    },
    async xRanking(rule, page, region = settings().xRegion) {
      const k = `xranking:${region}:${rule}:${page}`;
      try {
        const c = JSON.parse(repo.getMeta(k) ?? "null");
        if (c && Date.now() - Date.parse(c.at) < 3600_000) return c;
      } catch { /* refetch */ }
      const src = app.sync?.source;
      if (!src?.getXRanking) throw new SourceError("upstream", "X Ranking unavailable");
      const r = await src.getXRanking(region, rule, page);
      const out: RawXRanking & { at: string } = {
        ...r,
        at: new Date().toISOString(),
        entries: r.entries.map((e) => ({
          ...e,
          weaponImg: images.want(e.weaponImg),
          nameplate: e.nameplate
            ? { bg: images.want(e.nameplate.bg), text: e.nameplate.text, badges: e.nameplate.badges.map((b) => images.want(b)) }
            : null,
        })),
      };
      repo.setMeta(k, JSON.stringify(out));
      images.drain().catch(() => {});
      return out;
    },
    deepCutIcons() {
      const files = { shiver: "IconNPCIdolA.png", frye: "IconNPCIdolB.png", bigman: "IconNPCIdolC.png" } as const;
      const out = {} as Record<Speaker, string | null>;
      for (const [who, file] of Object.entries(files) as [Speaker, string][]) {
        const key = `npc/${file}`;
        out[who] = images.has(key) ? key : images.want(`${NPC_IMG}/${file}`, key);
      }
      if (!demo) images.drain().catch(() => {});
      return out;
    },
    divisionLogos() {
      const keys = { ATLANTIC: "brand_logo/B10.png", PACIFIC: "brand_logo/B11.png" } as const;
      const out = {} as Record<XRegion, string | null>;
      for (const [region, key] of Object.entries(keys) as [XRegion, string][]) {
        out[region] = images.has(key) ? key : images.want(`${BRAND_IMG}/${key.slice("brand_logo/".length)}`, key);
      }
      if (!demo) images.drain().catch(() => {});
      return out;
    },
    async restore(bytes) {
      const running = [...syncs.keys()];
      for (const id of running) stopAccount(id);
      try {
        return await restoreBackup(repo, paths, bytes);
      } finally {
        for (const id of await knownIds()) {
          if (await backend.isLoggedIn(stateFileOf(id))) await startAccount(id).catch((e) => log.warn("account not started", e));
        }
        applyActive(await pickActive());
        for (const id of syncs.keys()) app.checkAchievements(id);
      }
    },
    close() {
      app.studio.stop();
      app.live.stop();
      app.voiceRoom.close();
      app.micro.close();
      for (const id of [...syncs.keys()]) stopAccount(id);
      repo.db.close();
    },
  };

  app.studio = new Studio(app);
  app.live = new LiveApp(app);
  if (startTimers && !demo) app.live.apply();
  app.mover = new Mover(app);
  app.bot = demo ? demoBot(app) : new Bot(app, { synced: () => Date.parse(app.sync?.status().lastSyncAt ?? "") || null });
  app.micro = new Micro(app, {
    say: (parts, light) => say(parts, 0, true, light),
    stop: () => {
      voiceRoom.hush();
      hush(paths.run).catch((e) => log.warn("voice not stopped", e));
    },
    window: (order) => voiceRoom.order(order),
    // The launcher opens the window, or brings it in front of the others.
    show: (page = "") => {
      const file = join(paths.run, "show"); // whole or not at all: it is read as soon as it is there
      Deno.writeTextFile(`${file}.tmp`, `${page}\n`).then(() => Deno.rename(`${file}.tmp`, file)).catch((e) => log.warn("window not opened", e));
    },
  });
  voiceRoom.onTalk = (on) => app.micro.link.talk(on);

  /** A newly added login that turns out to be an account we already know takes that account's place. */
  async function mergeIfKnown(newId: string): Promise<string> {
    let profile: { name: string; nameId: string } | null = null;
    try {
      const src = await backend.makeSource(stateFileOf(newId), settings().lang);
      profile = await src.getProfile();
    } catch {
      return newId; // offline: keep the new account; the first sync fills its name
    }
    const twin = repo.listAccounts().find((a) => a.id !== newId && a.name === profile!.name && a.nameId === profile!.nameId);
    if (!twin) return newId;
    stopAccount(twin.id);
    await Deno.mkdir(join(paths.accounts, twin.id), { recursive: true });
    await Deno.rename(stateFileOf(newId), stateFileOf(twin.id));
    await Deno.remove(join(paths.accounts, newId), { recursive: true }).catch(() => {});
    return twin.id;
  }

  /** Demo: one account logged in from the start, so the UI can be explored right away. */
  function demoBackend(): AccountBackend {
    const exists = async (f: string) => {
      try {
        return (await Deno.stat(f)).isFile;
      } catch {
        return false;
      }
    };
    // Demo data ends about now, so every screen (season, 30 days, rotations) has something to show.
    const probe = [...generateFixtures(42).battles.values()].map((v) => Date.parse(v.detail.playedTime));
    const shift = Date.now() - 3600_000 - Math.max(...probe); // newest demo match: one hour ago
    return {
      isLoggedIn: exists,
      startLogin: () => Promise.resolve({ url: "https://accounts.nintendo.com/", verifier: "demo" }),
      async finishLogin(f) {
        await Deno.mkdir(join(f, ".."), { recursive: true });
        await Deno.writeTextFile(f, "{}");
      },
      makeSource: () => new FakeSource(generateFixtures(42, DEFAULT_START + shift)),
    };
  }

  if (demo && !(await backend.isLoggedIn(stateFileOf(DEMO_ACCOUNT)))) {
    await backend.finishLogin(stateFileOf(DEMO_ACCOUNT), "demo", CALLBACK_PREFIX);
  }
  for (const id of await knownIds()) {
    if (await backend.isLoggedIn(stateFileOf(id))) await startAccount(id);
  }
  applyActive(await pickActive());
  // 1.9: the first count, or the one an update calls for. It says nothing aloud.
  for (const id of syncs.keys()) app.checkAchievements(id);
  if (startTimers && !demo) schedules.refresh().catch(() => {});
  if (startTimers) app.micro.apply().catch((e) => log.warn("micro not ready", e));
  // Names of every weapon, sub, special and ability in the app language (weekly, a few MB from GitHub).
  let reading: AppLang | null = null;
  const names = () => {
    const lang = settings().lang;
    if (!startTimers || demo || reading === lang) return;
    reading = lang;
    refreshDatamine(repo, lang, fetchJsonWithUA)
      .then((done) => done && log.info(`names refreshed (${lang})`))
      .catch((e) => log.warn("names not refreshed", e))
      .then(async () => {
        // Titles are rebuilt from the language each match was fetched in: keep those tables too.
        for (const l of repo.matchLangs()) {
          if (l !== lang) await refreshTitles(repo, l, fetchJsonWithUA).catch((e) => log.warn(`titles not refreshed (${l})`, e));
        }
      }).finally(() => reading === lang && (reading = null));
  };
  names();
  // Deep Cut's icons, ready before their first segment in the ticker (an icon missing at that moment
  // would stay a coloured dot for the whole segment).
  if (startTimers && !demo) app.deepCutIcons();
  // Weekly copy of the data in <data>/backups (4 kept).
  const weekly = () => {
    if (!startTimers || demo) return;
    autoBackup(repo, paths, APP_VERSION)
      .then((f) => f && log.info(`backup written: ${f}`))
      .catch((e) => log.warn("weekly backup failed", e))
      // Then the copy off the PC, when a folder is chosen (1.3.15).
      .then(() => app.weeklyCopy())
      .then((r) => r && (r.ok ? log.info(`backup copied: ${r.file}`) : log.warn(`backup copy failed: ${r.error}`)))
      .catch((e) => log.warn("backup copy failed", e));
  };
  weekly();
  // A new game version: added to the balance patches and announced (checked at most once a day).
  const patchWatch = () => {
    if (!startTimers || demo) return;
    const st = settings();
    checkNewPatch(repo, fetchJsonWithUA, (p) => {
      if (!settings().patches.some((x) => x.version === p.version)) app.saveSettings({ patches: [...settings().patches, p] }).catch(() => {});
    }, st.lang)
      .then((a) => {
        names(); // after an update of the game: its new weapons, maps, badges and effects
        if (!a) return;
        log.info(`new patch noticed: ${a.key}`);
        if (app.accountId) notifier.send(app.accountId, a, st.notify).catch(() => {});
      })
      .catch((e) => log.warn("patch check failed", e));
  };
  patchWatch();
  // 1.9.4: what the patch changes, on Nintendo's own page (once a day). It is often told there before the tables are out.
  const notesWatch = () => {
    if (!startTimers || demo) return;
    readPatchNotes(repo, { text: fetchPage, json: fetchJsonWithUA }).then((n) => {
      if (!n) return;
      log.info(`patch notes read: ${n.version}`);
      if (n.version.endsWith(".0") && !settings().patches.some((x) => x.version === n.version)) app.saveSettings({ patches: [...settings().patches, { version: n.version, date: n.date }] }).catch(() => {});
    }).catch((e) => log.warn("patch notes not read", e));
  };
  notesWatch();
  // Self-update: look for a new build 30 s after start and every 6 hours; announce each version once.
  const updateWatch = () => {
    if (!startTimers || demo || !updater.supported() || !settings().updateCheck) return;
    updater.check().then((s) => {
      if (s.state !== "available" || !s.latest || !app.accountId) return;
      const st = settings();
      const d = dict(st.lang);
      notifier.send(app.accountId, {
        key: `update:${s.latest.version}`,
        title: fill(d.server.notify.updateTitle, { v: s.latest.version }),
        body: d.server.notify.updateBody,
      }, st.notify).catch(() => {});
    }).catch(() => {});
  };
  const updateTimers = startTimers && !demo && updater.supported()
    ? [setTimeout(updateWatch, 30_000), setTimeout(() => updater.cleanOld(), 120_000), setInterval(updateWatch, 6 * 3600_000)]
    : [];
  /** Once a day, the 500th player's power of each rule (16 light requests), so the gap has a history. */
  const top500Daily = async () => {
    if (!app.sync || !app.accountId) return;
    const today = new Date().toISOString().slice(0, 10);
    for (const rule of RANKED_RULES as RankedRule[]) {
      const st = readJson<{ snaps: Snapshot[] } | null>(repo.getMeta(`top500:${settings().xRegion}:${rule}`), null);
      if (st?.snaps?.at(-1)?.date === today) continue;
      await app.top500(rule).catch((e) => log.debug("top500 snapshot failed", e));
    }
  };
  /**
   * 1.3.15: your division's Top 500 once a day (every rule, read straight from SplatNet, without its pictures),
   * for a player of X or Anarchy in the last two weeks: the meta's weekly comparison ("weapons on the rise"), and
   * the crowns' list of the season in progress.
   */
  const metaDaily = async () => {
    const id = app.accountId, src = app.sync?.source;
    if (!id || !src?.getXRanking || demo) return;
    const recent = repo.latestAt(id, ["x", "anarchy_series", "anarchy_open"]);
    if (!recent || Date.now() - Date.parse(recent) > 14 * 86_400_000) return;
    const region = settings().xRegion;
    const read: { rule: RankedRule; entries: RawXRanking["entries"] }[] = [];
    let season: RawXRanking | null = null;
    for (const rule of RANKED_RULES as RankedRule[]) {
      const k = `top500meta:${region}:${rule}`;
      const st = readJson<MetaState | null>(repo.getMeta(k), null);
      if (st && Date.now() - Date.parse(st.current.at) < 86_400_000 && st.current.powers) continue;
      try {
        const pages: RawXRanking[] = [];
        for (let pg = 1; pg <= 5; pg++) pages.push(await src.getXRanking(region, rule, pg));
        const entries = pages.flatMap((x) => x.entries);
        repo.setMeta(k, JSON.stringify(rollTop500(st, pages[0], entries)));
        read.push({ rule, entries });
        season = pages[0];
      } catch (e) {
        log.debug(`top 500 of ${rule} unavailable`, e);
      }
    }
    if (season && read.length === RANKED_RULES.length) {
      const idx = buildCrownIndex({ region, id: season.id, name: season.name, start: season.start, end: season.end }, read, new Date());
      repo.setMeta(`crowns:${region}:${season.id}`, JSON.stringify(idx));
      crownCache = null;
      // 1.9.5: a player of the team who has just come in.
      const st = settings();
      for (const a of followTeamTop(repo, id, idx, st.lang)) notifier.send(id, a, st.notify).catch(() => {});
    }
  };
  /** Best Nine total of the day, so its history fills even on days the window stays closed. */
  const nineDaily = () => {
    const id = app.accountId;
    if (!id) return;
    try {
      bestNineOf(repo, id, new Localizer(repo.lexicon(), settings().lang));
    } catch (e) {
      log.debug("best nine snapshot failed", e);
    }
  };
  const namesTimer = startTimers && !demo
    ? setInterval(() => (names(), weekly(), patchWatch(), notesWatch(), top500Daily(), nineDaily(), metaDaily().catch(() => {}), app.ensureCrowns().catch(() => {})), 6 * 3600_000)
    : null;
  /** 1.9.9: the past seasons' top 500, one season of one division every ten minutes, each read once for good. */
  let pastJob = false;
  const pastWatch = async () => {
    const id = app.accountId, st = app.sync?.status();
    if (pastJob || !id || st?.state !== "ok") return;
    const recent = repo.latestAt(id, ["x", "anarchy_series", "anarchy_open"]);
    if (!recent || Date.now() - Date.parse(recent) > 14 * 86_400_000) return;
    pastJob = true;
    await app.readPastCrowns().catch((e) => log.info("a past top 500 will be read later", e));
    pastJob = false;
  };
  const pastTimer = startTimers && !demo ? setInterval(pastWatch, 10 * 60_000) : null;
  // The first daily read of the Top 500 a few minutes after the start, once the first sync is done.
  const metaStart = startTimers && !demo ? setTimeout(() => metaDaily().catch(() => {}), 3 * 60_000) : null;
  app.refreshNames = names;
  // Once per version, two minutes after start: asks the Series Weapon Power ranking queries (not documented
  // anywhere) and writes Nintendo's answer in the log, so the next diagnostics show what they expect.
  const probeTimer = startTimers && !demo
    ? setTimeout(async () => {
      const src = app.sync?.source;
      if (!app.accountId || !src?.probe || repo.getMeta(`probe:${APP_VERSION}`)) return;
      repo.setMeta(`probe:${APP_VERSION}`, new Date().toISOString());
      for (const name of ["WeaponRankingDetailQuery", "WeaponHistory_PaginationQuery"]) {
        try {
          log.info(`probe ${await src.probe(name)}`);
        } catch (e) {
          log.info(`probe ${name} failed`, e);
        }
      }
    }, 120_000)
    : null;
  let discordPauseUntil = 0;
  // Friends the player watches: a look every 2 minutes, a notification when one comes online.
  let friendStates: { accountId: string; states: Map<string, RawFriend["state"]> } | null = null;
  const friendTimer = startTimers && !demo
    ? setInterval(async () => {
      const id = app.accountId;
      const watched = app.friendWatch();
      if (!id || !watched.length) return;
      try {
        const { friends } = await app.friends();
        const prev = friendStates?.accountId === id ? friendStates.states : null;
        const st = settings();
        for (const f of friendArrivals(prev, friends, watched)) await notifier.send(id, friendAlert(f, st.lang, new Date()), st.notify);
        friendStates = { accountId: id, states: new Map(friends.map((f) => [f.id, f.state])) };
      } catch (e) {
        log.debug("friend watch: list unavailable", e);
      }
    }, 120_000)
    : null;
  // Rotation alerts and Discord recaps: once a minute, for the active account.
  const rotationTimer = startTimers
    ? setInterval(() => {
      const id = app.accountId;
      const st = settings();
      // The bot posts the recaps itself (1.9.3): not twice.
      if (id && !demo && Date.now() > discordPauseUntil && !app.bot.recaps()) {
        postDueRecaps(repo, id, st.sessionGapMin, st.lang, new Localizer(repo.lexicon(), st.lang))
          .then((n) => n && log.info(`discord: ${n} session recap(s) posted`))
          .catch((e) => {
            discordPauseUntil = Date.now() + 30 * 60_000; // webhook deleted or Discord down: retry in 30 min
            log.warn("discord recap not posted", e);
          });
      }
      if (id && !demo) {
        try {
          sayNext(id);
          const a = st.weekNotice ? weekNotice(repo, id, st.sessionGapMin, st.lang, new Localizer(repo.lexicon(), st.lang)) : null;
          if (a) notifier.send(id, a, st.notify).catch(() => {});
        } catch (e) {
          log.warn("weekly review not made", e);
        }
      }
      const book = id ? readBook(repo, id) : null, words = !!book && Object.keys(book.notes).length > 0;
      if (!id || (!st.rotationAlerts.length && !st.bestMapAlerts && !reminders(repo).length && !words)) return;
      const rec = repo.stageRuleRecords(id);
      const slots = schedules.all(new Date());
      const rate = (stage: string, rule: Rule) => {
        const r = rec.get(`${stage}|${rule}`) ?? { w: 0, l: 0 };
        const n = r.w + r.l;
        return { n, rate: n ? r.w / n : null };
      };
      const due = dueRotationAlerts(slots, st.rotationAlerts, new Date(), rate, st.lang);
      // 1.9.4: the rotation asked for once ("You're back"): said even with the other notifications off.
      for (const a of dueReminders(repo, slots, new Date(), rate, st.lang)) notifier.send(id, a, true).catch(() => {});
      if (st.bestMapAlerts) due.push(...bestMapAlerts(slots, bestStages(rec), new Date(), st.lang, st.rotationAlerts));
      // 1.9.5: what the player wrote about the maps that are starting, with the rotation's own notice or alone.
      if (book && words) {
        for (const a of due) {
          const slot = slots.find((s) => a.key === `rotation:${s.mode}:${s.rule}:${s.start}`), more = slot ? noteLines(book, slot) : "";
          if (more) a.body = `${a.body}\n${more}`;
        }
        due.push(...noteAlerts(book, slots, repo.allMatches({ accountId: id }).at(-1) ?? null, new Date(), st.lang, due.map((a) => a.key)));
      }
      for (const a of due) notifier.send(id, a, st.notify).catch(() => {});
    }, 60_000)
    : null;
  // The Discord bot (1.9.3): online, then a round twice a minute.
  if (startTimers) app.bot.apply().catch((e) => log.warn("discord bot not started", e));
  const botTimer = startTimers ? setInterval(() => app.bot.round(), 30_000) : null;
  // A session that has just ended, a set that is over.
  if (startTimers) showStatus();
  const overTimer = startTimers
    ? setInterval(() => {
      showStatus();
      for (const [id, at] of overAt) {
        if (Date.now() < at) continue;
        overAt.delete(id);
        if (syncs.has(id)) sessionOver(id).catch((e) => log.warn("session's end not counted", e));
      }
    }, 60_000)
    : null;
  const close = app.close;
  app.close = () => {
    if (overTimer) clearInterval(overTimer);
    if (botTimer) clearInterval(botTimer);
    app.bot.stop();
    if (rotationTimer) clearInterval(rotationTimer);
    if (friendTimer) clearInterval(friendTimer);
    if (namesTimer) clearInterval(namesTimer);
    if (metaStart) clearTimeout(metaStart);
    if (pastTimer) clearInterval(pastTimer);
    if (probeTimer) clearTimeout(probeTimer);
    for (const t of updateTimers) clearTimeout(t);
    close();
  };
  return app;
}

/** Demo only: a few plausible Inksight MMR entries so the XP & MMR chart shows both series. */
function seedDemoMmr(repo: Repo, accountId: string) {
  for (const rule of ["zones", "tower", "rainmaker", "clams"] as const) {
    const xs = repo.xMatchesByRule(accountId, rule);
    xs.forEach((m, i) => {
      if (i % 9 === 4 && m.xpBefore !== null) repo.setMmr(accountId, m.key, Math.round(m.xpBefore + 70 + ((i * 37) % 40) - 20));
    });
  }
}

export class LoginError extends Error {
  constructor(readonly code: "bad_link" | "expired" | "unknown_account") {
    super(code);
  }
}
