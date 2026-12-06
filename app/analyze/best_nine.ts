// Best Nine (SplatNet since 10.0): your nine weapons with the highest Series Weapon Power and their total, the
// weapon next in line, and a daily history of the total (it starts over each season, as the power does).
export type NineWeapon = { id: string; name: string; power: number };
export type BestNine = { total: number | null; nine: NineWeapon[]; next: NineWeapon | null; gap: number | null };

/** `power`: the weapon's Series Weapon Power to rank by (the season's best, as the game records it). */
export function bestNine(records: { id: string; name: string; power: number | null }[]): BestNine {
  const ranked = records.filter((r) => r.power != null && r.power > 0)
    .map((r) => ({ id: r.id, name: r.name, power: r.power! }))
    .sort((a, b) => b.power - a.power);
  const nine = ranked.slice(0, 9);
  const next = ranked[9] ?? null;
  return {
    total: nine.length ? Math.round(nine.reduce((a, w) => a + w.power, 0) * 10) / 10 : null,
    nine,
    next,
    gap: next && nine.length === 9 ? Math.round((nine[8].power - next.power) * 10) / 10 : null,
  };
}

export type NineSnapshot = { date: string; total: number };

/** One total per day (the last of the day wins), 120 days kept. */
export function addNineSnapshot(history: NineSnapshot[], date: string, total: number): NineSnapshot[] {
  return [...history.filter((h) => h.date !== date), { date, total }].sort((a, b) => a.date.localeCompare(b.date)).slice(-120);
}
