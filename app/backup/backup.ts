// Backups (spec §4 bis): one .splats file with the database and the raw SplatNet archive.
// The Nintendo tokens (accounts/) are never included: a backup can be shared or lost without risk.
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDb } from "../db/db.ts";
import type { Repo } from "../db/repo.ts";
import type { Paths } from "../config.ts";
import { tarPack, tarUnpack } from "./tar.ts";

export const BACKUP_FORMAT = "splats-backup";
/** Settings that are secrets of this PC (Discord webhook, phone key): never written to a backup, kept on restore. */
const LOCAL_META = ["discord", "phone"];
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
  await Deno.remove(tmp); // VACUUM INTO wants a new file
  try {
    repo.db.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);
    const copy = new DatabaseSync(tmp);
    try {
      copy.prepare(`DELETE FROM meta WHERE k IN (${LOCAL_META.map(() => "?").join(", ")})`).run(...LOCAL_META);
      copy.exec("VACUUM"); // the deleted values must not stay in free pages
    } finally {
      copy.close();
    }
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
    await Deno.remove(tmp).catch(() => {});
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
    live.exec(`ATTACH DATABASE '${tmp.replaceAll("'", "''")}' AS r`);
    try {
      const tables = (live.prepare("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
        .map((t) => t.name);
      live.exec("PRAGMA foreign_keys = OFF");
      live.exec("BEGIN");
      try {
        for (const t of tables) {
          const cols = (live.prepare(`PRAGMA main.table_info("${t}")`).all() as { name: string }[]).map((c) => c.name);
          const theirs = new Set((live.prepare(`PRAGMA r.table_info("${t}")`).all() as { name: string }[]).map((c) => c.name));
          const both = cols.filter((c) => theirs.has(c)).map((c) => `"${c}"`).join(", ");
          live.exec(`DELETE FROM main."${t}"`);
          if (both) live.exec(`INSERT INTO main."${t}" (${both}) SELECT ${both} FROM r."${t}"`);
        }
        for (const [k, v] of keep) {
          live.prepare("DELETE FROM main.meta WHERE k = ?").run(k);
          if (v != null) live.prepare("INSERT INTO main.meta (k, v) VALUES (?, ?)").run(k, v);
        }
        const seq = live.prepare("SELECT 1 FROM r.sqlite_master WHERE name = 'sqlite_sequence'").get();
        if (seq) {
          live.exec("DELETE FROM main.sqlite_sequence");
          live.exec("INSERT INTO main.sqlite_sequence SELECT * FROM r.sqlite_sequence");
        }
        live.exec("COMMIT");
      } catch (e) {
        live.exec("ROLLBACK");
        throw e;
      } finally {
        live.exec("PRAGMA foreign_keys = ON");
      }
    } finally {
      live.exec("DETACH DATABASE r");
    }
  } finally {
    await Deno.remove(tmp).catch(() => {});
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
