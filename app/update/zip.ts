// Minimal zip reader for the update package: stored and deflated entries, no zip64, no encryption.
// Every name is checked before anything is written, so a bad archive leaves the folder empty.
import { dirname, join } from "node:path";

export class ZipError extends Error {}

type Entry = { path: string; dir: boolean; method: number; start: number; compSize: number; size: number };

const td = new TextDecoder();

function locateEnd(v: DataView): number {
  const min = Math.max(0, v.byteLength - 22 - 0xffff);
  for (let i = v.byteLength - 22; i >= min; i--) if (v.getUint32(i, true) === 0x06054b50) return i;
  throw new ZipError("not a zip file");
}

/** "SPLATS\\app/x.ts" → ["SPLATS", "app", "x.ts"]; null for anything that could leave the target folder. */
function segments(raw: string): string[] | null {
  const name = raw.replace(/\\/g, "/");
  if (!name || name.startsWith("/") || name.includes("\0") || name.includes(":")) return null;
  const parts = name.replace(/\/$/, "").split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return null;
  return parts;
}

function readEntries(bytes: Uint8Array<ArrayBuffer>): Entry[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw new ZipError("not a zip file");
  const end = locateEnd(v);
  const count = v.getUint16(end + 10, true);
  const cdSize = v.getUint32(end + 12, true);
  const cdStart = v.getUint32(end + 16, true);
  if (count === 0xffff || cdStart === 0xffffffff) throw new ZipError("zip64 archives are not supported");
  if (cdStart + cdSize > end) throw new ZipError("truncated zip");
  const out: Entry[] = [];
  let p = cdStart;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || v.getUint32(p, true) !== 0x02014b50) throw new ZipError("damaged central directory");
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const compSize = v.getUint32(p + 20, true);
    const size = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const raw = td.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const dir = /[\\/]$/.test(raw);
    const parts = segments(raw);
    if (!parts) throw new ZipError(`unsafe name in zip: ${raw}`);
    if (flags & 1) throw new ZipError("encrypted zip");
    if (!dir && method !== 0 && method !== 8) throw new ZipError(`unsupported compression ${method}`);
    if (local + 30 > cdStart || v.getUint32(local, true) !== 0x04034b50) throw new ZipError("damaged local header");
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    if (start + compSize > cdStart) throw new ZipError("truncated zip");
    out.push({ path: parts.join("/"), dir, method, start, compSize, size });
  }
  return out;
}

/** The single folder every file sits in (Compress-Archive puts the app in "SPLATS/"), or null. */
function commonRoot(entries: Entry[]): string | null {
  const files = entries.filter((e) => !e.dir);
  if (!files.length) return null;
  const first = files[0].path.split("/")[0];
  return files.every((e) => e.path.includes("/") && e.path.split("/")[0] === first) ? first : null;
}

/** Extracts every file (or those `keep` says yes to) into dest (created if needed) and returns how many files were written. */
export async function extractZip(bytes: Uint8Array<ArrayBuffer>, dest: string, keep: (path: string) => boolean = () => true): Promise<number> {
  const entries = readEntries(bytes);
  const root = commonRoot(entries);
  let n = 0;
  for (const e of entries) {
    const rel = root ? e.path.split("/").slice(1).join("/") : e.path;
    if (!rel || (!e.dir && !keep(rel))) continue;
    const target = join(dest, ...rel.split("/"));
    if (e.dir) {
      await Deno.mkdir(target, { recursive: true });
      continue;
    }
    await Deno.mkdir(dirname(target), { recursive: true });
    const data = bytes.subarray(e.start, e.start + e.compSize);
    const body = new Blob([data]).stream();
    try {
      await Deno.writeFile(target, e.method === 8 ? body.pipeThrough(new DecompressionStream("deflate-raw")) : body);
    } catch (err) {
      throw new ZipError(`could not extract ${e.path}: ${err instanceof Error ? err.message : err}`);
    }
    const got = (await Deno.stat(target)).size;
    if (got !== e.size) throw new ZipError(`${e.path}: ${got} bytes instead of ${e.size}`);
    n++;
  }
  return n;
}

/** The files of a zip one after the other, in memory (1.9.4: an import); one that opens larger than `max` is left out. */
export async function* readZip(bytes: Uint8Array<ArrayBuffer>, max: number): AsyncIterable<{ path: string; bytes: Uint8Array }> {
  for (const e of readEntries(bytes)) {
    if (e.dir || e.size > max) continue;
    const data = bytes.subarray(e.start, e.start + e.compSize);
    if (e.method !== 8) {
      yield { path: e.path, bytes: data };
      continue;
    }
    // The size written in the zip may lie: what comes out is counted.
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let n = 0;
    for await (const c of new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))) if ((n += c.length) > max) break; else parts.push(c as Uint8Array<ArrayBuffer>);
    if (n <= max) yield { path: e.path, bytes: new Uint8Array(await new Blob(parts).arrayBuffer()) };
  }
}
