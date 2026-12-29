// The player's own pictures for the screen given to OBS (1.9.7), kept in the folder of SPLATS: one folder per skin, whole in itself, that can be saved
// as a file and opened by somebody else. What comes in is never trusted: a picture is what its first bytes say, a place is a few numbers.
import { join } from "node:path";
import { INKS, LAYERS, PARTS, ZONES } from "../ui/js/skin.js";
import { makeZip } from "../diag/diagnostics.ts";
import { readZip } from "../update/zip.ts";

export type Zone = { x: number; y: number; w: number; h: number; size?: number; align?: "l" | "c" | "r"; color?: string; weight?: number; font?: string; round?: number; on?: string | null };
/** `layers`: the file of each layer; `ink`: one colour for every text, when the player wants it; `from`: a drawing with its places, or a picture. */
export type SkinPart = { layers: Record<string, string>; zones: Record<string, Zone>; from: "drawing" | "picture" | "moving"; ink: string | null };
export type Skin = { id: string; name: string; at: string; parts: Record<string, SkinPart> };

/** One file, a whole skin, how many of them. Moving backgrounds are the heavy ones. */
export const MAX_FILE = 25_000_000, MAX_SKIN = 120_000_000, MAX_SKINS = 24;
const TYPES: Record<string, string> = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", gif: "image/gif", webm: "video/webm", mp4: "video/mp4" };
const ID = /^[a-z0-9]{8}$/, FILE = /^[a-z]+-[a-z]+-[a-z0-9]{6}\.(webp|png|jpg|gif|webm|mp4)$/;

