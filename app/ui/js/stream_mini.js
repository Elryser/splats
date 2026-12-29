// The stream's two teams in a small window above the others (1.9.5): the stream stays large, even with a single screen, and is never hidden by
// SPLATS. It goes away with the reading.
import { h, mount } from "./dom.js";
import { t } from "./i18n.js";
import { fmtDuration } from "./format.js";
import { armoury } from "./film_scan.js";
import { dress } from "./mini.js";
import { followStream, streamNow } from "./stream_session.js";
import { board, nowOf } from "./views/match_now.js";
import { inks, modeOf, sayings } from "./views/stream_board.js";
import { flip } from "./vision/coach.js";

const SIZE = [520, 212], DRAW = 100;
let win = null;

/** Opens it: straight from a click, as browsers ask. */
export async function openStreamMini() {
  if (win) return;
  const w = win = await documentPictureInPicture.requestWindow({ width: SIZE[0], height: SIZE[1] });
  dress(w, "sm sv");
  const root = w.document.body, title = h("div", { class: "sv-top" }), clock = h("b", { class: "sm-clock num" }), said = h("p", {}), now = h("div", { class: "sv-now" }, clock, said);
  let b = board(), guns = new Map(), kind = "", names = "", line = "", halted = false;
  armoury().then((x) => (guns = new Map(x.weapons.map((g) => [g.weaponId, g])))).catch(() => {});

  /** Who plays, and the score of the set; or the player followed. */
  function head(s) {
    const solo = s.follow.kind === "player", score = s.report?.score ?? [0, 0], one = solo ? s.follow.name || t("stream.someone") : s.set?.a || t("stream.teamA"), two = solo ? t("film.theirTeam") : s.set?.b || t("stream.teamB"), key = [one, two, solo, ...score].join("|");
    if (key === names) return;
    names = key;
    mount(title, h("strong", { class: "us" }, one), solo ? h("span", { class: "muted" }, t("stream.vs")) : h("b", { class: "num" }, `${score[0]} – ${score[1]}`), h("strong", { class: "them" }, two));
  }
  function draw() {
    const s = streamNow(), m = modeOf(s), c = s.cur;
    if (m === "off") return w.close();
    if (m !== kind) {
      kind = m;
      line = "";
      if (m === "read") b = board();
      mount(root, title, ...(m === "read" ? [b.el, now] : [h("div", { class: "sv-plain" }, h("strong", {}, t(m === "next" ? "next.title" : `stream.${m}`)), h("p", {}, t(m === "next" ? "next.soon" : `stream.${m}Help`)))]));
    }
    head(s);
    if (m !== "read") return;
    const solo = s.follow.kind === "player";
    for (const [k, v] of Object.entries(inks(c.flip && !solo ? flip(c.film) : c.film))) root.style.setProperty(k, v);
    b.guns(c, guns);
    // A picture that has stopped comes first: nothing else is new.
    const [last] = s.reader.stopped ? [] : sayings(c, false, 1), text = s.reader.stopped ? t("stream.stillHelp") : last ? t(`sit.${last.y.id}`, { ...last.y.v, name: last.y.k === null ? "" : c.names?.[last.y.k] || (guns.get(c.weapons[last.y.k])?.weaponName ?? t("stream.someone")) }) : "";
    // With its time: what was true a moment ago may not be any more.
    const when = last ? fmtDuration(Math.min(last.y.known, c.film.len)) : "";
    if (text + when !== line) {
      line = text + when;
      said.className = s.reader.stopped ? "warn" : !last || last.side === null ? "" : last.side ? "them" : "us";
      mount(said, when ? h("small", { class: "num" }, when) : null, text);
    }
  }
  function tick() {
    const s = streamNow(), c = s.cur, r = s.reader;
    if (!!r?.stopped !== halted) {
      halted = !!r?.stopped;
      draw();
    }
    if (kind !== "read" || !c || !r) return;
    const at = r.time(), sec = at === null ? 0 : Math.max(0, at + c.L);
    clock.textContent = fmtDuration(sec);
    b.set(c, nowOf(r.watcher, r.fine, c.L), sec);
  }
  // Its own clock: the page behind it slows down when it is hidden.
  const stop = followStream(draw), timer = w.setInterval(tick, DRAW);
  w.addEventListener("pagehide", () => {
    stop();
    w.clearInterval(timer);
    win = null;
  });
  draw();
}
