// Minimal ustar archive (enough for backups: regular files only, names up to 255 characters).
const enc = new TextEncoder(), dec = new TextDecoder();
const BLOCK = 512;

function header(name: string, size: number): Uint8Array {
  const h = new Uint8Array(BLOCK);
  let base = name, prefix = "";
  if (enc.encode(name).length > 100) {
    const cut = name.lastIndexOf("/", 155);
    if (cut <= 0 || enc.encode(name.slice(cut + 1)).length > 100) throw new Error(`name too long: ${name}`);
    prefix = name.slice(0, cut);
    base = name.slice(cut + 1);
  }
  const put = (s: string, off: number, len: number) => h.set(enc.encode(s).slice(0, len), off);
  const oct = (n: number, len: number) => n.toString(8).padStart(len - 1, "0") + "\0";
  put(base, 0, 100);
  put(oct(0o644, 8), 100, 8);
  put(oct(0, 8), 108, 8);
  put(oct(0, 8), 116, 8);
  put(oct(size, 12), 124, 12);
  put(oct(Math.floor(Date.now() / 1000), 12), 136, 12);
  put("        ", 148, 8);
  put("0", 156, 1);
  put("ustar\0", 257, 6);
  put("00", 263, 2);
  put(prefix, 345, 155);
  const sum = h.reduce((a, b) => a + b, 0);
  put(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8);
  return h;
}

export function tarPack(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const size = files.reduce((a, f) => a + BLOCK + Math.ceil(f.data.length / BLOCK) * BLOCK, 0) + 2 * BLOCK;
  const out = new Uint8Array(size);
  let off = 0;
  for (const f of files) {
    out.set(header(f.name, f.data.length), off);
    off += BLOCK;
    out.set(f.data, off);
    off += Math.ceil(f.data.length / BLOCK) * BLOCK;
  }
  return out;
}

export function tarUnpack(bytes: Uint8Array): { name: string; data: Uint8Array }[] {
  const out = [];
  const str = (off: number, len: number) => dec.decode(bytes.subarray(off, off + len)).replace(/\0.*$/s, "");
  let off = 0;
  while (off + BLOCK <= bytes.length) {
    if (bytes.subarray(off, off + BLOCK).every((b) => b === 0)) break;
    if (str(off + 257, 5) !== "ustar") throw new Error("not a tar archive");
    const size = parseInt(str(off + 124, 12).trim(), 8);
    if (!Number.isFinite(size) || size < 0 || off + BLOCK + size > bytes.length) throw new Error("truncated tar archive");
    const prefix = str(off + 345, 155), base = str(off, 100);
    const type = str(off + 156, 1);
    if (type === "0" || type === "") out.push({ name: prefix ? `${prefix}/${base}` : base, data: bytes.slice(off + BLOCK, off + BLOCK + size) });
    off += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
  }
  return out;
}
