export type SeasonName = "Chill" | "Fresh" | "Sizzle" | "Drizzle";
export type Season = { id: string; name: SeasonName; year: number; start: Date; end: Date };

/** Splatoon 3 seasons are three calendar months, UTC: Chill Dec–Feb (named after its December), Fresh Mar–May, Sizzle Jun–Aug, Drizzle Sep–Nov. */
export function seasonOf(d: Date): Season {
  const y = d.getUTCFullYear(), m = d.getUTCMonth(); // 0 = January
  let name: SeasonName, year: number, startMonth: number, startYear: number;
  if (m === 11 || m <= 1) {
    name = "Chill";
    year = m === 11 ? y : y - 1;
    startYear = year;
    startMonth = 11;
  } else if (m <= 4) {
    name = "Fresh";
    year = startYear = y;
    startMonth = 2;
  } else if (m <= 7) {
    name = "Sizzle";
    year = startYear = y;
    startMonth = 5;
  } else {
    name = "Drizzle";
    year = startYear = y;
    startMonth = 8;
  }
  const start = new Date(Date.UTC(startYear, startMonth, 1));
  const end = new Date(Date.UTC(startYear, startMonth + 3, 1));
  return { id: `${year}-${name.toLowerCase()}`, name, year, start, end };
}

const NAMES: Record<string, SeasonName> = { chill: "Chill", fresh: "Fresh", sizzle: "Sizzle", drizzle: "Drizzle" };
const START_MONTH: Record<SeasonName, number> = { Chill: 11, Fresh: 2, Sizzle: 5, Drizzle: 8 };

/** "2026-chill" → the season, or null. */
export function seasonById(id: string): Season | null {
  const m = /^(\d{4})-(chill|fresh|sizzle|drizzle)$/.exec(id);
  if (!m) return null;
  const name = NAMES[m[2]];
  return seasonOf(new Date(Date.UTC(Number(m[1]), START_MONTH[name], 15)));
}

/** Seasons with matches, newest first, always starting with the current one. */
export function listSeasons(
  repo: { allMatches(f: { accountId: string }): { playedAt: string }[] },
  accountId: string,
  now = new Date(),
): { id: string; name: SeasonName; year: number; current: boolean; matches: number }[] {
  const counts = new Map<string, number>();
  for (const m of repo.allMatches({ accountId })) {
    const id = seasonOf(new Date(m.playedAt)).id;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const cur = seasonOf(now);
  const ids = [...new Set([cur.id, ...counts.keys()])].sort((a, b) =>
    seasonById(b)!.start.getTime() - seasonById(a)!.start.getTime()
  );
  return ids.map((id) => {
    const s = seasonById(id)!;
    return { id, name: s.name, year: s.year, current: id === cur.id, matches: counts.get(id) ?? 0 };
  });
}
