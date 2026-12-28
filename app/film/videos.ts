// The player's own recordings (1.9.5): SPLATS looks where the player says they are, finds which one holds each match from the times,
// and hands the file to the page as it is. Nothing is copied, moved or changed, and only files found in those folders are served.
import { basename, extname, isAbsolute, join, normalize } from "node:path";
import type { Repo } from "../db/repo.ts";

/** What Chrome and Edge can play. FLV is found too, only to say it has to be converted. */
const TYPES: Record<string, string> = {
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/mp4", ".mkv": "video/x-matroska", ".webm": "video/webm", ".flv": "",
};
export const VIDEOS_KEY = "videos";
/** Folders inside a folder are read too (OBS and the Xbox bar make some), two levels down and no more. */
const DEPTH = 2, MAX_FILES = 1500, MAX_FOLDERS = 6, MAX_CHOSEN = 200;
const FRESH_MS = 60_000;
/** A match may begin a little before the file says it does: names and clocks are not exact. */
const LOOSE_SEC = 150;
/** A recording begun less than this long ago may still be going: Windows only writes its time of change once it is closed. */
const MAY_GO_ON_MS = 16 * 3600_000, GROWS_MS = 900;

/** `files`: the ones chosen one by one (1.9.6), wherever they are. */
export type VideoPrefs = { on: boolean; folders: string[]; files: string[] };
export type Video = { id: string; path: string; name: string; size: number; from: number; to: number; by: "name" | "birth" | "end"; plays: boolean; /** still being recorded */ live?: boolean };

export function readVideos(repo: Repo): VideoPrefs {
  try {
    const v = JSON.parse(repo.getMeta(VIDEOS_KEY) ?? "null");
    return { on: v?.on === true, folders: cleanFolders(v?.folders), files: (Array.isArray(v?.files) ? v.files : []).filter((x: unknown): x is string => typeof x === "string" && isAbsolute(x)).slice(0, MAX_CHOSEN) };
  } catch {
    return { on: false, folders: [], files: [] };
  }
}
export function cleanFolders(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const list = raw.filter((x): x is string => typeof x === "string").map((x) => x.trim().replace(/^"(.*)"$/, "$1")).filter((x) => x && x.length < 400 && isAbsolute(x)).map((x) => normalize(x).replace(/(?<=.)[\\/]+$/, ""));
  return [...new Set(list)].slice(0, MAX_FOLDERS);
}

/**
 * The time written in a file's name, on this PC's clock: OBS ("2026-12-27 21-08-14.mkv"), the Xbox bar ("Name 2026-12-27
 * 21-08-14.mp4"), others with dots or underscores, and the Switch ("2026122721081400-....mp4", the moment the button was pressed).
 */
export function timeInName(name: string): { at: number; end: boolean } | null {
  const sw = /^(20\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\d\d-[0-9A-F]{16,}/i.exec(name);
  const m = sw ?? /(20\d\d)[-_. ]?([01]\d)[-_. ]?([0-3]\d)(?:[-_. T]|\s|at){1,4}([0-2]\d)[-_.:h ]?([0-5]\d)(?:[-_.:m ]?([0-5]\d))?/.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? 0));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23) return null;
  const at = new Date(y, mo - 1, d, h, mi, s).getTime();
  return Number.isFinite(at) ? { at, end: !!sw } : null;
}

/** When a recording starts and ends, from its name and what the disk remembers. A copied file is "born" after its last change. */
export function spanOf(name: string, st: { mtime: number; birth: number | null }): Pick<Video, "from" | "to" | "by"> {
  const n = timeInName(name);
  if (n?.end) return { from: n.at - 32_000, to: n.at, by: "end" };
  if (n && n.at <= st.mtime + 5000) return { from: n.at, to: Math.max(st.mtime, n.at), by: "name" };
  if (st.birth !== null && st.birth < st.mtime - 5000) return { from: st.birth, to: st.mtime, by: "birth" };
  return { from: st.mtime - 4 * 3600_000, to: st.mtime, by: "end" }; // only the end is known: the page finds the length
}

export const idOf = async (path: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path)))].slice(0, 9).map((b) => b.toString(16).padStart(2, "0")).join("");

