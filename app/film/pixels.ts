// Pictures as pixels, in the engine (1.9.5): what OBS gives of the game (an uncompressed BMP, read in place), and the weapons' own
// pictures (PNG). Only what these two need.
import { inflateSync } from "node:zlib";

export type Area = { x: number; y: number; w: number; h: number };
/** Where the game is in a picture of any shape (1.9.8): parts of the smallest 16:9 one that holds it, at the top left; x and w of its width, y of its height. */
export type Place = { x: number; y: number; w: number };

/** A picture of 24 or 32 bits a point, as Qt writes them; null when it is something else. */
export function readBmp(b: Uint8Array): { w: number; h: number; crop: (a: Area) => Uint8ClampedArray; part: (a: Area, r: Place) => Uint8ClampedArray; whole: () => Uint8ClampedArray } | null {
  if (b.length < 54 || b[0] !== 0x42 || b[1] !== 0x4d) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), at = v.getUint32(10, true), w = v.getInt32(18, true), tall = v.getInt32(22, true), bits = v.getUint16(28, true), h = Math.abs(tall), n = bits / 8, line = Math.floor((bits * w + 31) / 32) * 4;
  if ((bits !== 24 && bits !== 32) || w <= 0 || h <= 0 || b.length < at + line * h) return null;
  return {
    w, h,
    /** A part of it, as a 1280 x 720 picture would show it. */
    crop(a) {
      const out = new Uint8ClampedArray(a.w * a.h * 4), kx = w / 1280, ky = h / 720;
      for (let y = 0, q = 0; y < a.h; y++) {
        const sy = Math.min(h - 1, Math.floor((a.y + y + 0.5) * ky)), row = at + (tall > 0 ? h - 1 - sy : sy) * line;
        for (let x = 0; x < a.w; x++, q += 4) {
          const p = row + Math.min(w - 1, Math.floor((a.x + x + 0.5) * kx)) * n;
          out[q] = b[p + 2];
          out[q + 1] = b[p + 1];
          out[q + 2] = b[p];
          out[q + 3] = 255;
        }
      }
      return out;
    },
    /** A part of the game placed at `r`, as a 1280 x 720 picture would show it; black where the picture ends. */
    part(a, r) {
      const out = new Uint8ClampedArray(a.w * a.h * 4), V = Math.max(w, (h * 16) / 9), k = (r.w * V) / 1280, X = r.x * V, Y = (r.y * V * 9) / 16;
      const us = new Int32Array(a.w), fs = new Float32Array(a.w);
      for (let x = 0; x < a.w; x++) {
        const u = X + (a.x + x + 0.5) * k - 0.5;
        us[x] = Math.floor(u);
        fs[x] = u - us[x];
      }
      for (let y = 0; y < a.h; y++) {
        const s = Y + (a.y + y + 0.5) * k - 0.5, j = Math.floor(s), g = s - j, up = at + (tall > 0 ? h - 1 - j : j) * line, low = j + 1 >= h ? up : at + (tall > 0 ? h - 2 - j : j + 1) * line;
        for (let x = 0, q = y * a.w * 4; x < a.w; x++, q += 4) {
          out[q + 3] = 255;
          const i = us[x], f = fs[x];
          if (j < 0 || j >= h || i < 0 || i >= w) continue;
          const p = up + i * n, o = low + i * n, e = i + 1 >= w ? 0 : n, c1 = (1 - f) * (1 - g), c2 = f * (1 - g), c3 = (1 - f) * g, c4 = f * g;
          out[q] = b[p + 2] * c1 + b[p + e + 2] * c2 + b[o + 2] * c3 + b[o + e + 2] * c4;
          out[q + 1] = b[p + 1] * c1 + b[p + e + 1] * c2 + b[o + 1] * c3 + b[o + e + 1] * c4;
          out[q + 2] = b[p] * c1 + b[p + e] * c2 + b[o] * c3 + b[o + e] * c4;
        }
      }
      return out;
    },
    /** All of it. */
    whole() {
      const out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0, q = 0; y < h; y++) for (let x = 0, p = at + (tall > 0 ? h - 1 - y : y) * line; x < w; x++, p += n, q += 4) {
        out[q] = b[p + 2];
        out[q + 1] = b[p + 1];
        out[q + 2] = b[p];
        out[q + 3] = 255;
      }
      return out;
    },
  };
}

