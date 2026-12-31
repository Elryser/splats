// A support zip the player can send: versions, counts, sync log, redacted log tail and one anonymized raw match.
// Never contains tokens or other players' names.
import { join } from "node:path";
import type { Paths } from "../config.ts";
import type { Repo } from "../db/repo.ts";
import type { Archive } from "../collect/archive.ts";
import { redact } from "../log.ts";

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Minimal ZIP writer (stored, no compression), UTF-8 names. */
export function makeZip(files: Record<string, Uint8Array>): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const nameB = enc.encode(name);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameB.length, true);
    chunks.push(new Uint8Array(local.buffer), nameB, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, nameB.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/** Reads a zip written by makeZip (tests and self-checks). */
export function readZip(zip: Uint8Array): Record<string, Uint8Array> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eocd = zip.length - 22;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: Record<string, Uint8Array> = {};
  for (let i = 0; i < count; i++) {
    const size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen));
    const localNameLen = v.getUint16(off + 26, true);
    out[name] = zip.subarray(off + 30 + localNameLen, off + 30 + localNameLen + size);
    p += 46 + nameLen;
  }
  return out;
}

/** Replaces every player identity in a raw match with Joueur1…N (same person → same label). */
export function anonymize(raw: unknown): unknown {
  const labels = new Map<string, string>();
  const label = (k: string) => {
    if (!labels.has(k)) labels.set(k, `Joueur${labels.size + 1}`);
    return labels.get(k)!;
  };
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === "object") {
      const o = x as Record<string, unknown>;
      const isPlayer = typeof o.name === "string" && ("nameId" in o || "isMyself" in o || "byname" in o);
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(o)) {
        if (isPlayer && k === "name") out[k] = label(`${o.name}#${o.nameId ?? ""}`);
        else if (isPlayer && (k === "nameId" || k === "byname")) out[k] = "0000";
        else if (isPlayer && k === "id" && typeof v === "string") out[k] = "anonymized";
        else out[k] = walk(v);
      }
      return out;
    }
    return x;
  };
  return walk(raw);
}

async function tail(file: string, bytes = 200_000): Promise<string> {
  try {
    const data = await Deno.readFile(file);
    return new TextDecoder().decode(data.subarray(Math.max(0, data.length - bytes)));
  } catch {
    return "";
  }
}

export async function buildDiagnostics(opts: {
  paths: Paths;
  repo: Repo;
  archive: Archive;
  accountId: string | null;
  status: unknown;
  version: string;
  /** What the player says of the problem (1.9.9): their own words, the page, its last error. */
  about?: Partial<Record<"kind" | "note" | "page" | "error" | "cameFrom", string | null>>;
}): Promise<Uint8Array> {
  const { paths, repo, archive, accountId } = opts;
  const enc = new TextEncoder();
  const counts: Record<string, number> = { total: 0 };
  let sample: unknown = null;
  let replays: { last: unknown; withCode: number } | null = null;
  if (accountId) {
    const last = repo.getMeta(`replays:${accountId}`);
    replays = { last: last ? JSON.parse(last) : null, withCode: repo.countReplayCodes(accountId) };
    counts.total = repo.countMatches({ accountId });
    for (const m of ["turf", "anarchy_open", "anarchy_series", "x", "challenge", "private", "fest"] as const) {
      counts[m] = repo.countMatches({ accountId, modes: [m] });
    }
    const newest = repo.listMatches({ accountId }, { limit: 1, offset: 0 })[0];
    const raw = newest ? await archive.read(accountId, newest.key) : null;
    // A match from stat.ink (1.9.4) is not one of SplatNet's: it says nothing here, and its names stay home.
    if (raw && (raw as { type?: string }).type !== "statink") sample = anonymize(raw);
  }
  const info = {
    version: opts.version,
    deno: Deno.version,
    os: Deno.build.os,
    arch: Deno.build.arch,
    generatedAt: new Date().toISOString(),
    counts,
    replays,
    status: opts.status,
    cameFrom: opts.about?.cameFrom ?? null,
    syncLog: repo.recentSyncLog(50),
  };
  const said = (["kind", "page", "error", "note"] as const).filter((k) => opts.about?.[k]).map((k) => `${k}: ${opts.about![k]!.slice(0, 1500)}`).join("\n");
  return makeZip({
    ...(said ? { "problem.txt": enc.encode(redact(`SPLATS ${opts.version}\n${said}\n`)) } : {}),
    "info.json": enc.encode(redact(JSON.stringify(info, null, 2))),
    "engine.log": enc.encode(redact(await tail(join(paths.logs, "engine.log")))),
    "watch.log": enc.encode(redact(await tail(join(paths.logs, "watch.log")))),
    "sample.json": enc.encode(redact(JSON.stringify(sample, null, 2))),
  });
}