export class VideoShelf {
  private seen: { at: number; key: string; list: Video[] } | null = null;
  private job: Promise<Video[]> | null = null;
  private sizes = new Map<string, number>();

  constructor(private wait = GROWS_MS) {}

  /** @param chosen files outside of the folders */
  async list(folders: string[], chosen: string[] = [], fresh = false): Promise<Video[]> {
    const key = [...folders, "", ...chosen].join("|");
    if (!fresh && this.seen && this.seen.key === key && Date.now() - this.seen.at < FRESH_MS) return this.seen.list;
    this.job ??= this.scan(folders, chosen).then((list) => {
      this.seen = { at: Date.now(), key, list };
      return list;
    }).finally(() => (this.job = null));
    return await this.job;
  }

  private async scan(folders: string[], chosen: string[]): Promise<Video[]> {
    const files: { path: string; name: string; st: Deno.FileInfo }[] = [], done = new Set<string>();
    const walk = async (dir: string, depth: number) => {
      if (done.has(dir) || files.length >= MAX_FILES) return;
      done.add(dir);
      const inner: string[] = [];
      try {
        for await (const e of Deno.readDir(dir)) {
          const path = join(dir, e.name);
          if (e.isDirectory) inner.push(path);
          else if (e.isFile && extname(e.name).toLowerCase() in TYPES && files.length < MAX_FILES) {
            const st = await Deno.stat(path).catch(() => null);
            if (st && st.size > 0) files.push({ path, name: e.name, st });
          }
        }
      } catch {
        return; // gone, or not allowed
      }
      if (depth < DEPTH) for (const d of inner) await walk(d, depth + 1);
    };
    for (const f of folders) await walk(f, 0);
    for (const path of chosen) {
      if (files.some((f) => f.path === path)) continue;
      const st = await Deno.stat(path).catch(() => null);
      if (st?.isFile && st.size > 0) files.push({ path, name: basename(path), st });
    }
    const out = await Promise.all(files.map(async ({ path, name, st }) => ({
      id: await idOf(path), path, name, size: st.size, plays: !!TYPES[extname(name).toLowerCase()],
      ...spanOf(name, { mtime: st.mtime?.getTime() ?? 0, birth: st.birthtime?.getTime() ?? null }),
    })));
    return (await this.going(out)).sort((a, b) => b.to - a.to);
  }

  /** The recordings OBS is still writing last until now: their size says so, from one look to the next. */
  private async going(list: Video[], now = Date.now()): Promise<Video[]> {
    const before = this.sizes, late = list.filter((v) => v.by !== "end" && now - v.from < MAY_GO_ON_MS && now > v.from).sort((a, b) => b.from - a.from).slice(0, 3);
    this.sizes = new Map(late.map((v) => [v.path, v.size]));
    const grew = new Set(late.filter((v) => (before.get(v.path) ?? v.size) < v.size)), ask = late.filter((v) => !before.has(v.path));
    if (ask.length) {
      await new Promise((r) => setTimeout(r, this.wait));
      for (const v of ask) if (((await Deno.stat(v.path).catch(() => null))?.size ?? 0) > v.size) grew.add(v);
    }
    return list.map((v) => (grew.has(v) ? { ...v, to: Math.max(v.to, now), live: true } : v));
  }

  /** The recording that holds a match: one that plays, whose times are the best known, then the one that holds the most of it. */
  static holding(list: Video[], from: number, to: number, known: Record<string, { l: number | null }> = {}): Video | null {
    return VideoShelf.allHolding(list, from, to, known)[0] ?? null;
  }
  /** All of them, the best first: the player's own, and those teammates gave. */
  static allHolding(list: Video[], from: number, to: number, known: Record<string, { l: number | null }> = {}): Video[] {
    // Only its end is written on the file: once it was read, its length says when it began.
    const begins = (v: Video) => (v.by === "end" && known[v.id]?.l ? v.to - known[v.id].l! * 1000 : v.from);
    const held = (v: Video) => Math.min(v.to + LOOSE_SEC * 1000, to) - Math.max(begins(v) - LOOSE_SEC * 1000, from);
    const trust = { name: 2, birth: 1, end: 0 };
    return list.filter((v) => held(v) >= Math.min(20_000, (to - from) * 0.5))
      .sort((a, b) => Number(b.plays) - Number(a.plays) || trust[b.by] - trust[a.by] || held(b) - held(a) || b.size - a.size);
  }
}

