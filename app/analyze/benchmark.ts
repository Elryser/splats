// You against the other players of your lobbies who play the same weapon (idea 1, 1.2): per-minute stats from
// the 8 players of every match SPLATS kept, so the comparison is with players of your level, not the top.
import { MIN_DURATION_SEC, type TeamRow } from "./performance.ts";
import { weaponClass } from "./weapon_class.ts";

/** Fewer other players than this with the weapon: compared to its weapon class instead. */
export const BENCH_MIN_OTHERS = 15;

export type BenchSide = { n: number; ka: number | null; deaths: number | null; specials: number | null; paint: number | null };
export type Benchmark = { basis: "weapon" | "class"; me: BenchSide; others: BenchSide };

const turfLike = (r: TeamRow) => r.mode === "turf" || r.mode === "fest";

function side(rows: TeamRow[]): BenchSide {
  const ok = rows.filter((r) => r.durationSec >= MIN_DURATION_SEC && r.kills != null && r.deaths != null);
  const min = ok.reduce((a, r) => a + r.durationSec / 60, 0);
  const per = (f: (r: TeamRow) => number) => (min ? ok.reduce((a, r) => a + f(r), 0) / min : null);
  return {
    n: ok.length,
    ka: per((r) => (r.kills ?? 0) + (r.assists ?? 0)),
    deaths: per((r) => r.deaths ?? 0),
    specials: per((r) => r.specials ?? 0),
    paint: per((r) => r.paint),
  };
}

/**
 * Your matches with the weapon against the other players who used it in your matches (teammates and opponents),
 * outside Turf War and Splatfests (their stats are another game); null when you never played it there.
 */
export function sameWeaponBenchmark(rows: TeamRow[], weaponId: string): Benchmark | null {
  const ranked = rows.filter((r) => !turfLike(r));
  const me = ranked.filter((r) => r.isSelf && r.weaponId === weaponId);
  if (!me.length) return null;
  const others = ranked.filter((r) => !r.isSelf && r.weaponId === weaponId);
  if (side(others).n >= BENCH_MIN_OTHERS) return { basis: "weapon", me: side(me), others: side(others) };
  const cls = weaponClass(weaponId);
  const sameClass = ranked.filter((r) => !r.isSelf && weaponClass(r.weaponId) === cls);
  return { basis: "class", me: side(me), others: side(sameClass) };
}
