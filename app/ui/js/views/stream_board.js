// The two teams of the match read on a stream (1.9.5): the page shows them, and the small window above the others.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { weaponIcon } from "../img.js";
import { left } from "../vision/facts.js";
import { PLAIN } from "../vision/situations.js";

/** What there is to show: the match, or why there is none. While the player is playing nothing of it is said: it could be theirs. @param {any} s the session (stream_session.js) @returns {"off" | "quiet" | "read" | "still" | "search" | "wait"} */
export const modeOf = (s) => (!s.reader ? "off" : s.quiet && s.reader.state === "read" ? "quiet" : s.cur ? "read" : s.reader.stopped ? "still" : s.reader.state === "search" ? "search" : "wait");

/** What happens in the match, the latest first, with the team it is about: the set's first one is 0. @param {any} c the film so far @param {boolean} all the small things too @param {number} most @returns {{ y: any, side: 0 | 1 | null }[]} */
export const sayings = (c, all, most) => c.list.filter((y) => all || y.weight >= PLAIN).sort((p, q) => q.known - p.known || q.weight - p.weight).slice(0, most).map((y) => ({ y, side: y.side === null ? null : c.flip ? 1 - y.side : y.side }));

/** An ink of the game, as light as it takes to be read on a dark page. @param {number[] | null | undefined} ink @param {string} other */
export function onDark(ink, other) {
  if (!ink) return other;
  const light = (c) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  let c = ink;
  while (light(c) < 0.24) c = c.map((v) => v + (255 - v) * 0.12);
  return `rgb(${c.map(Math.round).join(" ")})`;
}
export const inks = (film) => ({ "--win": onDark(film?.ink?.[0], "var(--text)"), "--loss": onDark(film?.ink?.[1], "var(--muted)") });

/** The eight of both teams: who is down, who has a special ready and how far the others are; the counters, and where the objective is. */
export function board() {
  const ones = Array.from({ length: 8 }, () => h("span", { class: "sm-one" })), n = [0, 1].map((x) => h("b", { class: ["num", x ? "them" : "us"] })), up = [0, 1].map((x) => h("span", { class: x ? "them" : "us" }));
  const mark = h("i", {}), line = h("div", { class: "sm-line", hidden: true }, mark), side = (x) => h("div", { class: ["sm-four", x ? "them" : "us"] }, ones.slice(x * 4, x * 4 + 4));
  const el = h("div", { class: "sm-board" }, side(0), h("div", { class: "sm-mid" }, h("div", { class: "sm-up num" }, up[0], h("em", {}, t("stream.vs")), up[1]), h("div", { class: "sm-left" }, n)), side(1), line);
  let was = "";
  return {
    el,
    /** @param {(string | null)[]} list @param {boolean} turned @param {Map<string, any>} guns */
    guns(list, turned, guns) {
      const key = `${list.join()}|${turned}|${guns.size}`;
      if (key === was) return;
      was = key;
      ones.forEach((e, i) => {
        const w = guns.get(list[turned ? (i + 4) % 8 : i]);
        mount(e, weaponIcon(w?.weaponImg ?? null, w?.weaponName ?? "?", 46));
      });
    },
    /** @param {any} c the film so far @param {any} w what the last picture showed @param {any} m the match being followed */
    set(c, w, m, sec, fine) {
      const at = (i) => (c.flip ? (i + 4) % 8 : i), film = c.film, count = [0, 1].map((i) => {
        const v = w?.counts[c.flip ? 1 - i : i] ?? -1;
        return v >= 0 ? v : left(film, c.flip ? 1 - i : i, sec);
      });
      const live = !!w?.running, alive = [0, 0];
      ones.forEach((e, i) => {
        const k = at(i), down = live ? w.down[k] : film.down[k].some(([a, b]) => sec >= a && sec < b), ready = !down && film.ready[k].some(([a, b]) => sec >= a - 1 && sec < b + 1 && b >= film.len - 1.6), g = fine ? m?.gauges?.[k] : null, bear = live && w.bear === k;
        if (!down) alive[i < 4 ? 0 : 1]++;
        e.className = `sm-one${down ? " down" : ready ? " ready" : ""}${bear ? " bear" : ""}`;
        e.style.setProperty("--g", `${ready ? 100 : down || !g?.ok || (w && w.t - g.t > 3) ? 0 : g.n}%`);
      });
      up.forEach((e, i) => (e.textContent = String(alive[i])));
      n.forEach((e, i) => {
        e.textContent = count[i] === null ? "" : String(count[i]);
        e.classList.toggle("hold", live && w.hold?.[c.flip ? 1 - i : i] === true);
      });
      const pos = live && w.at !== null && w.at !== undefined ? w.at * (c.flip ? -1 : 1) : null;
      line.hidden = pos === null && !film.line;
      if (pos !== null) {
        mark.style.left = `${50 + pos / 2}%`;
        mark.className = pos > 3 ? "us" : pos < -3 ? "them" : "";
      }
    },
  };
}
