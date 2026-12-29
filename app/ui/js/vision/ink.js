// The ink of a team, as the pages and the studio wear it (1.9.7).

const light = (/** @type {number[]} */ c) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
/** An ink of the game, as light as it takes to be read on a dark page. @param {number[] | null | undefined} ink @returns {number[] | null} */
export function lit(ink) {
  if (!ink) return null;
  let c = [...ink].slice(0, 3);
  while (light(c) < 0.24) c = c.map((v) => v + (255 - v) * 0.12);
  return c.map(Math.round);
}
/** The same, as a colour of the studio. @param {number[] | null | undefined} ink @returns {string | null} */
export const inkHex = (ink) => lit(ink)?.map((v) => Math.min(255, v).toString(16).padStart(2, "0")).join("").toUpperCase().replace(/^/, "#") ?? null;
