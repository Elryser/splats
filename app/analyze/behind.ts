// "Where does this number come from" (1.9.4): the matches a win % counts, and between what and what the real figure is.
import type { Repo } from "../db/repo.ts";
import type { Filters } from "../types.ts";
import { winRate } from "./stats.ts";

export function behind(repo: Repo, f: Filters, shown = 60) {
  const rows = repo.results(f), wr = winRate(rows);
  return {
    wins: wr.wins, losses: wr.losses, n: wr.n, rate: wr.rate, lo: wr.ci.lo, hi: wr.ci.hi,
    /** Exempted defeats and draws: shown, never counted. */
    excluded: rows.length - wr.n,
    from: rows[0]?.playedAt ?? null, to: rows.at(-1)?.playedAt ?? null,
    results: rows.slice(-shown),
  };
}
