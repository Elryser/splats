// Wires storage, sync, rotations and login into one object the HTTP layer uses.
import { seedFromLocale } from "./lexicon/localize.ts";
import { reindex } from "./collect/reindex.ts";
import { fetchBytesWithUA, ImageCache } from "./images/cache.ts";
import { join } from "node:path";
import { APP_VERSION, USER_AGENT, type Paths, resolvePaths, SYNC_DEFAULT_MIN, SYNC_MAX, SYNC_MIN } from "./config.ts";
import { createLogger, type Logger } from "./log.ts";
import { openDb } from "./db/db.ts";
import { Repo } from "./db/repo.ts";
import { Archive } from "./collect/archive.ts";
import { SyncService } from "./collect/sync.ts";
import { FakeSource } from "./collect/fake_source.ts";
import { DEFAULT_START, demoSchedulesJson, generateFixtures } from "./demo/fixtures.ts";
import { Schedules } from "./schedules/schedules.ts";
import type { SplatnetSource } from "./collect/source.ts";

export type Settings = { syncIntervalMin: number; autostart: boolean; lang: "fr" | "en" };

export type App = {
  version: string;
  demo: boolean;
  paths: Paths;
  log: Logger;
  repo: Repo;
  archive: Archive;
  schedules: Schedules;
  images: ImageCache;
  sync: SyncService | null;
  accountId: string | null;
  stateFile: string;
  settings(): Settings;
  saveSettings(s: Partial<Settings>): Promise<Settings>;
  hasConsent(): boolean;
  giveConsent(): void;
  isLoggedIn(): Promise<boolean>;
  loginStart(): Promise<{ url: string }>;
  loginFinish(callbackUrl: string): Promise<void>;
  close(): void;
};

const REAL_ACCOUNT = "default";
const DEMO_ACCOUNT = "demo";
export const CALLBACK_PREFIX = "npf71b963c1b7b6d119://auth";

export async function createApp(opts: { dataDir?: string; demo?: boolean; startTimers?: boolean }): Promise<App> {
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
  const repo = new Repo(openDb(paths.db));
  const archive = new Archive(paths.raw);
  const startTimers = opts.startTimers ?? true;
  const stateFile = join(paths.accounts, REAL_ACCOUNT, "s3si-state.json");

  const settings = (): Settings => ({
    syncIntervalMin: Math.min(SYNC_MAX, Math.max(SYNC_MIN, Number(repo.getMeta("syncIntervalMin") ?? SYNC_DEFAULT_MIN))),
    autostart: repo.getMeta("autostart") === "1",
    lang: repo.getMeta("lang") === "en" ? "en" : "fr",
  });
  const schedules = new Schedules(
    paths.cache,
    demo ? (url: string) => Promise.resolve(url.includes("/locale/") ? {} : demoSchedulesJson()) : undefined,
    settings().lang,
    (lang, slots, locale) => {
      seedFromLocale(repo, lang, locale);
      for (const sl of slots) for (const st of sl.stages) images.want(st.img);
      images.drain().catch(() => {});
    },
  );
  let verifier: { value: string; until: number } | null = null;

  // deno-lint-ignore no-explicit-any
  let s3si: any = null;
  // Non-literal specifier: keeps the type checker and `deno cache app/main.ts` away from deno.land / jsr modules,
  // which only the packaged app (and CI) has. The packager caches this module explicitly.
  const S3SI_MODULE = "./collect/s3si_source.ts";
  const loadS3si = async () => (s3si ??= await import(S3SI_MODULE));

  const app: App = {
    version: APP_VERSION,
    demo,
    paths,
    log,
    repo,
    archive,
    schedules,
    images,
    sync: null,
    accountId: null,
    stateFile,
    settings,
    async saveSettings(s) {
      const cur = settings();
      const next: Settings = {
        syncIntervalMin: Math.min(SYNC_MAX, Math.max(SYNC_MIN, Math.round(Number(s.syncIntervalMin ?? cur.syncIntervalMin)))),
        autostart: typeof s.autostart === "boolean" ? s.autostart : cur.autostart,
        lang: s.lang === "en" || s.lang === "fr" ? s.lang : cur.lang,
      };
      repo.setMeta("syncIntervalMin", String(next.syncIntervalMin));
      repo.setMeta("autostart", next.autostart ? "1" : "0");
      repo.setMeta("lang", next.lang);
      await Deno.writeTextFile(join(paths.run, "autostart"), next.autostart ? "1\n" : "0\n");
      app.sync?.setInterval(next.syncIntervalMin);
      app.sync?.setLang(next.lang);
      schedules.setLang(next.lang);
      return next;
    },
    hasConsent: () => repo.getMeta("nxapiConsent") === "1",
    giveConsent: () => repo.setMeta("nxapiConsent", "1"),
    async isLoggedIn() {
      if (demo) return repo.getMeta("demoLoggedIn") === "1";
      return (await loadS3si()).isLoggedIn(stateFile);
    },
    async loginStart() {
      if (demo) return { url: "https://accounts.nintendo.com/" };
      const r = await (await loadS3si()).startLogin();
      verifier = { value: r.verifier, until: Date.now() + 15 * 60_000 };
      return { url: r.url };
    },
    async loginFinish(callbackUrl) {
      if (!callbackUrl.trim().startsWith(CALLBACK_PREFIX)) throw new LoginError("bad_link");
      if (demo) {
        repo.setMeta("demoLoggedIn", "1");
      } else {
        if (!verifier || verifier.until < Date.now()) throw new LoginError("expired");
        await (await loadS3si()).finishLogin(stateFile, verifier.value, callbackUrl);
        verifier = null;
      }
      // A new login means new tokens: drop the running source (it caches the old ones) and start a fresh one.
      app.sync?.stop();
      app.sync = null;
      await activate();
      (app.sync as SyncService | null)?.triggerNow();
    },
    close() {
      app.sync?.stop();
      repo.db.close();
    },
  };

  async function activate() {
    if (app.sync) return;
    let source: SplatnetSource;
    if (demo) {
      // Demo data ends about now, so every screen (season, 30 days, rotations) has something to show.
      const probe = [...generateFixtures(42).battles.values()].map((v) => Date.parse(v.detail.playedTime));
      const shift = Date.now() - 3600_000 - Math.max(...probe); // newest demo match: one hour ago
      source = new FakeSource(generateFixtures(42, DEFAULT_START + shift));
      app.accountId = DEMO_ACCOUNT;
    } else {
      const { S3siSource } = await loadS3si();
      source = new S3siSource({ stateFile, log, cacheDir: paths.cache, lang: settings().lang });
      app.accountId = REAL_ACCOUNT;
    }
    source.setLang(settings().lang);
    // Matches stored before v0.2 were fetched in English: rebuild their players and names once.
    try {
      const n = await reindex(repo, archive, images, app.accountId!, "en");
      if (n) log.info(`reindexed ${n} archived matches`);
    } catch (e) {
      log.error("reindex failed", e);
    }
    app.sync = new SyncService({
      repo, archive, source, accountId: app.accountId!, log, intervalMin: settings().syncIntervalMin,
      onNewMatches: demo ? () => seedDemoMmr(repo, app.accountId!) : undefined,
      images,
    });
    if (startTimers) app.sync.start();
  }

  // Demo mode is "logged in" from the start so the UI can be explored right away.
  if (demo) {
    repo.setMeta("demoLoggedIn", "1");
    await activate();
  } else if (await app.isLoggedIn()) {
    await activate();
  }
  if (startTimers && !demo) schedules.refresh().catch(() => {});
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
  constructor(readonly code: "bad_link" | "expired") {
    super(code);
  }
}
