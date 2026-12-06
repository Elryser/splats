// Top 500 of the X Ranking: the power to beat (the 500th player), day by day through the season, and the weapons
// played there (the meta), compared with an older count (a week before, or the previous season).

export type Snapshot = { date: string; power: number };

export function power500(entries: { rank: number; power: number | null }[]): number | null {
  const ok = entries.filter((e) => e.rank <= 500 && e.power != null).sort((a, b) => b.rank - a.rank);
  return ok[0]?.power ?? null;
}

/** One value per day (yyyy-mm-dd), oldest first; a new value for the same day replaces it. */
export function addSnapshot(list: Snapshot[], date: string, power: number, max = 120): Snapshot[] {
  const out = list.filter((s) => s.date !== date).concat({ date, power }).sort((a, b) => a.date.localeCompare(b.date));
  return out.slice(-max);
}

type Entry = { weaponId: string | null; weaponName: string | null; weaponImg: string | null };
export type WeaponShare = { weaponId: string; weaponName: string; weaponImg: string | null; n: number; share: number; prevShare: number | null };

export function weaponShares(entries: Entry[], previous: { total: number; weapons: { weaponId: string; n: number }[] } | null): WeaponShare[] {
  const m = new Map<string, WeaponShare>();
  const listed = entries.filter((e) => e.weaponId);
  for (const e of listed) {
    const w = m.get(e.weaponId!) ?? { weaponId: e.weaponId!, weaponName: e.weaponName ?? "?", weaponImg: e.weaponImg, n: 0, share: 0, prevShare: null };
    w.n++;
    m.set(e.weaponId!, w);
  }
  const prevN = new Map(previous?.weapons.map((w) => [w.weaponId, w.n]) ?? []);
  return [...m.values()].map((w) => ({
    ...w,
    share: Math.round((w.n / listed.length) * 1000) / 1000,
    prevShare: previous && previous.total ? Math.round(((prevN.get(w.weaponId) ?? 0) / previous.total) * 1000) / 1000 : null,
  })).sort((a, b) => b.n - a.n);
}

export type MetaCount = { at: string; seasonId: string; seasonName: string; total: number; weapons: { weaponId: string; weaponName: string; n: number }[] };
/** current: the newest count; reference: the count to compare against once it is a week old; previous: that week-old one. */
export type MetaState = { current: MetaCount; reference: MetaCount; previous: MetaCount | null };

const WEEK = 7 * 86_400_000;

export function rollMeta(state: MetaState | null, next: MetaCount): MetaState {
  if (!state) return { current: next, reference: next, previous: null };
  if (state.current.seasonId !== next.seasonId) return { current: next, reference: next, previous: state.current };
  const refAge = Date.parse(next.at) - Date.parse(state.reference.at);
  if (refAge >= WEEK) return { current: next, reference: next, previous: state.reference };
  return { current: next, reference: state.reference, previous: state.previous };
}

/** Shares from stored counts (the meta is kept as counts, not as the 500 entries). */
export function sharesFromCounts(cur: MetaCount, prev: MetaCount | null): Omit<WeaponShare, "weaponImg">[] {
  const prevN = new Map(prev?.weapons.map((w) => [w.weaponId, w.n]) ?? []);
  return cur.weapons.map((w) => ({
    weaponId: w.weaponId,
    weaponName: w.weaponName,
    n: w.n,
    share: cur.total ? Math.round((w.n / cur.total) * 1000) / 1000 : 0,
    prevShare: prev && prev.total ? Math.round(((prevN.get(w.weaponId) ?? 0) / prev.total) * 1000) / 1000 : null,
  })).sort((a, b) => b.n - a.n);
}
