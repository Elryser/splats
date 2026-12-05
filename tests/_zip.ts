// Test helper: writes a small zip (stored or deflated entries), enough to exercise app/update/zip.ts.
// CRCs are left at 0: the reader trusts the release's SHA-256, not the per-entry CRC.

export type ZipInput = { name: string; data?: Uint8Array<ArrayBuffer> | string; method?: 0 | 8; dir?: boolean };

async function deflateRaw(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw")));
  return new Uint8Array(await out.arrayBuffer());
}

export async function makeZip(files: ZipInput[]): Promise<Uint8Array<ArrayBuffer>> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const raw = typeof f.data === "string" ? enc.encode(f.data) : f.data ?? new Uint8Array();
    const method = f.dir ? 0 : f.method ?? 8;
    const body = method === 8 ? await deflateRaw(raw) : raw;
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, method, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(38, f.dir ? 0x10 : 0, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    chunks.push(local, body);
    central.push(cen);
    offset += local.length + body.length;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of all) (out.set(c, at), at += c.length);
  return out;
}

/** The files of a valid SPLATS package for version v, inside a SPLATS/ folder like Compress-Archive makes. */
export function packageFiles(v: string, root = "SPLATS/"): ZipInput[] {
  return [
    ...(root ? [{ name: root, dir: true }] : []),
    { name: `${root}SPLATS.exe`, data: "MZ launcher", method: 0 },
    { name: `${root}app/main.ts`, data: "// main" },
    { name: `${root}app/config.ts`, data: `export const APP_VERSION = "${v}";\n` },
    { name: `${root}runtime/deno.exe`, data: "MZ deno".repeat(200) },
    { name: `${root}LISEZMOI.txt`, data: "é à ü ✓" },
  ];
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}
