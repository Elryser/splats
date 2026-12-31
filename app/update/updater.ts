// Self-update, engine side. Finds the latest build on the public releases repository, downloads it, checks its
// SHA-256 and stages it in <install>\.update\SPLATS with a "ready" marker. The tray launcher swaps the files
// when the engine exits with EXIT_UPDATE (or at its next start), keeping the replaced ones in .update\old.
import { join } from "node:path";
import type { Logger } from "../log.ts";
import { parseRelease, type Release } from "./release.ts";
import { compareVersions, versionOf } from "./version.ts";
import { extractZip, ZipError } from "./zip.ts";

/** Exit code that asks SPLATS.exe to apply the staged update and start again. */
export const EXIT_UPDATE = 75;

export type UpdateState = "unsupported" | "idle" | "checking" | "uptodate" | "available" | "downloading" | "ready" | "error";
export type UpdateError =
  | "network"
  | "rate_limited"
  | "no_release"
  | "download"
  | "bad_hash"
  | "bad_package"
  | "not_writable"
  | "apply_failed"
  | "no_previous"
  | "too_old";
export type UpdateInfo = { version: string; notes: string; publishedAt: string | null; page: string; size: number };
export type UpdateStatus = {
  state: UpdateState;
  current: string;
  latest: UpdateInfo | null;
  checkedAt: string | null;
  /** Download progress, 0 to 1, while downloading; 1 once staged. */
  progress: number | null;
  error: UpdateError | null;
  /** A newer release is known and nothing is staged yet: install() would start (again after an error). */
  installable: boolean;
  /** The version to go back to, once looked for (1.9.9). */
  previous: UpdateInfo | null;
};

export type UpdaterOptions = {
  /** The packaged app folder (the one holding SPLATS.exe); null in development and demo: no updates. */
  installDir: string | null;
  current: string;
  /** "owner/name" of the public repository the builds are published to. */
  repo: string;
  fetch?: typeof fetch;
  log: Logger;
  userAgent: string;
  now?: () => Date;
  /** Steps of the database in use: see schemaOf. */
  schema?: number;
};

const REQUIRED = [["SPLATS.exe"], ["app", "main.ts"], ["runtime", "deno.exe"]];

