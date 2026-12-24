// SplatNet's web app, as Nintendo serves it today (1.9.3). The ids of the queries that list and read the matches come with
// SPLATS (vendor/s3si), like the version of the web app to announce. When Nintendo updates SplatNet both may be refused:
// SPLATS then reads the new ones in the web app itself, tries again, and keeps what worked until its own next version.
// What it cannot repair is a change in the answers themselves.
import { join } from "node:path";
import { readWebApp } from "./query_hash.ts";

/** The web app is not read again sooner after a failure: a refusal may have nothing to do with it. */
const REREAD_MS = 3600_000;

type Pair = { id: string; version: string | null };
type Kept = { builtIn: string; version: string | null; pairs: Record<string, Pair> };

/** The kind of refusal a new web app causes: an unknown id (HTTP 400, 404), or a version too old. */
export function outdated(e: unknown): boolean {
  const status = (e as { response?: { status?: unknown } } | null)?.response?.status;
  return status === 400 || status === 404 || (status === 403 && /OBSOLETE/.test(e instanceof Error ? e.message : ""));
}

export class WebApp {
  /** The version to announce instead of the built-in one, once that one was refused. */
  version: string | null = null;
  private pairs: Record<string, Pair> = {};
  private names: Map<string, string>;
  private lastRead = -Infinity;
  private reading: Promise<boolean> | null = null;
  /** Queries that nothing in the web app last read repaired: not tried again before the next reading. */
  private hopeless = new Map<string, number>();
  private today: { hashes: Record<string, string>; version: string | null } = { hashes: {}, version: null };
  private file: string;
  private ready: Promise<void>;

  constructor(private o: {
    cacheDir: string;
    /** The web app version that comes with SPLATS: what was learnt under another one is out of date. */
    builtIn: string;
    /** Query name → the id that comes with SPLATS. */
    names: Record<string, string>;
    fetchText: (url: string) => Promise<string>;
    log: { info(m: string): void; warn(m: string, e?: unknown): void };
    now?: () => number;
  }) {
    this.names = new Map(Object.entries(o.names).map(([name, id]) => [id, name]));
    this.file = join(o.cacheDir, "splatnet-learnt.json");
    this.ready = Deno.readTextFile(this.file).then((t) => {
      const x = JSON.parse(t) as Kept;
      if (x.builtIn !== o.builtIn) return;
      this.version = x.version;
      this.pairs = x.pairs ?? {};
    }).catch(() => {}); // nothing learnt yet
  }

  private due = () => (this.o.now ?? Date.now)() - this.lastRead >= REREAD_MS;

  /** Reads the web app again, once an hour at most. False when it was not read. */
  reread(): Promise<boolean> {
    const now = (this.o.now ?? Date.now)();
    if (this.reading) return this.reading;
    if (!this.due()) return Promise.resolve(Object.keys(this.today.hashes).length > 0);
    this.lastRead = now;
    return this.reading = readWebApp(this.o.fetchText, this.o.cacheDir, now).then((r) => {
      if (r) this.today = { hashes: r.hashes, version: r.webViewVersion };
      return !!r;
    }).catch((e) => {
      this.o.log.warn("SplatNet's web app could not be read", e);
      return false;
    }).finally(() => this.reading = null);
  }

  /** The version of the web app as last read; for the sign-in, which only needs that. */
  async newVersion(): Promise<string | null> {
    await this.ready;
    const refused = this.version ?? this.o.builtIn;
    if (!(await this.reread()) || !this.today.version || this.today.version === refused) return null;
    this.version = this.today.version;
    this.o.log.info(`SplatNet changed: web app ${this.version}`);
    await this.keep();
    return this.version;
  }

  /** Sends a query known by its built-in id, with whatever id and version SplatNet wants today. */
  async ask<T>(query: string, send: (id: string, version: string | null) => Promise<T>): Promise<T> {
    await this.ready;
    const used = this.pairs[query] ?? { id: query, version: this.version };
    try {
      return await send(used.id, used.version);
    } catch (e) {
      const name = this.names.get(query);
      if (!name || !outdated(e) || this.hopeless.get(query) === this.lastRead && !this.due() || !(await this.reread())) throw e;
      const id = this.today.hashes[name], version = this.today.version;
      if (!id) this.o.log.warn(`SplatNet refused ${name}, and its web app does not name it`);
      const tries: Pair[] = [{ id: id ?? used.id, version }, { id: id ?? used.id, version: null }, { id: query, version }, { id: query, version: null }];
      const seen = new Set([`${used.id} ${used.version}`]);
      for (const t of tries) {
        const key = `${t.id} ${t.version}`;
        if (seen.has(key)) continue;
        seen.add(key);
        try {
          const out = await send(t.id, t.version);
          this.pairs[query] = t;
          if (t.version) this.version = t.version;
          this.o.log.info(`SplatNet changed: ${name} now works with ${t.id.slice(0, 8)}, web app ${t.version ?? this.o.builtIn}`);
          await this.keep();
          return out;
        } catch (x) {
          if (!outdated(x)) throw x;
        }
      }
      this.hopeless.set(query, this.lastRead);
      throw e;
    }
  }

  private async keep(): Promise<void> {
    const x: Kept = { builtIn: this.o.builtIn, version: this.version, pairs: this.pairs };
    await Deno.mkdir(this.o.cacheDir, { recursive: true }).catch(() => {});
    await Deno.writeTextFile(this.file, JSON.stringify(x)).catch((e) => this.o.log.warn("what SplatNet wants was not kept", e));
  }
}
