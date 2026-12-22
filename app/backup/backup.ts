// Backups (spec §4 bis): one .splats file with the database and the raw SplatNet archive.
// The Nintendo tokens (accounts/) are never included: a backup can be shared or lost without risk.
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { openDb } from "../db/db.ts";
import type { Repo } from "../db/repo.ts";
import type { Paths } from "../config.ts";
import { tarPack, tarUnpack } from "./tar.ts";

export const BACKUP_FORMAT = "splats-backup";
/** Settings that are secrets of this PC (Discord webhook, phone key): never written to a backup, kept on restore. */
/** Kept out of backups and left as they are by a restore: secrets, and facts about this PC's install. */
export const LOCAL_META = ["discord", "phone", "obs", "lastRunVersion", "updatedFrom", "backupCopyDir", "backupCopyAt", "backupCopyError"];
export const MAX_BACKUP_BYTES = 512 * 1024 * 1024;
const AUTO_DAYS = 7, AUTO_KEEP = 4;

export class BackupError extends Error {}

async function pipe(bytes: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(t)).arrayBuffer());
}

async function* walk(dir: string, rel: string): AsyncGenerator<{ path: string; rel: string }> {
  let entries: Deno.DirEntry[] = [];
  try {
    entries = await Array.fromAsync(Deno.readDir(dir));
  } catch {
    return;
  }
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.isDirectory) yield* walk(join(dir, e.name), `${rel}/${e.name}`);
    else if (e.isFile && !e.name.endsWith(".tmp")) yield { path: join(dir, e.name), rel: `${rel}/${e.name}` };
  }
}

