// SPLATS reads its own pages (1.9.2). A worker builds them without a window (pages/worker.js); here is what the engine asks
// it, the list of everything the pages have to say (the atlas), and which of it a question is about.
import type { Logger } from "splats/log.ts";
import type { AppLang } from "splats/lang.ts";

/** A title and, under it, its lines: "Zones", "52 %". */
export type Block = { title: string; lines: string[][] };
export type Seen = { page: string; tab: string | null; blocks: Block[]; buttons: string[] };
/** The filters of a page, as its bar has them. */
export type PageFilter = { group?: string; sub?: string; rule?: string; weaponId?: string; season?: string };
/** The worker costs some memory: it goes when nothing is asked for a while. */
const IDLE_MS = 3 * 60_000, LIMIT_MS = 20_000;

export class Pages {
  private worker: Worker | null = null;
  private n = 0;
  private waiting = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>();
  private rest: ReturnType<typeof setTimeout> | null = null;
  private before: Promise<unknown> = Promise.resolve();
  private speaks: AppLang | null = null;
  constructor(private o: { base: () => string | null; lang: () => AppLang; log: Logger }) {}

  read = (page: string, tab: string | null, filter: PageFilter = {}) => this.ask<{ blocks: Block[]; scope: string | null }>({ do: "read", page, tab, filter });
  tour = (page: string) => this.ask<Seen[]>({ do: "tour", page });

  /** One at a time: the pages keep their filters in the worker. */
  private ask<T>(what: Record<string, unknown>): Promise<T> {
    const mine = this.before.then(() => this.send<T>(what));
    this.before = mine.catch(() => {});
    return mine;
  }
  private send<T>(what: Record<string, unknown>): Promise<T> {
    const base = this.o.base();
    if (!base) return Promise.reject(new Error("the engine has no address yet"));
    if (this.rest !== null) clearTimeout(this.rest);
    // The worker keeps the language it was opened with.
    const lang = this.o.lang();
    if (this.speaks !== lang) this.stop();
    this.speaks = lang;
    this.worker ??= this.start();
    const n = ++this.n, open = { base, uiUrl: import.meta.resolve("splats/ui/js/"), lang };
    return new Promise<T>((ok, no) => {
      const late = setTimeout(() => {
        this.stop();
        no(new Error(`no answer for ${JSON.stringify(what)}`));
      }, LIMIT_MS);
      const end = <V>(f: (v: V) => void) => (v: V) => {
        clearTimeout(late);
        this.waiting.delete(n);
        if (!this.waiting.size && this.worker) Deno.unrefTimer(this.rest = setTimeout(() => this.stop(), IDLE_MS));
        f(v);
      };
      this.waiting.set(n, { ok: end(ok as (v: unknown) => void), no: end(no) });
      this.worker!.postMessage({ n, open, ...what });
    });
  }
  private start(): Worker {
    const w = new Worker(new URL("./pages/worker.js", import.meta.url), { type: "module" });
    w.onmessage = ({ data }) => (data.error ? this.waiting.get(data.n)?.no(new Error(data.error)) : this.waiting.get(data.n)?.ok(data.ok));
    w.onerror = (e) => {
      e.preventDefault();
      this.o.log.warn("micro: the pages could not be read", e.message);
      this.stop();
    };
    return w;
  }
  private stop(): void {
    if (this.rest !== null) clearTimeout(this.rest);
    this.rest = null;
    this.worker?.terminate();
    this.worker = null;
    for (const w of [...this.waiting.values()]) w.no(new Error("stopped"));
  }
  close = () => this.stop();
}

/** The pages the atlas is made of; the last match and the last session stand for all of them. */
export const TOUR = (match: string | null, session: string | null) => [
  "home", "rotations", "sessions", ...(session ? [`session/${session}`] : []), "xp", "maps", "analysis", "week/week-0", "week/month-0", "week/season-0", "team", "history", ...(match ? [`match/${match}`] : []),
  "profile", "achievements", "series", "prep", "settings/general", "settings/sessions", "settings/voice", "settings/rotations", "settings/backup", "settings/phone", "settings/share", "settings/patches", "settings/updates", "studio",
];

