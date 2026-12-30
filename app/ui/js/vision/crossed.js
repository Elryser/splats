// Who is down while the map is open (1.9.8): it hides the strip, and its cards say the same, each one crossed out from corner to corner as long as its player waits. Without them a fall that begins and
// ends behind the map was never seen (somebody who falls off the stage sees it at once), and one that began there was late.
import { barred, cardsIn, CARDS, crossedCard, openKind, sidesOf } from "./names.js";

/** The two bars that cross out a row of the table of the opponents, one row under the other. */
const ROWS = { x: 1060, y: 38, w: 136, h: 33, step: 44 };
/**
 * Which cards of the opened map are crossed out. @param {ArrayLike<number>} px the whole picture, 1280 x 720 @param {([number, number, number] | null)[] | null} [inks] of the two sides
 * @returns {{ own: boolean[], them: boolean[], cast: boolean } | null} `own`: of a player's own map the cards left, above, right, then theirs; `cast`: both are in the order of the places
 */
export function crossedOn(px, inks = null) {
  const c = cardsIn(px), kind = c?.kind ?? openKind(px);
  // A cast's with too few cards to know which side is where says nothing.
  if (!kind || (!c && kind === "cast")) return null;
  const cards = CARDS[kind].map((at) => crossedCard(px, at));
  if (kind === "own") return { own: cards, them: [0, 1, 2, 3].map((i) => barred(px, ROWS.x, ROWS.y + i * ROWS.step, ROWS.w, ROWS.h)), cast: false };
  const sides = [cards.slice(0, 4), cards.slice(4)], turned = !!c && sidesOf(c, inks);
  return { own: sides[turned ? 1 : 0], them: sides[turned ? 0 : 1], cast: true };
}

/** A look at the opened map: when, and what was crossed out. @typedef {{ t: number, own: boolean[], them: boolean[], cast: boolean }} Look */
/** The strip and the map show the same falls when one follows the other this closely. */
const NEXT = 1.3, SURE = 2;
/** The three others, then the player, by place. @param {number} me */
const seats = (me) => [...[0, 1, 2, 3].filter((k) => k !== me), me];
/** Whose map it is, by place: the one whose cards say the same as the strip just before and just after. @param {{ t: number, dead: number[] }[]} rows @param {Look[]} looks @returns {number | null} */
export function whoseMap(rows, looks) {
  const own = looks.filter((l) => !l.cast), score = [0, 0, 0, 0];
  own.forEach((l, i) => {
    const first = !i || l.t - own[i - 1].t > NEXT, last = i === own.length - 1 || own[i + 1].t - l.t > NEXT;
    if (!first && !last) return;
    for (const r of [first ? rows.findLast((x) => x.t < l.t) : null, last ? rows.find((x) => x.t > l.t) : null]) {
      if (!r || Math.abs(r.t - l.t) > NEXT) continue;
      for (let me = 0; me < 4; me++) seats(me).forEach((k, j) => (score[me] += (r.dead[k] > 0.45) === l.own[j] ? 0.5 : -0.5));
    }
  });
  const best = [0, 1, 2, 3].sort((a, b) => score[b] - score[a]);
  return score[best[0]] - score[best[1]] >= SURE ? best[0] : null;
}
/** One look, place by place: 1 for whoever is down, 0 for the others, null where nobody knows whose card it is. @param {Look} l @param {number | null} me whose map it is @returns {(number | null)[]} */
export const deadOf = (l, me) => [...(l.cast ? l.own.map(Number) : [0, 1, 2, 3].map((k) => (me === null ? null : Number(l.own[seats(me).indexOf(k)])))), ...l.them.map(Number)];
/** What the strip showed and what the map showed meanwhile, as one: `dead` of each place, null where nobody knows. @param {{ t: number, dead: number[] }[]} rows @param {Look[] | undefined} looks @returns {{ t: number, dead: (number | null)[] }[]} */
export function woven(rows, looks) {
  // Nothing before the match nor behind its end: other pages have cards as well.
  const within = (looks ?? []).filter((l) => l.t > rows[0].t && l.t < rows[rows.length - 1].t);
  if (!within.length) return rows;
  const me = whoseMap(rows, within);
  return [...rows.map(({ t, dead }) => ({ t, dead })), ...within.map((l) => ({ t: l.t, dead: deadOf(l, me) }))].sort((a, b) => a.t - b.t);
}