/** What a file is, from its first bytes; null for anything a page could run or that is not a picture. */
export function kindOf(b: Uint8Array): string | null {
  const is = (at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
  if (is(0, "RIFF") && is(8, "WEBP")) return "webp";
  if (b[0] === 0x89 && is(1, "PNG")) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (is(0, "GIF8")) return "gif";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  return is(4, "ftyp") ? "mp4" : null;
}
const rand = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((v) => (v % 36).toString(36)).join("");
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 10) / 10)) : null);
const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : null);
const named = (v: unknown) => String(v ?? "").replace(/[^\p{L}\p{N} '._()-]/gu, "").trim().slice(0, 40);

/** The places of a part, as the page read them in the drawing. */
export function cleanZones(raw: unknown, part: string): Record<string, Zone> {
  const { w: W, h: H } = PARTS[part], out: Record<string, Zone> = {};
  for (const [id, v] of Object.entries(obj(raw))) {
    if (!(id in ZONES)) continue;
    const z = obj(v), x = num(z.x, -W, 2 * W), y = num(z.y, -H, 2 * H), w = num(z.w, 1, 2 * W), h = num(z.h, 1, 2 * H);
    if (x === null || y === null || w === null || h === null) continue;
    const size = num(z.size, 4, 600), weight = num(z.weight, 100, 900), color = hex(z.color), round = num(z.round, 0, 2000), font = String(z.font ?? "").replace(/[^\p{L}\p{N} .-]/gu, "").trim().slice(0, 60);
    out[id] = {
      x, y, w, h, ...(size === null ? {} : { size }), ...(weight === null ? {} : { weight: Math.round(weight / 100) * 100 }), ...(color ? { color } : {}), ...(round ? { round } : {}), ...(font ? { font } : {}),
      align: z.align === "c" || z.align === "r" ? z.align : "l", on: INKS.includes(String(z.on)) ? String(z.on) : null,
    };
  }
  return out;
}
/** A skin read from its file: only what is known, and only the files that are there. */
function cleanSkin(raw: unknown, id: string, there: Set<string>): Skin {
  const s = obj(raw), parts: Skin["parts"] = {};
  for (const [k, v] of Object.entries(obj(s.parts))) {
    if (!(k in PARTS)) continue;
    const p = obj(v), layers = Object.fromEntries(Object.entries(obj(p.layers)).filter(([l, f]) => LAYERS.includes(l) && typeof f === "string" && FILE.test(f) && there.has(f))) as Record<string, string>;
    if (Object.keys(layers).length) parts[k] = { layers, zones: cleanZones(p.zones, k), from: p.from === "drawing" || p.from === "moving" ? p.from : "picture", ink: hex(p.ink) };
  }
  return { id, name: named(s.name), at: typeof s.at === "string" && !Number.isNaN(Date.parse(s.at)) ? s.at : new Date(0).toISOString(), parts };
}

export class Skins {
  private all: Map<string, Skin> | null = null;
  private weights = new Map<string, number>();
  constructor(private dir: string) {}

  private folder = (id: string) => join(this.dir, id);
  /** Every skin on this PC, the oldest first. */
  async list(): Promise<Skin[]> {
    if (!this.all) {
      const all = new Map<string, Skin>();
      try {
        for await (const e of Deno.readDir(this.dir)) {
          if (!e.isDirectory || !ID.test(e.name)) continue;
          const there = new Set<string>();
          let bytes = 0;
          for await (const f of Deno.readDir(this.folder(e.name))) {
            there.add(f.name);
            bytes += (await Deno.stat(join(this.folder(e.name), f.name))).size;
          }
          const raw = await Deno.readTextFile(join(this.folder(e.name), "skin.json")).then(JSON.parse).catch(() => null);
          if (raw) all.set(e.name, cleanSkin(raw, e.name, there)), this.weights.set(e.name, bytes);
        }
      } catch { /* none yet */ }
      this.all = new Map([...all].sort((a, b) => a[1].at.localeCompare(b[1].at)));
    }
    return [...this.all.values()];
  }
  /** The skin in use, as soon as the list was read. */
  peek(id: string | null): Skin | null {
    return (id && this.all?.get(id)) || null;
  }
  bytes = (id: string) => this.weights.get(id) ?? 0;
  private async save(s: Skin) {
    await Deno.mkdir(this.folder(s.id), { recursive: true });
    await Deno.writeTextFile(join(this.folder(s.id), "skin.json"), JSON.stringify(s, null, 1));
    this.all!.set(s.id, s);
    // What no part uses any more goes away.
    const used = new Set(["skin.json", ...Object.values(s.parts).flatMap((p) => Object.values(p.layers))]);
    let n = 0;
    for await (const f of Deno.readDir(this.folder(s.id))) {
      const path = join(this.folder(s.id), f.name);
      if (used.has(f.name)) n += (await Deno.stat(path)).size;
      else await Deno.remove(path).catch(() => {});
    }
    this.weights.set(s.id, n);
    return s;
  }
  /** @returns null when there are too many already */
  async create(name: string): Promise<Skin | null> {
    if ((await this.list()).length >= MAX_SKINS) return null;
    return await this.save({ id: rand(8), name: named(name), at: new Date().toISOString(), parts: {} });
  }
  async rename(id: string, name: string) {
    const s = (await this.list()).find((x) => x.id === id);
    if (s && named(name)) await this.save({ ...s, name: named(name) });
  }
  async remove(id: string) {
    await this.list();
    if (!this.all!.delete(id)) return;
    this.weights.delete(id);
    await Deno.remove(this.folder(id), { recursive: true }).catch(() => {});
  }

  /** The pictures of a part, in the place of those it had. @returns what is wrong, null when it is kept */
  async put(id: string, part: string, files: Record<string, Uint8Array>, o: { zones?: unknown; from?: unknown; ink?: unknown }): Promise<"not_found" | "skin_type" | "skin_big" | null> {
    const s = (await this.list()).find((x) => x.id === id);
    if (!s || !(part in PARTS)) return "not_found";
    const layers: Record<string, string> = {}, list = Object.entries(files).filter(([l]) => LAYERS.includes(l));
    if (!list.length) return "skin_type";
    if (list.some(([, b]) => b.length > MAX_FILE) || this.bytes(id) + list.reduce((n, [, b]) => n + b.length, 0) > MAX_SKIN) return "skin_big";
    for (const [l, b] of list) {
      const kind = kindOf(b);
      if (!kind) return "skin_type";
      layers[l] = `${part}-${l}-${rand(6)}.${kind}`;
    }
    await Deno.mkdir(this.folder(id), { recursive: true });
    for (const [l, b] of list) await Deno.writeFile(join(this.folder(id), layers[l]), b);
    await this.save({ ...s, parts: { ...s.parts, [part]: { layers, zones: cleanZones(o.zones, part), from: o.from === "drawing" || o.from === "moving" ? o.from : "picture", ink: hex(o.ink) } } });
    return null;
  }
  /** One colour for all the texts of a part, or the drawing's own. */
  async ink(id: string, part: string, color: unknown) {
    const s = (await this.list()).find((x) => x.id === id);
    if (s?.parts[part]) await this.save({ ...s, parts: { ...s.parts, [part]: { ...s.parts[part], ink: hex(color) } } });
  }
  async drop(id: string, part: string) {
    const s = (await this.list()).find((x) => x.id === id);
    if (!s?.parts[part]) return;
    const { [part]: _, ...parts } = s.parts;
    await this.save({ ...s, parts });
  }

  /** A picture, for the screen of OBS and the studio's page. */
  async file(id: string, name: string): Promise<Response | null> {
    if (!ID.test(id) || !FILE.test(name)) return null;
    const bytes = await Deno.readFile(join(this.folder(id), name)).catch(() => null);
    // Its name changes with its content.
    return bytes && new Response(bytes, { headers: { "content-type": TYPES[name.split(".").at(-1)!], "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
  }
  /** The whole skin as one file, to keep it or to give it. */
  async pack(id: string): Promise<{ name: string; bytes: Uint8Array } | null> {
    const s = (await this.list()).find((x) => x.id === id);
    if (!s) return null;
    const files: Record<string, Uint8Array> = { "skin.json": new TextEncoder().encode(JSON.stringify({ splats: 1, ...s }, null, 1)) };
    for (const f of new Set(Object.values(s.parts).flatMap((p) => Object.values(p.layers)))) files[f] = await Deno.readFile(join(this.folder(id), f));
    return { name: s.name, bytes: makeZip(files) };
  }
  /** Somebody's skin: its pictures are checked one by one, whatever its list says. */
  async open(zip: Uint8Array<ArrayBuffer>): Promise<Skin | "skin_bad" | "skin_many"> {
    const files = new Map<string, Uint8Array>();
    let raw: unknown = null, n = 0;
    try {
      for await (const { path, bytes } of readZip(zip, MAX_FILE)) {
        const name = path.split("/").at(-1)!;
        if ((n += bytes.length) > MAX_SKIN) return "skin_bad";
        if (name === "skin.json") raw = JSON.parse(new TextDecoder().decode(bytes));
        else if (FILE.test(name) && kindOf(bytes) === name.split(".").at(-1)) files.set(name, bytes);
      }
    } catch {
      return "skin_bad";
    }
    const id = rand(8), s = cleanSkin(raw, id, new Set(files.keys()));
    if (!Object.keys(s.parts).length) return "skin_bad";
    if ((await this.list()).length >= MAX_SKINS) return "skin_many";
    await Deno.mkdir(this.folder(id), { recursive: true });
    for (const f of new Set(Object.values(s.parts).flatMap((p) => Object.values(p.layers)))) await Deno.writeFile(join(this.folder(id), f), files.get(f)!);
    return await this.save({ ...s, at: new Date().toISOString() });
  }
}

/** The addresses of a skin's pictures, for whoever draws it. */
export const drawnAt = (s: Skin) => Object.fromEntries(Object.entries(s.parts).map(([k, p]) => [k, { ...p, layers: Object.fromEntries(Object.entries(p.layers).map(([l, f]) => [l, `/api/studio/skins/${s.id}/file/${f}`])) }]));