/** Older ones cannot read the secrets sealed by Windows since then. */
const FLOOR = "1.9.3";
/** How many steps a version's database went through, read in its db.ts: a version that knows fewer must not open a newer database. */
export const schemaOf = (db: string) => {
  const list = /MIGRATIONS: string\[\] = \[([\s\S]*?)\n\];/.exec(db)?.[1];
  return list ? (list.replace(/^\s*\/\/.*$/gm, "").match(/`/g)?.length ?? 0) / 2 : 0;
};

const exists = async (p: string) => !!(await Deno.stat(p).catch(() => null));
const removeAll = (p: string) => Deno.remove(p, { recursive: true }).catch(() => {});
const readText = (p: string) => Deno.readTextFile(p).catch(() => null);

export class UpdateFailure extends Error {
  constructor(readonly code: UpdateError, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const sha256 = async (bytes: Uint8Array<ArrayBuffer>) => hex(await crypto.subtle.digest("SHA-256", bytes));

/** A whole file; `on` follows it, from 0 to 0.99. `size` 0: unknown. */
export async function download(get: typeof fetch, url: string, userAgent: string, size: number, on: (share: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const res = await get(url, { headers: { "user-agent": userAgent } }).catch((e) => {
    throw new UpdateFailure("download", String(e));
  });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new UpdateFailure("download", `HTTP ${res.status}`);
  }
  const total = size || Number(res.headers.get("content-length")) || 0;
  const chunks: Uint8Array[] = [];
  let got = 0;
  try {
    for await (const c of res.body) {
      chunks.push(c);
      got += c.length;
      if (total) on(Math.min(0.99, got / total));
    }
  } catch (e) {
    throw new UpdateFailure("download", String(e));
  }
  if (size && got !== size) throw new UpdateFailure("download", `${got} bytes instead of ${size}`);
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) (out.set(c, at), at += c.length);
  return out;
}

function info(r: Release): UpdateInfo {
  return { version: r.version, notes: r.notes, publishedAt: r.publishedAt, page: r.page, size: r.zip.size };
}

export class Updater {
  private st: Omit<UpdateStatus, "installable" | "previous">;
  private older: Release | null = null;
  private release: Release | null = null;
  private busy: Promise<UpdateStatus> | null = null;
  private fetch: typeof fetch;
  private now: () => Date;

  constructor(private o: UpdaterOptions) {
    this.fetch = o.fetch ?? fetch;
    this.now = o.now ?? (() => new Date());
    this.st = {
      state: o.installDir ? "idle" : "unsupported",
      current: o.current,
      latest: null,
      checkedAt: null,
      progress: null,
      error: null,
    };
  }

  private get dir(): string {
    return join(this.o.installDir!, ".update");
  }

  supported(): boolean {
    return !!this.o.installDir;
  }

  status(): UpdateStatus {
    return { ...this.st, latest: this.st.latest && { ...this.st.latest }, installable: this.installable(), previous: this.older && info(this.older) };
  }

  private installable(): boolean {
    return !!this.release && (this.st.state === "available" || this.st.state === "error");
  }

  canRestart(): boolean {
    return this.st.state === "ready";
  }

  /** Removes what earlier updates left behind (replaced files, half-done downloads); safe to call again later. */
  async cleanOld(): Promise<void> {
    if (!this.o.installDir) return;
    try {
      for await (const e of Deno.readDir(this.dir)) {
        if (/^old(-\d+)?$/.test(e.name) || e.name === "SPLATS.partial") await removeAll(join(this.dir, e.name));
      }
    } catch { /* no .update folder */ }
  }

  /** At start: picks up an update staged by an earlier session, or the launcher's report that applying failed. */
  async init(): Promise<void> {
    if (!this.o.installDir) return;
    await this.cleanOld();
    const staged = join(this.dir, "SPLATS");
    const failed = await readText(join(this.dir, "failed"));
    if (failed !== null) {
      this.o.log.warn(`the launcher could not apply update ${failed.trim()}`);
      await this.discardStaged();
      await Deno.remove(join(this.dir, "failed")).catch(() => {});
      this.st = { ...this.st, state: "error", error: "apply_failed" };
      return;
    }
    const ready = versionOf((await readText(join(this.dir, "ready"))) ?? "");
    if (ready && compareVersions(ready, this.o.current) > 0 && (await exists(staged))) {
      let saved: UpdateInfo | null = null;
      try {
        saved = JSON.parse((await readText(join(this.dir, "release.json"))) ?? "null");
      } catch { /* written by an older updater, or damaged */ }
      this.st = {
        ...this.st,
        state: "ready",
        progress: 1,
        latest: saved?.version === ready
          ? saved
          : { version: ready, notes: "", publishedAt: null, page: `https://github.com/${this.o.repo}/releases`, size: 0 },
      };
      return;
    }
    await this.discardStaged();
  }

  private async discardStaged(): Promise<void> {
    for (const n of ["ready", "release.json"]) await Deno.remove(join(this.dir, n)).catch(() => {});
    for (const n of ["SPLATS", "SPLATS.partial"]) await removeAll(join(this.dir, n));
  }

  /** Asks GitHub for the latest release (unauthenticated, 60 calls an hour per address: check rarely). */
  async check(): Promise<UpdateStatus> {
    if (!this.o.installDir || this.busy || this.st.state === "ready" || this.st.state === "checking") return this.status();
    this.st = { ...this.st, state: "checking", error: null };
    try {
      let res: Response;
      try {
        res = await this.fetch(`https://api.github.com/repos/${this.o.repo}/releases/latest`, {
          headers: { accept: "application/vnd.github+json", "user-agent": this.o.userAgent, "x-github-api-version": "2022-11-28" },
        });
      } catch (e) {
        throw new UpdateFailure("network", String(e));
      }
      if (!res.ok) {
        await res.body?.cancel();
        if (res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) {
          throw new UpdateFailure("rate_limited");
        }
        throw new UpdateFailure(res.status === 404 ? "no_release" : "network", `HTTP ${res.status}`);
      }
      const rel = parseRelease(await res.json().catch(() => null), this.o.repo);
      if (!rel) throw new UpdateFailure("no_release", "latest release has no installable zip");
      const newer = compareVersions(rel.version, this.o.current) > 0;
      this.release = newer ? rel : null;
      this.st = { ...this.st, state: newer ? "available" : "uptodate", latest: info(rel), checkedAt: this.now().toISOString(), error: null };
      if (newer) this.o.log.info(`update available: ${rel.version}`);
    } catch (e) {
      this.fail(e, "check");
    }
    return this.status();
  }

  /**
   * The version to go back to (1.9.9): `from`, the one this PC had before, when it is still published; else the latest
   * one older than this one. Its details are in status().previous.
   */
  async findPrevious(from: string | null): Promise<UpdateStatus> {
    if (!this.o.installDir || this.busy) return this.status();
    try {
      const res = await this.fetch(`https://api.github.com/repos/${this.o.repo}/releases?per_page=30`, {
        headers: { accept: "application/vnd.github+json", "user-agent": this.o.userAgent, "x-github-api-version": "2022-11-28" },
      }).catch((e) => {
        throw new UpdateFailure("network", String(e));
      });
      if (!res.ok) {
        await res.body?.cancel();
        throw new UpdateFailure(res.status === 429 || res.status === 403 ? "rate_limited" : "network", `HTTP ${res.status}`);
      }
      const all = await res.json().catch(() => null);
      const older = (Array.isArray(all) ? all : []).map((r) => parseRelease(r, this.o.repo))
        .filter((r): r is Release => !!r && compareVersions(r.version, this.o.current) < 0 && compareVersions(r.version, FLOOR) >= 0)
        .sort((a, b) => compareVersions(b.version, a.version));
      this.older = older.find((r) => r.version === from) ?? older[0] ?? null;
      if (!this.older) throw new UpdateFailure("no_previous");
      if (this.st.state === "error") this.st = { ...this.st, state: "idle", error: null };
    } catch (e) {
      this.fail(e, "way back");
    }
    return this.status();
  }

  /** Downloads and stages the version found by findPrevious(). */
  goBack(): Promise<UpdateStatus> {
    if (this.busy) return this.busy;
    if (!this.o.installDir || !this.older) return Promise.resolve(this.status());
    this.busy = this.stage(this.older).finally(() => (this.busy = null));
    return this.busy;
  }

  /** Downloads and stages the release found by check(). Resolves once staged (state "ready") or failed. */
  install(): Promise<UpdateStatus> {
    if (this.busy) return this.busy;
    const rel = this.release;
    if (!this.o.installDir || !rel || !this.installable()) return Promise.resolve(this.status());
    this.busy = this.stage(rel).finally(() => (this.busy = null));
    return this.busy;
  }

  private async stage(rel: Release): Promise<UpdateStatus> {
    this.st = { ...this.st, state: "downloading", progress: 0, error: null };
    try {
      const want = rel.zip.sha256 ?? (await this.publishedHash(rel.zip.hashUrl!));
      const bytes = await download(this.fetch, rel.zip.url, this.o.userAgent, rel.zip.size, (x) => (this.st.progress = x));
      if (await sha256(bytes) !== want) throw new UpdateFailure("bad_hash");
      const partial = join(this.dir, "SPLATS.partial"), staged = join(this.dir, "SPLATS");
      try {
        await Deno.mkdir(this.dir, { recursive: true });
        await this.discardStaged();
        await extractZip(bytes, partial);
      } catch (e) {
        throw new UpdateFailure(e instanceof ZipError ? "bad_package" : "not_writable", String(e));
      }
      for (const parts of REQUIRED) {
        if (!(await exists(join(partial, ...parts)))) throw new UpdateFailure("bad_package", `${parts.join("/")} missing`);
      }
      const config = (await readText(join(partial, "app", "config.ts"))) ?? "";
      const inside = /APP_VERSION = "([^"]+)"/.exec(config)?.[1];
      if (inside !== rel.version) throw new UpdateFailure("bad_package", `contains ${inside ?? "no version"}, not ${rel.version}`);
      if (compareVersions(rel.version, this.o.current) < 0 && schemaOf((await readText(join(partial, "app", "db", "db.ts"))) ?? "") < (this.o.schema ?? 0)) throw new UpdateFailure("too_old", rel.version);
      try {
        await Deno.rename(partial, staged);
        await Deno.writeTextFile(join(this.dir, "release.json"), JSON.stringify(info(rel)));
        await Deno.writeTextFile(join(this.dir, "ready"), rel.version); // last: the launcher only trusts complete stages
      } catch (e) {
        throw new UpdateFailure("not_writable", String(e));
      }
      this.st = { ...this.st, state: "ready", progress: 1, latest: info(rel) };
      this.o.log.info(`update ${rel.version} staged`);
    } catch (e) {
      if (this.o.installDir) await this.discardStaged();
      this.fail(e, "install");
    }
    return this.status();
  }

  private async publishedHash(url: string): Promise<string> {
    const res = await this.fetch(url, { headers: { "user-agent": this.o.userAgent } }).catch((e) => {
      throw new UpdateFailure("download", String(e));
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new UpdateFailure("download", `hash file: HTTP ${res.status}`);
    }
    const m = /\b([0-9a-f]{64})\b/i.exec(await res.text());
    if (!m) throw new UpdateFailure("download", "hash file without a SHA-256");
    return m[1].toLowerCase();
  }

  private fail(e: unknown, what: string) {
    const code: UpdateError = e instanceof UpdateFailure ? e.code : "network";
    this.o.log.warn(`update ${what} failed`, e);
    this.st = { ...this.st, state: "error", error: code, progress: null };
  }
}