/** Something a page has to say: a title, or one of its lines by its name ("Niveau", "Rang max"). */
export type Entry = { page: string; tab: string | null; title: string; label: string | null; ways: string[] };
/** The same names again and again (maps, weapons, days): they are filters or rows, not things to ask for. */
export function entriesOf(seen: Seen[], known: (name: string) => boolean, more: Record<string, string[]>): Entry[] {
  const out: Entry[] = [], have = new Set<string>(), named = new Set<string>();
  // "Les autres {weapon} de tes lobbys": a title with a name in it.
  const forms = Object.keys(more).filter((k) => k.includes("{")).map((k): [RegExp, string] => [new RegExp(`^${k.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\w+\}/g, ".+")}$`, "u"), k]);
  const add = (page: string, tab: string | null, title: string, label: string | null) => {
    const name = label ?? title, key = `${page.split("/")[0]}|${tab}|${title}|${label}`;
    if (have.has(key) || !/\p{L}{2}/u.test(name) || name.split(" ").length > 9) return;
    have.add(key);
    const own = more[name] ? name : forms.find(([re]) => re.test(name))?.[1];
    if (own) named.add(own);
    out.push({ page, tab, title, label, ways: [name, ...(own ? more[own] : [])] });
  };
  for (const s of seen) {
    for (const b of s.blocks) {
      if (!known(b.title)) add(s.page, s.tab, b.title, null);
      for (const l of b.lines) {
        const [name, value] = l;
        if (l.length < 2 || l.length > 4 || !/\d/.test(value) || /\d/.test(name) || name.length > 48 || known(name)) continue;
        add(s.page, s.tab, b.title, name);
      }
    }
  }
  // What the pages would show with more matches: known, and nothing to say about it yet.
  for (const [title, l] of Object.entries(more)) if (!named.has(title)) out.push({ page: "", tab: null, title, label: null, ways: [title.replace(/\{\w+\}/g, ""), ...l] });
  return out;
}

/** `by`: one of the ways the language gives, the title as it is written, or the name of a line. */
export type Found = { entry: Entry; score: number; by: "topic" | "title" | "label" };
const RANK = { topic: 2, title: 1, label: 0 }, SMALL = 0.3;
export class Atlas {
  private weights = new Map<string, number>();
  private list: { entry: Entry; ways: { words: string[]; own: boolean }[]; around: Set<string> }[];
  /** `cut`: the words of a text as they are compared; `small`: those that say little. */
  constructor(readonly entries: Entry[], private cut: (s: string) => string[], private small: (w: string) => boolean) {
    const n = new Map<string, number>();
    this.list = entries.map((entry) => {
      const ways = entry.ways.map((w, i) => ({ words: [...new Set(cut(w))], own: i > 0 })).filter((w) => w.words.some((x) => !small(x)));
      for (const w of new Set(ways.flatMap((x) => x.words))) n.set(w, (n.get(w) ?? 0) + 1);
      return { entry, ways, around: new Set(cut(`${entry.title} ${entry.tab ?? ""} ${entry.page.split("/")[0]}`)) };
    });
    for (const [w, k] of n) this.weights.set(w, Math.log(2 + entries.length / k));
  }
  /** A rare word says more; a small one says little, but "all my wins" is not "my wins". */
  private weigh = (w: string) => (this.small(w) ? SMALL * 4 : this.weights.get(w) ?? Math.log(2 + this.entries.length));
  /** What the question is about, and how close (0 to 1). `bare`: the question, with or without its filters. */
  find(bare: string[]): Found | null {
    const all = [...new Set(bare)], q = all.filter((w) => !this.small(w)), sum = (l: Iterable<string>) => [...l].reduce((a, w) => a + this.weigh(w), 0);
    if (!q.length) return null;
    const content = sum(q), whole = sum(all);
    let best: Found | null = null;
    for (const { entry, ways, around } of this.list) {
      for (const { words, own } of ways) {
        const mine = new Set(words);
        if (!q.some((w) => mine.has(w))) continue;
        // One of the language's own ways is a whole sentence; a title says it in its own words, whatever is around it.
        const same = sum(all.filter((w) => mine.has(w))), asked = own ? whole : content + sum(all.filter((w) => mine.has(w) && this.small(w)));
        // The page, the tab or the title said with a line's name helps to tell which one it is.
        const near = entry.label ? sum(q.filter((w) => !mine.has(w) && around.has(w))) : 0;
        // "Mes stats en général" is not about the settings called "Général": one word in common is not enough when others say something.
        const lone = !own && !near && q.length > 1 && q.filter((w) => mine.has(w)).length === 1 && words.filter((w) => !this.small(w)).length === 1;
        // "Jour" alone is not "Mises à jour": most of a title is said, small words too.
        const thin = !own && !near && words.filter((w) => all.includes(w)).length * 2 < words.length;
        const score = 2 * (same + near) / (asked + near + sum(mine)) * (lone || thin ? 0.6 : 1), by = own ? "topic" : entry.label ? "label" : "title";
        if (!best || score > best.score + 1e-9 || (score > best.score - 1e-9 && RANK[by] > RANK[best.by])) best = { entry, score, by };
      }
    }
    return best;
  }
}
