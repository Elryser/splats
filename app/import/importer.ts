// Bringing an old history home (1.9.4): the files are read, what is new is counted, the player says yes, and it can be taken back. Nobody
// plays two matches at once, so a match that starts within a few seconds of one that is here is that one, whatever its id.
import type { Archive } from "../collect/archive.ts";
import { parseBattleId } from "../collect/match_key.ts";
import { normalizeVs } from "../collect/normalize.ts";
import type { VsInfo } from "../collect/source.ts";
import { recomputeXp } from "../collect/xp.ts";
import type { Repo } from "../db/repo.ts";
import { dict } from "../i18n_server.ts";
import { type AppLang, LOCALES } from "../lang.ts";
import { extractLexicon } from "../lexicon/extract.ts";
import type { Logger } from "../log.ts";
import { isWatched } from "../studio/result.ts";
import { GAME_RULES, type NormalizedMatch } from "../types.ts";
import { type FileIn, gather } from "./gather.ts";
import { fromStatink, type Names } from "./statink.ts";

type Fresh = { m: NormalizedMatch; raw: unknown; info: VsInfo | null };
type Last = { at: string; n: number; from: string; to: string; keys: string[] };
export type Summary = {
  found: number; fresh: number; already: number; others: number; unplaced: number; unread: string[]; sources: { splatnet: number; statink: number };
  from: string | null; to: string | null; months: { m: string; n: number }[]; owners: { name: string; n: number }[];
};
export type Deps = { repo: Repo; archive: Archive; log: Logger; names: (accountId: string) => Promise<Names>; done: (accountId: string) => void };

const SAME_MS = 20_000;
const lastKey = (acc: string) => `lastImport:${acc}`;

/** The language a match was read in, by the name it gives its rule. */
function langOf(info: VsInfo): AppLang {
  const id = GAME_RULES[info.detail.vsRule?.rule as string], name = info.detail.vsRule?.name;
  return LOCALES.find((l) => id && (dict(l).rules as Record<string, string>)[id] === name) ?? "en-US";
}

export class Importer {
  private pending: { acc: string; fresh: Fresh[]; sum: Summary } | null = null;
  private keeping: { done: number; total: number } | null = null;
  constructor(private d: Deps) {}

  state(acc: string) {
    const l = this.last(acc);
    return { pending: this.pending?.acc === acc ? this.pending.sum : null, keeping: this.keeping, last: l ? { at: l.at, n: l.n, from: l.from, to: l.to } : null };
  }

  private last(acc: string): Last | null {
    try {
      const l = JSON.parse(this.d.repo.getMeta(lastKey(acc)) ?? "null");
      return Array.isArray(l?.keys) && l.keys.length ? l : null;
    } catch {
      return null;
    }
  }

  clear() {
    this.pending = null;
  }

  /** One more file, on top of those already read. */
  async add(acc: string, file: FileIn): Promise<Summary> {
    const { repo } = this.d, g = await gather([file]), prev = this.pending?.acc === acc ? this.pending : null, fresh = [...prev?.fresh ?? []];
    const s: Summary = prev ? { ...prev.sum, sources: { ...prev.sum.sources }, unread: [...prev.sum.unread], owners: [...prev.sum.owners] } : { found: 0, fresh: 0, already: 0, others: 0, unplaced: 0, unread: [], sources: { splatnet: 0, statink: 0 }, from: null, to: null, months: [], owners: [] };
    const me = repo.selfUid(acc), times = [...repo.startTimes(acc), ...fresh.map((f) => Date.parse(f.m.playedAt))].sort((a, b) => a - b), here = (t: number) => {
      let lo = 0, hi = times.length;
      while (lo < hi) times[(lo + hi) >> 1] < t - SAME_MS ? lo = ((lo + hi) >> 1) + 1 : hi = (lo + hi) >> 1;
      return times[lo] <= t + SAME_MS ? -1 : lo;
    };
    const take = (f: Fresh) => {
      const t = Date.parse(f.m.playedAt), i = here(t);
      if (i < 0) return void s.already++;
      times.splice(i, 0, t);
      fresh.push(f);
    };
    s.found += g.splatnet.length + g.statink.length;
    s.sources.splatnet += g.splatnet.length;
    s.sources.statink += g.statink.length;
    s.unread.push(...g.unread);
    // SplatNet's own matches first: they say more than stat.ink's.
    for (const info of g.splatnet) {
      try {
        if (me && !parseBattleId(info.detail.id).uid.endsWith(me)) s.others++;
        else if (isWatched(info)) s.unplaced++;
        else take({ m: normalizeVs(info, acc, undefined, langOf(info)), raw: info, info });
      } catch {
        s.unplaced++;
      }
    }
    const names = g.statink.length ? await this.d.names(acc) : null, owners = new Map(s.owners.map((o) => [o.name, o.n]));
    for (const b of g.statink) {
      const m = fromStatink(b, acc, names!);
      if (!m) {
        s.unplaced++;
        continue;
      }
      const who = m.self.name ? `${m.self.name}${m.self.nameId ? `#${m.self.nameId}` : ""}` : null;
      if (who) owners.set(who, (owners.get(who) ?? 0) + 1);
      take({ m, raw: { type: "statink", battle: b, match: m }, info: null });
    }
    s.owners = [...owners].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 3);
    fresh.sort((a, b) => a.m.playedAt.localeCompare(b.m.playedAt));
    const months = new Map<string, number>();
    for (const f of fresh) months.set(f.m.playedAt.slice(0, 7), (months.get(f.m.playedAt.slice(0, 7)) ?? 0) + 1);
    Object.assign(s, { fresh: fresh.length, from: fresh[0]?.m.playedAt ?? null, to: fresh.at(-1)?.m.playedAt ?? null, months: [...months].map(([m, n]) => ({ m, n })) });
    this.pending = { acc, fresh, sum: s };
    return s;
  }

  async keep(acc: string): Promise<{ kept: number }> {
    const p = this.pending, { repo, archive, log } = this.d;
    if (!p || p.acc !== acc || this.keeping) return { kept: 0 };
    this.keeping = { done: 0, total: p.fresh.length };
    const keys: string[] = [];
    try {
      for (const f of p.fresh) {
        await archive.write(acc, f.m.key, f.raw);
        if (repo.insertMatch(f.m)) keys.push(f.m.key);
        // Its names only: its pictures' addresses are long gone.
        if (f.info) repo.insertMissingNames(f.m.lang as AppLang, extractLexicon(f.info).names);
        this.keeping.done++;
      }
      if (keys.length) await recomputeXp(repo, archive, acc);
    } finally {
      // Even cut short, what came in can be taken back.
      if (keys.length) repo.setMeta(lastKey(acc), JSON.stringify({ at: new Date().toISOString(), n: keys.length, from: p.fresh[0].m.playedAt, to: p.fresh.at(-1)!.m.playedAt, keys } satisfies Last));
      this.pending = this.keeping = null;
    }
    log.info(`import: ${keys.length} matches kept`);
    this.d.done(acc);
    return { kept: keys.length };
  }

  async undo(acc: string): Promise<{ removed: number }> {
    const l = this.last(acc), { repo, archive, log } = this.d;
    if (!l) return { removed: 0 };
    const removed = repo.deleteMatches(acc, l.keys);
    for (const k of l.keys) await archive.remove(acc, k);
    repo.setMeta(lastKey(acc), "");
    await recomputeXp(repo, archive, acc);
    log.info(`import undone: ${removed} matches removed`);
    this.d.done(acc);
    return { removed };
  }
}