export async function makeBackup(repo: Repo, paths: Paths, version: string): Promise<Uint8Array> {
  const tmp = await Deno.makeTempFile({ suffix: ".db" });
  await Deno.remove(tmp);
  try {
    // A fresh file filled row by row: no VACUUM INTO (the packaged app runs without -A, and Deno then forbids
    // ATTACH, which VACUUM uses), and no stale bytes of deleted secrets copied along with the pages.
    copyDatabase(repo.db, tmp, (table, row) => !(table === "meta" && LOCAL_META.includes(String(row.k))));
    const files = [
      {
        name: "manifest.json",
        data: new TextEncoder().encode(JSON.stringify({
          format: BACKUP_FORMAT,
          version: 1,
          app: version,
          at: new Date().toISOString(),
          accounts: repo.listAccounts().map((a) => ({ id: a.id, name: a.name, nameId: a.nameId })),
        })),
      },
      { name: "splats.db", data: await Deno.readFile(tmp) },
    ];
    for await (const f of walk(paths.raw, "raw")) files.push({ name: f.rel, data: await Deno.readFile(f.path) });
    return await pipe(tarPack(files), new CompressionStream("gzip"));
  } finally {
    for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`, `${tmp}-journal`]) await Deno.remove(f).catch(() => {});
  }
}

type Row = Record<string, SQLInputValue>;

/** Copies the schema and the rows of `src` into a new database file, without ATTACH. */
function copyDatabase(src: DatabaseSync, file: string, keep: (table: string, row: Row) => boolean) {
  const out = new DatabaseSync(file);
  try {
    const objects = src.prepare(
      "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type = 'table' DESC, rowid",
    ).all() as { type: string; name: string; sql: string }[];
    const tables = objects.filter((o) => o.type === "table");
    out.exec("BEGIN");
    for (const t of tables) out.exec(t.sql);
    for (const t of tables) {
      const cols = (src.prepare(`PRAGMA table_info("${t.name}")`).all() as { name: string }[]).map((c) => c.name);
      if (!cols.length) continue;
      const list = cols.map((c) => `"${c}"`).join(", ");
      const ins = out.prepare(`INSERT INTO "${t.name}" (${list}) VALUES (${cols.map(() => "?").join(", ")})`);
      for (const row of src.prepare(`SELECT ${list} FROM "${t.name}"`).iterate() as Iterable<Row>) {
        if (keep(t.name, row)) ins.run(...cols.map((c) => row[c]));
      }
    }
    for (const o of objects) if (o.type !== "table") out.exec(o.sql);
    const hasSeq = src.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'").get();
    if (hasSeq) {
      out.exec("DELETE FROM sqlite_sequence");
      const ins = out.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)");
      for (const r of src.prepare("SELECT name, seq FROM sqlite_sequence").all() as { name: string; seq: number }[]) ins.run(r.name, r.seq);
    }
    out.exec("COMMIT");
    const v = (src.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
    out.exec(`PRAGMA user_version = ${Number(v) | 0}`);
  } finally {
    out.close();
  }
}

/** Replaces every table of the live database with the backup's, then adds its raw files. */
export async function restoreBackup(repo: Repo, paths: Paths, bytes: Uint8Array): Promise<{ matches: number }> {
  let files: { name: string; data: Uint8Array }[];
  try {
    files = tarUnpack(await pipe(bytes, new DecompressionStream("gzip")));
  } catch {
    throw new BackupError("not a backup");
  }
  const manifest = files.find((f) => f.name === "manifest.json");
  const db = files.find((f) => f.name === "splats.db");
  let meta: { format?: string } = {};
  try {
    meta = JSON.parse(new TextDecoder().decode(manifest?.data ?? new Uint8Array()));
  } catch { /* checked below */ }
  if (meta.format !== BACKUP_FORMAT || !db) throw new BackupError("not a backup");

  const tmp = await Deno.makeTempFile({ suffix: ".db" });
  try {
    await Deno.writeFile(tmp, db.data);
    try {
      openDb(tmp).close(); // brings an older backup up to the current schema
    } catch {
      throw new BackupError("damaged backup");
    }
    const live = repo.db;
    const keep = LOCAL_META.map((k) => [k, repo.getMeta(k)] as const);
    // Read the backup through its own connection: ATTACH is forbidden in the packaged app (see makeBackup).
    const src = new DatabaseSync(tmp);
    try {
      const tables = (live.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
        .map((t) => t.name);
      const theirTables = new Set(
        (src.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name),
      );
      live.exec("PRAGMA foreign_keys = OFF");
      live.exec("BEGIN");
      try {
        for (const t of tables) {
          live.exec(`DELETE FROM "${t}"`);
          if (!theirTables.has(t)) continue;
          const cols = (live.prepare(`PRAGMA table_info("${t}")`).all() as { name: string }[]).map((c) => c.name);
          const theirs = new Set((src.prepare(`PRAGMA table_info("${t}")`).all() as { name: string }[]).map((c) => c.name));
          const both = cols.filter((c) => theirs.has(c));
          if (!both.length) continue;
          const list = both.map((c) => `"${c}"`).join(", ");
          const ins = live.prepare(`INSERT INTO "${t}" (${list}) VALUES (${both.map(() => "?").join(", ")})`);
          for (const row of src.prepare(`SELECT ${list} FROM "${t}"`).iterate() as Iterable<Row>) {
            ins.run(...both.map((c) => row[c]));
          }
        }
        for (const [k, v] of keep) {
          live.prepare("DELETE FROM meta WHERE k = ?").run(k);
          if (v != null) live.prepare("INSERT INTO meta (k, v) VALUES (?, ?)").run(k, v);
        }
        if (theirTables.has("sqlite_sequence")) {
          live.exec("DELETE FROM sqlite_sequence");
          const ins = live.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)");
          for (const r of src.prepare("SELECT name, seq FROM sqlite_sequence").all() as { name: string; seq: number }[]) ins.run(r.name, r.seq);
        }
        live.exec("COMMIT");
      } catch (e) {
        live.exec("ROLLBACK");
        throw e;
      } finally {
        live.exec("PRAGMA foreign_keys = ON");
      }
    } finally {
      src.close();
    }
  } finally {
    for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`, `${tmp}-journal`]) await Deno.remove(f).catch(() => {});
  }
  for (const f of files) {
    if (!f.name.startsWith("raw/")) continue;
    const parts = f.name.split("/").slice(1);
    if (!parts.length || parts.some((p) => !p || p === "." || p === ".." || p.includes("\\") || p.includes(":"))) continue;
    const target = join(paths.raw, ...parts);
    await Deno.mkdir(join(target, ".."), { recursive: true });
    await Deno.writeFile(target, f.data);
  }
  return { matches: Number((repo.db.prepare("SELECT COUNT(*) AS n FROM matches").get() as { n: number }).n) };
}

