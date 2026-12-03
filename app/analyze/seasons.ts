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
