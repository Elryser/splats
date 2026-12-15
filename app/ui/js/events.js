// 1.3.18: event themes. The week up to the day (the day included), for the PC's country; a Splatfest comes first,
// from its announcement (a week before at most) to its end, in its teams' colours. Our own motifs only.

const DAY = 86_400_000;
/** Lunar New Year (Chinese calendar), checked against published tables: the computation built into browsers is a day
 * off some years (2027, 2030). No theme after the table's last year until it is extended. */
const LUNAR = { 2027: "02-06", 2028: "01-26", 2029: "02-13", 2030: "02-03", 2031: "01-23", 2032: "02-11", 2033: "01-31", 2034: "02-19", 2035: "02-08", 2036: "01-28" };
const LUNAR_COUNTRIES = ["CN", "TW", "HK", "MO", "SG", "MY", "KR", "VN"];
const HALLOWEEN_COUNTRIES = ["US", "CA", "GB", "IE", "AU", "NZ", "FR", "BE", "CH", "LU", "NL", "DE", "AT", "IT", "ES", "PT", "MX", "JP"];

/** The colours of each theme (stripe, chip, decoration). */
export const EVENT_COLORS = {
  christmas: ["#E4252F", "#F4F4F6", "#3FD07A"],
  newyear: ["#F5C542", "#FFF1C2", "#F5C542"],
  lunar: ["#E4252F", "#F5C542", "#E4252F"],
  halloween: ["#FF8A1F", "#9B6BFF", "#FF8A1F"],
  valentine: ["#FF4F8B", "#FFB3CB", "#FF4F8B"],
};

/** The PC's country: the region of its first language that has one, else that of SPLATS' language ("" if none). */
export function countryOf(langs, appLang) {
  for (const l of [...(langs ?? []), appLang ?? ""]) {
    const m = /^[a-z]{2,3}[-_](?:[A-Za-z]{4}[-_])?([A-Za-z]{2})\b/i.exec(l ?? "");
    if (m) return m[1].toUpperCase();
  }
  return "";
}

const local = (y, m, d) => new Date(y, m - 1, d);

/**
 * The event theme for `now` (local time) in `country`, or null. `fest`: the Splatfest from /api/schedules.
 * @returns {{ id: string, daysLeft: number, colors: string[] } | null}
 */
export function activeEvent(now, country, fest) {
  if (fest?.start && fest?.end && fest.teams?.length) {
    const start = Date.parse(fest.start), end = Date.parse(fest.end), t = now.getTime();
    if (t < end && t >= start - 7 * DAY) {
      return { id: "fest", daysLeft: Math.max(0, Math.ceil((start - t) / DAY)), colors: fest.teams.map((x) => x.color).slice(0, 3) };
    }
  }
  const today = local(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const y = today.getFullYear();
  const days = (d) => Math.round((d.getTime() - today.getTime()) / DAY);
  const cands = [];
  const add = (id, day, after = 0) => {
    const left = days(day);
    if (left <= 7 && left >= -after) cands.push({ id, daysLeft: Math.max(0, left), colors: EVENT_COLORS[id] });
  };
  add("christmas", local(y, 12, 25));
  add("newyear", local(y + 1, 1, 1));
  add("newyear", local(y, 1, 1), country === "JP" ? 2 : 0); // Shōgatsu: the first three days
  add("valentine", local(y, 2, 14));
  if (HALLOWEEN_COUNTRIES.includes(country)) add("halloween", local(y, 10, 31));
  if (LUNAR_COUNTRIES.includes(country)) {
    for (const yy of [y, y + 1]) {
      const md = LUNAR[yy];
      if (md) add("lunar", local(yy, Number(md.slice(0, 2)), Number(md.slice(3))));
    }
  }
  cands.sort((a, b) => a.daysLeft - b.daysLeft);
  return cands[0] ?? null;
}