/** Folders where nobody keeps a recording, and that would take long to go through. */
const SKIP = /^(?:node_modules|AppData|\.|\$|Windows|Program Files)/i, FIND_MS = 6000, FIND_DEPTH = 4;
/**
 * The place of a file the player chose in the window of Windows: the page only knows its name and its size, so it is looked for where recordings usually are.
 * Nothing the page says is ever taken for a path.
 */
export async function findFile(places: string[], name: string, size: number): Promise<string | null> {
  if (!name || /[\\/]/.test(name) || !(extname(name).toLowerCase() in TYPES)) return null;
  const end = Date.now() + FIND_MS, done = new Set<string>();
  // Every place a little, before any of them deeply.
  let now = places.filter((x) => isAbsolute(x));
  for (let depth = 0; depth <= FIND_DEPTH && now.length; depth++) {
    const next: string[] = [];
    for (const dir of now) {
      if (done.has(dir) || Date.now() > end) continue;
      done.add(dir);
      try {
        for await (const e of Deno.readDir(dir)) {
          if (e.isDirectory && !SKIP.test(e.name)) next.push(join(dir, e.name));
          else if (e.isFile && e.name === name && (await Deno.stat(join(dir, e.name)).catch(() => null))?.size === size) return join(dir, e.name);
        }
      } catch { /* gone, or not allowed */ }
    }
    now = next;
  }
  return null;
}

/** The file itself, whole or the part the player asks for: a browser moves in a video by asking for parts of it. */
export async function serveVideo(v: Video, range: string | null): Promise<Response> {
  const type = TYPES[extname(v.name).toLowerCase()];
  let file: Deno.FsFile;
  try {
    file = await Deno.open(v.path, { read: true });
  } catch {
    return new Response(null, { status: 404 });
  }
  const size = (await file.stat()).size, m = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  let from = 0, to = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) {
      from = Number(m[1]);
      if (m[2]) to = Math.min(Number(m[2]), to);
    } else from = Math.max(0, size - Number(m[2]));
    if (from > to || from >= size) {
      file.close();
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    }
  }
  await file.seek(from, Deno.SeekMode.Start);
  let left = to - from + 1;
  const buf = new Uint8Array(256 * 1024);
  const body = new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const n = left > 0 ? await file.read(left < buf.length ? buf.subarray(0, left) : buf) : null;
        if (n === null) {
          file.close();
          return c.close();
        }
        left -= n;
        c.enqueue(buf.slice(0, n));
      } catch (e) {
        c.error(e);
      }
    },
    cancel() {
      try {
        file.close();
      } catch { /* already closed */ }
    },
  }, { highWaterMark: 1 });
  return new Response(body, {
    status: m ? 206 : 200,
    headers: {
      "content-type": type || "application/octet-stream", "accept-ranges": "bytes", "content-length": String(to - from + 1), "cache-control": "no-store", "x-content-type-options": "nosniff",
      ...(m ? { "content-range": `bytes ${from}-${to}/${size}` } : {}),
    },
  });
}

/** Where recordings usually are on Windows: the Videos folder, which OBS and the Xbox bar both use. */
export async function usualFolders(home = Deno.env.get("USERPROFILE") ?? Deno.env.get("HOME") ?? ""): Promise<string[]> {
  if (!home) return [];
  const out: string[] = [];
  for (const d of [join(home, "Videos"), join(home, "OneDrive", "Videos"), join(home, "OneDrive", "Vidéos")]) if ((await Deno.stat(d).catch(() => null))?.isDirectory) out.push(d);
  return out;
}
/** Where a file somebody downloaded, or was given, usually is. */
export const otherPlaces = (home = Deno.env.get("USERPROFILE") ?? Deno.env.get("HOME") ?? "") => [
  ...(home ? ["Downloads", "Desktop", "Documents", "Bureau", "OneDrive", ""].map((d) => join(home, d)) : []),
  // Then the other disks, from their top.
  ...(Deno.build.os === "windows" ? [..."DEFGHIJKLMNOPQRSTUVWXYZC"].map((d) => `${d}:\\`) : []),
];