/** A PNG of 8 bits a channel, not interlaced: grey, colours, a palette, with or without transparency. null for any other. */
export function readPng(b: Uint8Array): { data: Uint8ClampedArray; width: number; height: number } | null {
  if (b.length < 45 || b[0] !== 0x89 || b[1] !== 0x50) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), parts: Uint8Array[] = [];
  let width = 0, height = 0, kind = -1, palette: Uint8Array | null = null, clear: Uint8Array | null = null;
  for (let p = 8; p + 12 <= b.length;) {
    const len = v.getUint32(p), type = String.fromCharCode(...b.subarray(p + 4, p + 8)), body = b.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      width = v.getUint32(p + 8);
      height = v.getUint32(p + 12);
      kind = body[9];
      if (body[8] !== 8 || body[12] !== 0) return null;
    } else if (type === "PLTE") palette = body;
    else if (type === "tRNS") clear = body;
    else if (type === "IDAT") parts.push(body);
    else if (type === "IEND") break;
    p += 12 + len;
  }
  const n = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[kind];
  if (!n || !width || !height || width * height > 4_000_000 || (kind === 3 && !palette)) return null;
  const all = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  parts.reduce((o, x) => (all.set(x, o), o + x.length), 0);
  let raw: Uint8Array;
  try {
    raw = inflateSync(all);
  } catch {
    return null;
  }
  const line = width * n, data = new Uint8ClampedArray(width * height * 4);
  if (raw.length < (line + 1) * height) return null;
  let above = new Uint8Array(line);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (line + 1)], row = raw.slice(y * (line + 1) + 1, (y + 1) * (line + 1));
    for (let i = 0; i < line; i++) {
      const a = i >= n ? row[i - n] : 0, u = above[i], c = i >= n ? above[i - n] : 0;
      if (f === 1) row[i] += a;
      else if (f === 2) row[i] += u;
      else if (f === 3) row[i] += (a + u) >> 1;
      else if (f === 4) {
        const e = a + u - c, pa = Math.abs(e - a), pu = Math.abs(e - u), pc = Math.abs(e - c);
        row[i] += pa <= pu && pa <= pc ? a : pu <= pc ? u : c;
      }
    }
    for (let x = 0; x < width; x++) {
      const q = (y * width + x) * 4, i = x * n;
      if (kind === 3) {
        const k = row[i];
        data[q] = palette![k * 3];
        data[q + 1] = palette![k * 3 + 1];
        data[q + 2] = palette![k * 3 + 2];
        data[q + 3] = clear && k < clear.length ? clear[k] : 255;
      } else {
        data[q] = row[i];
        data[q + 1] = kind === 2 || kind === 6 ? row[i + 1] : row[i];
        data[q + 2] = kind === 2 || kind === 6 ? row[i + 2] : row[i];
        data[q + 3] = kind === 6 ? row[i + 3] : kind === 4 ? row[i + 1] : 255;
      }
    }
    above = row;
  }
  return { data, width, height };
}

/** How long a recording lasts, in seconds, from what is written at its start (MKV) or in its index (MP4); null when it does not say. */
export async function mediaLength(path: string): Promise<number | null> {
  let f: Deno.FsFile;
  try {
    f = await Deno.open(path, { read: true });
  } catch {
    return null;
  }
  try {
    const size = (await f.stat()).size;
    const read = async (at: number, n: number) => {
      const out = new Uint8Array(Math.max(0, Math.min(n, size - at)));
      await f.seek(at, Deno.SeekMode.Start);
      for (let k = 0; k < out.length;) {
        const r = await f.read(out.subarray(k));
        if (r === null) return out.subarray(0, k);
        k += r;
      }
      return out;
    };
    const head = await read(0, 65_536), v = new DataView(head.buffer, head.byteOffset, head.byteLength);
    if (head.length > 4 && v.getUint32(0) === 0x1a45dfa3) {
      // Matroska: the scale (2A D7 B1), a million by default, and the length as a float (44 89).
      let scale = 1e6, len: number | null = null;
      for (let i = 0; i < head.length - 12; i++) {
        if (head[i] === 0x2a && head[i + 1] === 0xd7 && head[i + 2] === 0xb1 && head[i + 3] >= 0x81 && head[i + 3] <= 0x84) {
          scale = 0;
          for (let k = 0; k < (head[i + 3] & 0x7f); k++) scale = scale * 256 + head[i + 4 + k];
        }
        if (len === null && head[i] === 0x44 && head[i + 1] === 0x89 && (head[i + 2] === 0x88 || head[i + 2] === 0x84)) len = head[i + 2] === 0x88 ? v.getFloat64(i + 3) : v.getFloat32(i + 3);
      }
      const s = len === null ? NaN : (len * scale) / 1e9;
      return s > 0 && s < 200_000 ? s : null;
    }
    for (let at = 0, k = 0; at + 8 <= size && k < 60; k++) {
      const h = await read(at, 16), d = new DataView(h.buffer, h.byteOffset, h.byteLength), type = String.fromCharCode(...h.subarray(4, 8));
      let len = d.getUint32(0);
      if (len === 1 && h.length >= 16) len = Number(d.getBigUint64(8));
      if (type === "moov") {
        const m = await read(at, Math.min(len, 4096)), i = m.findIndex((_, q) => m[q] === 0x6d && m[q + 1] === 0x76 && m[q + 2] === 0x68 && m[q + 3] === 0x64);
        if (i < 0) return null;
        const w = new DataView(m.buffer, m.byteOffset, m.byteLength), long = m[i + 4] === 1, scale = w.getUint32(i + (long ? 24 : 16)), n = long ? Number(w.getBigUint64(i + 28)) : w.getUint32(i + 20), s = n / scale;
        return s > 0 && s < 200_000 ? s : null;
      }
      if (len < 8) return null;
      at += len;
    }
    return null;
  } finally {
    f.close();
  }
}
