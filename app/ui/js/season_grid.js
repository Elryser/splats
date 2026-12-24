// The season's calendar (1.4): one square per day, Monday on top and one column per week; its size is how much you
// played, its colour the level of its win % (1.9.3). Pure, so it is tested (tests/ui_season_grid_test.ts).
import { cutOf, level, REL_MIN, relVerdict, SURE_MIN, sumWr } from "./reliability.js";

const noon = (date) => new Date(`${date}T12:00:00`);

/** @param {string} today "YYYY-MM-DD": the days after it are drawn as still to come */
export function seasonGrid(days, avg, today) {
  const lead = (noon(days[0].date).getDay() + 6) % 7;
  const max = Math.max(1, ...days.map((d) => d.n));
  const months = [];
  const cells = days.map((d, i) => {
    const wr = sumWr([d]), col = Math.floor((lead + i) / 7);
    // The game ends its season at midnight UTC: the few hours of the next month it may hold get no name.
    if (!i || (d.date.endsWith("-01") && days.length - i > 3)) months.push({ col, date: d.date });
    return {
      ...d, wr, row: (lead + i) % 7, col, future: d.date > today,
      /** The classes of its colour: grey under REL_MIN matches, pale under SURE_MIN. */
      tone: !d.n ? ["none"] : !(wr.n >= REL_MIN) ? ["few"] : [level(wr.rate), ...(wr.n >= SURE_MIN ? ["solid"] : [])],
      // The area follows the matches, and a single match still shows.
      size: d.n ? Math.round(Math.max(0.42, Math.sqrt(d.n / max)) * 100) / 100 : 0,
    };
  });
  return { cells, months, weeks: Math.ceil((lead + days.length) / 7) };
}

/** The day to open first: the best sure one (the most matches), else the one with the most wins over its losses. */
export function bestDay(days, avg) {
  const played = days.filter((d) => d.wins + d.losses > 0);
  const cut = cutOf(played.map((d) => sumWr([d])), avg);
  const sure = played.filter((d) => relVerdict(sumWr([d]), avg, cut) === "better").sort((a, b) => b.n - a.n)[0];
  return sure ?? [...played].sort((a, b) => (b.wins - b.losses) - (a.wins - a.losses) || b.n - a.n)[0] ?? null;
}
