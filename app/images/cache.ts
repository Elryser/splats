// Local copies of SplatNet and splatoon3.ink images. SplatNet links are signed and expire after a few weeks,
// so every image seen is downloaded once and served by the engine under /img/<key>.
import { dirname, join } from "node:path";
import type { Logger } from "../log.ts";

const KEY_RE = /^[a-z0-9_]+(?:\/[a-z0-9_.-]+)*\.(?:png|jpe?g|webp|svg)$/i;

/** The path after the first "/v<digits>/" segment, e.g. "stage_img/icon/low_resolution/<hash>_0.png". */
export function imageKey(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  // The Switch user icon (SplatNet's userIcon) lives on the Nintendo account CDN: ".../1/<id>", no extension.
  if (u.hostname.endsWith(".baas.nintendo.com")) {
    const id = u.pathname.split("/").filter(Boolean).join("_");
    return /^[a-z0-9_-]+$/i.test(id) ? validKey(`user_icon/${id}.png`) : null;
  }
  const m = /\/v\d+\/(.+)$/.exec(u.pathname);
  return m ? validKey(m[1]) : null;
}

export function validKey(key: string): string | null {
  if (key.includes("..") || key.includes("\\") || !KEY_RE.test(key)) return null;
  return key;
}

export class ImageCache {
  private queue = new Map<string, string>();
  private failed = new Map<string, string>();

  constructor(
    readonly dir: string,
    private fetchBytes: (url: string) => Promise<Uint8Array>,
    private log: Logger,
  ) {}

  file(key: string): string {
    return join(this.dir, ...key.split("/"));
  }

  has(key: string): boolean {
    try {
      return Deno.statSync(this.file(key)).isFile;
    } catch {
      return false;
    }
  }

  /** Remembers an image to download; returns its key, or null when the URL is not an image we keep. */
  want(url: string | null | undefined, explicitKey?: string): string | null {
    if (!url) return null;
    const key = explicitKey ? validKey(explicitKey) : imageKey(url);
    if (!key || this.has(key) || this.failed.get(key) === url) return key;
    this.queue.set(key, url);
    return key;
  }

  private opening = new Map<string, Promise<Uint8Array>>();
  /** An image only fetched once it is looked at (1.9.2: the game's badges, there are 1,500 of them); then kept like the others. */
  open(key: string, url: string): Promise<Uint8Array> {
    const now = this.opening.get(key);
    if (now) return now;
    const job = this.fetchBytes(url).then(async (bytes) => {
      await this.keep(key, bytes);
      return bytes;
    }).finally(() => this.opening.delete(key));
    this.opening.set(key, job);
    return job;
  }
  private async keep(key: string, bytes: Uint8Array): Promise<void> {
    const file = this.file(key), tmp = `${file}.tmp`;
    await Deno.mkdir(dirname(file), { recursive: true });
    await Deno.writeFile(tmp, bytes);
    await Deno.rename(tmp, file);
  }

  async drain(concurrency = 4): Promise<{ ok: number; failed: number }> {
    const jobs = [...this.queue];
    this.queue.clear();
    let ok = 0, failed = 0;
    const worker = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [key, url] = job;
        try {
          await this.keep(key, await this.fetchBytes(url));
          this.failed.delete(key);
          ok++;
        } catch (e) {
          this.failed.set(key, url);
          failed++;
          this.log.debug(`image ${key} not downloaded`, e);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
    return { ok, failed };
  }
}

export async function fetchBytesWithUA(url: string, userAgent: string): Promise<Uint8Array> {
  const r = await fetch(url, { headers: { "user-agent": userAgent } });
  if (!r.ok) {
    await r.body?.cancel();
    throw new Error(`HTTP ${r.status}`);
  }
  return new Uint8Array(await r.arrayBuffer());
}
