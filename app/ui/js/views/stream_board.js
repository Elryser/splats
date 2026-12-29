// The two teams of the match read on a stream (1.9.5): the page shows them, and the small window above the others.
import { lit } from "../vision/ink.js";
import { PLAIN } from "../vision/situations.js";

/** What there is to show: the match, or why there is none. While the player is playing nothing of it is said: it could be theirs. @param {any} s the session (stream_session.js) @returns {"off" | "quiet" | "read" | "still" | "search" | "wait"} */
export const modeOf = (s) => (!s.reader ? "off" : s.quiet && s.reader.state === "read" ? "quiet" : s.cur ? "read" : s.reader.stopped ? "still" : s.reader.state === "search" ? "search" : "wait");

/** What happens in the match, the latest first, with the team it is about: the set's first one is 0. @param {any} c the film so far @param {boolean} all the small things too @param {number} most @returns {{ y: any, side: 0 | 1 | null }[]} */
export const sayings = (c, all, most) => c.list.filter((y) => all || y.weight >= PLAIN).sort((p, q) => q.known - p.known || q.weight - p.weight).slice(0, most).map((y) => ({ y, side: y.side === null ? null : c.flip ? 1 - y.side : y.side }));

/** @param {number[] | null | undefined} ink @param {string} other */
export function onDark(ink, other) {
  const c = lit(ink);
  return c ? `rgb(${c.join(" ")})` : other;
}
export const inks = (film) => ({ "--win": onDark(film?.ink?.[0], "var(--text)"), "--loss": onDark(film?.ink?.[1], "var(--muted)") });
