// The film of a match (1.9.5), on the match's page: who stood on each side second by second, your deaths, the specials ready, the
// counters, and the moment the match turned; next to the player's own recording when there is one (film_player.js). Read in a video
// by film_reader.js, or by the engine through OBS while playing. Every figure is checked against SplatNet first (vision/settle.js).
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { myPlace } from "../vision/facts.js";
import { trusted } from "../vision/settle.js";
import { createPlayer } from "../film_player.js";
import { failure, followReading, readFilms, reading, stopReading } from "../film_queue.js";
import { eight, figures, momentList, moments, seen, timeline } from "./film_parts.js";

/** The whole block of the match's page. Empty when there is neither a recording nor a film. */
export function filmBlock(ctx, m) {
  const path = `/api/film/${encodeURIComponent(m.key)}`, pc = !ctx.status?.readOnly;
  const head = h("div", { class: "between fm-head" }), warn = h("p", { class: "fm-warn", hidden: true }), side = h("div", { class: "fm-side" }), time = h("div", { class: "fm-under-video" }), more = h("div", { class: "fm-more" });
  const body = h("div", { class: "fm-body" }, side, time), box = h("section", { class: "card fm", hidden: true }, head, warn, body, more);
  let d = null, player = null, line = null, gone = false;

  const keep = async (notes) => {
    const r = await ctx.api.post(`${path}/notes`, { notes }).catch(() => null);
    if (r) draw({ ...d, notes: r.notes });
  };
  const same = (a, b) => a.t === b.t && a.text === b.text;

  function draw(next) {
    d = next;
    const { film, video } = d, me = d.players.find((p) => p.isSelf)?.ord, notes = d.notes ?? [];
    if (!d.readable || (!film && !video)) return void (box.hidden = true);
    box.hidden = false;
    const ok = film && trusted(film), list = [...(film ? moments(film, me, d.outcome) : []), ...notes.map((n) => ({ t: n.t, kind: "note", text: n.text || t("film.drawing"), tags: [["", t("film.note")]], note: n }))].sort((a, b) => a.t - b.t);
    mount(head, h("h2", {}, t("film.title")), film ? h("span", { class: ["tag-pill", ok ? "win" : "loss"], title: t("film.checkHelp") }, t("film.check", { n: film.check.seen, of: film.check.of })) : null);
    warn.hidden = !film || ok;
    warn.textContent = t("film.unsure");
    line = film ? timeline(film, me, { outcome: d.outcome, notes, onPick: video?.plays ? (s) => player.go(s) : null }) : null;
    let clip = null;
    if (video?.plays) {
      player ??= createPlayer({
        onTime: (s) => line?.cursor(s),
        onPart: (i) => side.querySelectorAll(".fm-reel").forEach((b) => b.setAttribute("aria-pressed", String(i !== null))),
        onNote: pc ? (n, old) => keep([...(d.notes ?? []).filter((x) => !old || !same(x, old)), n]) : null,
      });
      if (!player.isConnected) {
        body.prepend(player);
        player.keysFrom(box);
      }
      clip = { id: video.id, start: video.at, len: d.duration, marks: list.map((x) => ({ t: x.t, kind: x.kind, text: x.note?.text, draw: x.note?.draw })) };
      const first = !player.dataset.set;
      player.load(clip);
      if (first || Number(player.dataset.at) !== video.at) player.go(0, false);
      player.dataset.set = "1";
      player.dataset.at = video.at;
    }
    body.className = ["fm-body", player ? "video" : null, film || video ? null : "bare"].filter(Boolean).join(" ");
    const deaths = film ? moments(film, me, d.outcome).filter((x) => x.kind === "death") : [];
    mount(side,
      player && deaths.length > 1 ? h("button", { type: "button", class: "btn-small fm-reel", "aria-pressed": "false", onClick: () => (player.running() ? player.leave() : player.run(deaths.map(seen))) }, t("film.reel", { n: deaths.length })) : null,
      list.length ? momentList(clip ? list.map((x) => ({ ...x, clip })) : list, { player, line, onEdit: pc && player ? (n) => player.go(n.t, false).then(() => player.write(true, n)) : null, onDrop: (n) => keep((d.notes ?? []).filter((x) => !same(x, n))) }) : null,
      film ? null : unread());
    mount(time, line);
    mount(more, film ? [figures(d.digest), eight(d)] : null, film && film.sure[0] === false && myPlace(film, me) !== null ? whoAmI() : null,
      film && video?.plays && pc ? h("p", { class: "fm-again" }, h("button", { type: "button", class: "btn-small", onClick: () => readFilms([m.key]) }, t("film.readAgain")), progress()) : null);
  }

  /** While a match is read, here or from another page. */
  const progress = () => {
    const word = h("span", { role: "status" }), bar = h("i", {}), el = h("div", { class: "fm-reading", hidden: true }, h("div", { class: "between" }, word, h("button", { type: "button", class: "btn-small", onClick: stopReading }, t("common.cancel"))), h("div", { class: "fm-bar" }, bar));
    el.follow = (s) => {
      const mine = s.now === m.key || s.waiting.includes(m.key);
      el.hidden = !mine;
      if (!mine) return;
      word.textContent = s.now !== m.key ? t("film.waiting") : s.step === "read" ? t("film.reading", { p: Math.round(s.part * 100) }) : t("film.searching");
      bar.style.width = `${s.now === m.key && s.step === "read" ? Math.round(s.part * 100) : 0}%`;
    };
    el.follow(reading());
    return el;
  };
  /** The recording is there and nobody read it yet. */
  function unread() {
    const s = reading(), failed = s.failed.get(m.key), busy = s.now === m.key || s.waiting.includes(m.key);
    if (!d.video.plays) return h("p", { class: "muted" }, t("film.flv"));
    if (!pc) return h("p", { class: "muted" }, t("film.onPc"));
    return h("div", { class: "fm-ask" }, h("strong", {}, t("film.askTitle")), h("p", { class: "muted" }, t("film.readHelp")),
      failed ? h("p", { class: "error", role: "alert" }, failure(t, failed)) : null,
      busy ? null : h("button", { type: "button", class: "btn-small primary", onClick: () => readFilms([m.key]) }, t(failed ? "common.retry" : "film.read")), progress());
  }

  /** Two teammates with the same weapon and as many deaths: only the player knows which icon is theirs. */
  function whoAmI() {
    const film = d.film, me = d.players.find((p) => p.isSelf).ord, mine = myPlace(film, me);
    const pick = async (k) => {
      const who = [...film.who];
      [who[mine], who[k]] = [who[k], who[mine]];
      const r = await ctx.api.post(path, { film: { ...film, who, sure: [true, film.sure[1]] } }).catch(() => null);
      if (r) draw(r);
    };
    return h("p", { class: "fm-who muted small-note" }, t("film.whoami"), " ",
      [0, 1, 2, 3].filter((k) => film.who[k] !== null).map((k) => h("button", { type: "button", class: "btn-small num", "aria-pressed": String(k === mine), disabled: !pc, onClick: () => k !== mine && pick(k) }, String(k + 1))));
  }

  const leave = followReading((s) => {
    if (gone || !d) return;
    if (s.saved?.key === m.key) return draw(s.saved);
    if (s.failed.has(m.key) && !d.film && !side.querySelector(".error")) return draw(d);
    if (s.now === m.key && !d.film && side.querySelector(".fm-ask .primary")) return draw(d);
    box.querySelectorAll(".fm-reading").forEach((e) => e.follow(s));
  });
  ctx.api.get(path).then((x) => !gone && draw(x)).catch(() => {});
  return { el: box, stop() {
    gone = true;
    leave();
    player?.stop();
  } };
}
