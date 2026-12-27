// An evening in the recordings (1.9.5), on the session's page: its matches read one after the other, then every death of the session
// in a row, each at its place in the right file. Two times in the player's own recordings: nothing is cut nor copied.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtTime } from "../format.js";
import { L } from "./common.js";
import { createPlayer } from "../film_player.js";
import { failure, followReading, readFilms, reading, stopReading } from "../film_queue.js";
import { at, clipMaker, figures, momentList, phaseRows, seen } from "./film_parts.js";
import { glyph } from "../glyphs.js";

/** What is written beside a death in a digest (vision/facts.js). */
const FIRST = 1, LOST = 2, TRADED = 4;
const KINDS = { all: (x) => x.kind === "death", out: (x) => x.kind === "death" && x.raw[1] < x.raw[2], lost: (x) => x.kind === "death" && x.raw[3] & LOST, first: (x) => x.kind === "death" && x.raw[3] & FIRST, kills: (x) => x.kind === "kill", row: (x) => x.kind === "kill" && x.end > x.t };
/** Splats this close to each other are one moment. */
const ROW = 6;

/** @param {{ key: string, playedAt: string, stageName: string, rule: string, outcome: string }[]} matches the session's, as its page has them */
export function sessionFilm(ctx, matches) {
  const pc = !ctx.status?.readOnly, info = new Map(matches.map((m) => [m.key, m]));
  const head = h("div", { class: "between fm-head" }), ask = h("div", { class: "fm-ask" }), side = h("div", { class: "fm-side" }), where = h("p", { class: "fm-now muted" }), sums = h("div", { class: "fm-more" });
  const body = h("div", { class: "fm-body" }, side), box = h("section", { class: "card fm", hidden: true }, head, ask, body, sums);
  const clips = matches.length ? clipMaker(new Date(matches[0].playedAt).toISOString().slice(0, 10)) : null;
  let d = null, player = null, kind = "all", gone = false;

  const name = (m) => `${fmtTime(m.playedAt, L())} · ${m.stageName} · ${t(`rulesShort.${m.rule}`)}`;
  /** Each death of the evening, with the recording that holds it. */
  const all = () => d.items.map((x) => ({ x, m: info.get(x.key) })).filter(({ x, m }) => m && x.digest && x.video?.plays).sort((a, b) => a.m.playedAt.localeCompare(b.m.playedAt)).flatMap(({ x, m }) => {
    const clip = { id: x.video.id, start: x.video.at, len: x.len, key: m.key, marks: x.digest.list.map((q) => ({ t: q[0], kind: "death" })) };
    const rows = [];
    for (const [s] of x.digest.kills ?? []) {
      const r = rows.at(-1);
      if (r && s - r.to <= ROW) {
        r.to = s;
        r.n++;
      } else rows.push({ t: s, to: s, n: 1 });
    }
    return [...rows.map((r) => ({ clip, m, t: r.t, end: r.to, kind: "kill", text: t(r.n > 1 ? "film.streak" : "film.killOne", { n: r.n }), where: name(m), tags: [] })), ...x.digest.list.map((q) => ({
      raw: q, clip, m, t: q[0], kind: "death", bad: q[1] < q[2], text: t("film.death", { us: q[1], them: q[2] }), where: name(m),
      tags: [q[3] & FIRST ? ["bad", t("film.first")] : null, q[3] & LOST ? ["bad", t("film.lost")] : null, q[3] & TRADED ? ["good", t("film.traded")] : null].filter(Boolean),
    }))].sort((a, b) => a.t - b.t);
  });

  function draw() {
    const seenIn = d.items.filter((x) => x.video?.plays), todo = seenIn.filter((x) => !x.digest).map((x) => x.key), read = d.items.filter((x) => x.digest).length;
    if (!seenIn.length && !read) return void (box.hidden = true);
    box.hidden = false;
    mount(head, h("h2", {}, t("film.evening")), h("span", { class: "muted num" }, t("film.eveningOf", { n: read, of: matches.length })));
    drawAsk(todo);
    const moments = all(), list = moments.filter(KINDS[kind]);
    body.className = `fm-body${moments.length ? " video" : ""}`;
    if (moments.length) {
      if (!player) {
        player = createPlayer({ onTime: () => {}, onPart: (i) => {
          side.querySelectorAll(".fm-reel[aria-pressed]").forEach((b) => b.setAttribute("aria-pressed", String(i !== null)));
          side.querySelectorAll(".fm-moments li").forEach((li, n) => li.classList.toggle("on", n === i));
          if (i !== null) side.querySelectorAll(".fm-moments li")[i]?.scrollIntoView({ block: "nearest" });
          here();
        } });
        body.prepend(h("div", { class: "fm-seat" }, player, where));
        player.keysFrom(box);
        player.load(moments[0].clip).then(() => player.go(seen(moments[0]).from, false));
      }
      mount(side,
        h("div", { class: "fm-kinds", role: "group", "aria-label": t("film.kinds") }, Object.keys(KINDS).map((k) => {
          const n = moments.filter(KINDS[k]).length;
          return n || k === "all" ? h("button", { type: "button", class: "btn-small", "aria-pressed": String(k === kind), onClick: () => {
            player.leave();
            kind = k;
            draw();
          } }, t(`film.kind.${k}`), " ", h("b", { class: "num" }, n)) : null;
        })),
        h("button", { type: "button", class: "btn-small primary fm-reel", "aria-pressed": "false", onClick: () => (player.running() ? player.leave() : player.run(list.map((x) => ({ ...seen(x), clip: x.clip })))) }, t("film.reelAll")),
        clips && list.length ? h("button", { type: "button", class: "btn-small fm-reel", onClick: () => clips.make(list.map((x) => ({ ...seen(x), clip: x.clip })), t(`film.kind.${kind}`)) }, glyph("clip", 16), t("film.clipAll")) : null, clips?.el,
        momentList(list, { player, onClip: clips ? (x) => clips.make([{ ...seen(x), clip: x.clip }], `${x.m.stageName} ${at(x.t).replace(":", "-")}`) : null }));
      side.addEventListener("click", () => setTimeout(here, 60));
      here();
    } else mount(side);
    mount(sums, d.summary.matches ? [figures(d.summary), phaseRows(d.summary.phases)] : null);
  }
  /** Which match is on the picture, and the way to its page. */
  function here() {
    const m = info.get(player?.clip()?.key);
    mount(where, m ? [name(m), " ", h("a", { href: `#/match/${encodeURIComponent(m.key)}` }, t("film.openMatch"))] : null);
  }
  function drawAsk(todo) {
    const s = reading(), mine = [s.now, ...s.waiting].filter((k) => info.has(k)), failed = [...s.failed].find(([k]) => info.has(k));
    ask.hidden = !pc || (!todo.length && !mine.length);
    if (ask.hidden) return;
    const word = h("span", { role: "status" }), bar = h("i", {});
    ask.follow = (x) => {
      word.textContent = `${t("film.matchOf", { n: Math.min(x.done + 1, x.of), of: x.of })} · ${x.step === "read" ? t("film.reading", { p: Math.round(x.part * 100) }) : t("film.searching")}`;
      bar.style.width = `${((x.done + (x.step === "read" ? x.part : 0)) / Math.max(1, x.of)) * 100}%`;
    };
    mount(ask, mine.length
      ? h("div", { class: "fm-reading" }, h("div", { class: "between" }, word, h("button", { type: "button", class: "btn-small", onClick: stopReading }, t("common.cancel"))), h("div", { class: "fm-bar" }, bar))
      : [h("button", { type: "button", class: "btn-small primary", onClick: () => readFilms(todo) }, t("film.readAll", { n: todo.length })), h("span", { class: "muted small-note" }, failed ? failure(t, failed[1]) : t("film.readAllHelp"))]);
    if (mine.length) ask.follow(s);
  }

  let asked = 0;
  const load = async () => {
    const n = ++asked, r = await ctx.api.get(`/api/films?keys=${matches.slice(-200).map((m) => encodeURIComponent(m.key)).join(",")}`).catch(() => null);
    if (!r || gone || n !== asked) return;
    d = r;
    draw();
  };
  let busy = false;
  const leave = followReading((s) => {
    if (!d || gone) return;
    const now = info.has(s.now) || s.waiting.some((k) => info.has(k));
    if (s.saved && info.has(s.saved.key)) return void load();
    if (now !== busy) {
      busy = now;
      return draw();
    }
    if (now && info.has(s.now)) ask.follow?.(s);
  });
  load();
  return { el: box, stop() {
    gone = true;
    leave();
    clips?.stop();
    player?.stop();
  } };
}