/** Once a week, a copy in <data>/backups; the 4 most recent are kept. */
export async function autoBackup(repo: Repo, paths: Paths, version: string, now = new Date()): Promise<string | null> {
  const last = Date.parse(repo.getMeta("autoBackupAt") ?? "");
  if (Number.isFinite(last) && now.getTime() - last < AUTO_DAYS * 86400000) return null;
  if (!repo.listAccounts().length) return null;
  const dir = join(paths.data, "backups");
  await Deno.mkdir(dir, { recursive: true });
  const file = join(dir, backupName(now));
  await Deno.writeFile(file, await makeBackup(repo, paths, version));
  repo.setMeta("autoBackupAt", now.toISOString());
  const old = (await Array.fromAsync(Deno.readDir(dir))).filter((e) => e.isFile && e.name.endsWith(".splats")).map((e) => e.name).sort();
  for (const name of old.slice(0, Math.max(0, old.length - AUTO_KEEP))) await Deno.remove(join(dir, name)).catch(() => {});
  return file;
}

export const backupName = (d = new Date()) => `SPLATS-sauvegarde-${d.toISOString().slice(0, 10)}.splats`;

/** A backup now in <data>/backups (today's file replaced), the 4 most recent kept. */
export async function writeLocalBackup(repo: Repo, paths: Paths, version: string, now = new Date()): Promise<string> {
  const dir = join(paths.data, "backups");
  await Deno.mkdir(dir, { recursive: true });
  const file = join(dir, backupName(now));
  await Deno.writeFile(file, await makeBackup(repo, paths, version));
  await keepNewest(dir, AUTO_KEEP);
  return file;
}

async function keepNewest(dir: string, keep: number) {
  const names = (await Array.fromAsync(Deno.readDir(dir))).filter((e) => e.isFile && /^SPLATS-sauvegarde-.*\.splats$/.test(e.name)).map((e) => e.name).sort();
  for (const name of names.slice(0, Math.max(0, names.length - keep))) await Deno.remove(join(dir, name)).catch(() => {});
}

export type CopyDirError = "notAbsolute" | "notFound" | "notWritable" | "insideData";
const isAbsolute = (p: string) => /^([a-zA-Z]:[\\/]|\\\\|\/)/.test(p);

/**
 * 1.3.15: checks a folder for the copies off the PC (OneDrive, a USB key): an absolute path, an existing folder or
 * one whose parent exists (then created), that SPLATS can write to, not inside its own data folder.
 */
export async function checkCopyDir(dir: string, paths: Paths): Promise<CopyDirError | null> {
  if (!isAbsolute(dir)) return "notAbsolute";
  const norm = (p: string) => p.replace(/[\\/]+$/, "").replace(/\\/g, "/").toLowerCase();
  if (norm(dir) === norm(paths.data) || norm(dir).startsWith(`${norm(paths.data)}/`)) return "insideData";
  try {
    if (!(await Deno.stat(dir)).isDirectory) return "notFound";
  } catch {
    try {
      await Deno.mkdir(dir); // the parent must exist: a missing drive or a mistyped path stays an error
    } catch {
      return "notFound";
    }
  }
  try {
    const probe = join(dir, ".splats-test");
    await Deno.writeTextFile(probe, "ok");
    await Deno.remove(probe);
  } catch {
    return "notWritable";
  }
  return null;
}

/**
 * The newest local backup copied to the folder chosen off the PC, 4 kept there. Once a week, or now when forced
 * (after a failure, the next try is at the next check: a USB key plugged back in is caught up).
 */
export async function copyBackup(repo: Repo, paths: Paths, now = new Date(), force = false): Promise<{ ok: boolean; file?: string; error?: string } | null> {
  const dir = repo.getMeta("backupCopyDir");
  if (!dir) return null;
  const last = Date.parse(repo.getMeta("backupCopyAt") ?? "");
  if (!force && Number.isFinite(last) && now.getTime() - last < AUTO_DAYS * 86400000) return null;
  const local = join(paths.data, "backups");
  const names = (await Array.fromAsync(Deno.readDir(local)).catch(() => [])).filter((e) => e.isFile && e.name.endsWith(".splats")).map((e) => e.name).sort();
  const newest = names.at(-1);
  if (!newest) return null;
  try {
    await Deno.copyFile(join(local, newest), join(dir, newest));
    await keepNewest(dir, AUTO_KEEP);
    repo.setMeta("backupCopyAt", now.toISOString());
    repo.setMeta("backupCopyError", "");
    return { ok: true, file: join(dir, newest) };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    repo.setMeta("backupCopyError", JSON.stringify({ at: now.toISOString(), message }));
    return { ok: false, error: message };
  }
}
