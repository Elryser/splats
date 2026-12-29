// The match on screen, counted by itself (1.9.6), on the page of the studio. The card is drawn once, then only what changes in it (1.9.7): it stays there as
// long as the reading is on, whatever OBS shows, and says why when a match would not be counted.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDuration } from "../format.js";
import { weaponIcon } from "../img.js";
import { board, chips } from "./match_now.js";

/** A match that has left the picture stays this long on the page, in milliseconds: it often comes back. */
const STAYS = 5000;
const NONE = { down: Array.from({ length: 8 }, () => []), counts: [null, null] };

/**
 * @param {HTMLElement} el the card
 * @param {{ S: (k: string, v?: any) => string, get: () => any, act: (path: string, body?: any, done?: string) => Promise<any>, replaying: () => Promise<any>, teamName: (k: "a" | "b") => string, colorOf: (k: "a" | "b") => string, paint: (x: any) => any, watching: () => boolean }} o
 */
export function readPart(el, { S, get, act, replaying, teamName, colorOf, paint, watching }) {
  const b = board(), just = chips(), clock = h("span", { class: "tag-pill num", hidden: true }), what = h("p", { class: "st-what" }), names = [h("strong", {}), h("strong", {})];
  const teams = h("div", { class: "st-readteams" }, names), sure = h("p", { class: "muted small-note", hidden: true }, S("readUnsure")), under = h("div", { class: "st-inline" });
  const match = h("div", { class: "st-readnow", hidden: true }, what, teams, b.el, just.el, under, sure), note = h("div", { class: "st-readnote", role: "status" }), rest = h("div", {}), foot = h("div", {});
  let was = {}, kept = null, at = 0;
  /** Draws a part again only when what it says has changed. @param {string} k @param {any} key @param {() => void} fn */
  const once = (k, key, fn) => {
    const v = JSON.stringify(key);
    if (was[k] === v) return;
    was[k] = v;
    fn();
  };

  function draw() {
    const d = get(), r = d.read, s = d.show, drive = d.canDrive, linked = d.obs.state === "on";
    once("all", [r.on, r.on ? 0 : linked, drive, d.onPhone], () => {
      if (r.on) return mount(el, h("div", { class: "between" }, h("h2", {}, S("readTitle")), clock), match, note, rest, foot);
      mount(el, h("h2", {}, S("readTitle")), h("p", { class: "muted set-help" }, S("readHelp")), linked ? null : h("p", { class: "muted small-note" }, S("readNeeds")),
        drive && !d.onPhone ? h("button", { type: "button", class: "btn-small primary", disabled: !linked, onClick: () => act("/read", { on: true }) }, S("readOn")) : null);
    });
    if (!r.on) return void (kept = null);
    const now = performance.now();
    if (r.match) [kept, at] = [r.match, now];
    else if (kept && (r.asked || now - at > STAYS)) kept = null;
    const m = kept, gone = !r.match;
    match.hidden = clock.hidden = !m;
    if (m) show(m, gone, d);

    // Why nothing is counted, and what to do about it.
    const why = !linked ? "obs" : r.mode === "play" ? "play" : m && r.not ? r.not : null, word = m || r.asked ? null : { no_picture: "readDark", no_obs: "readLost" }[r.mode] ?? "readWait";
    once("note", [why, word, drive, d.onPhone, s.scene === "end"], () => {
      const go = (path, body, label) => (drive ? h("button", { type: "button", class: "btn-small", onClick: () => act(path, body) }, S(label)) : null);
      mount(note, why === "obs" ? h("p", { class: "st-wait1" }, S("readLost"))
        : why === "play" ? [h("p", { class: "st-wait1" }, S("readPlay")), drive && !d.onPhone ? h("button", { type: "button", class: "btn-small", onClick: replaying }, t("live.replay")) : null]
        : why === "air" ? [h("p", {}, S("readNotAir")), go("/scene", { scene: "live" }, "go")]
        : why === "auto" ? [h("p", {}, S("readNotAuto")), go("", { look: { auto: true } }, "readAuto")]
        : why === "end" ? [h("p", {}, S("readNotEnd")), go("/scene", { scene: "live" }, "scene_live")]
        : word ? h("p", { class: "st-wait1" }, S(word)) : null);
    });

    const last = r.last;
    once("rest", [r.asked, m ? null : last, teamName("a"), teamName("b"), colorOf("a"), colorOf("b"), drive], () => {
      const score = last && (last.ko ? t("outcome.ko") : last.a !== null && last.b !== null ? `${last.a} – ${last.b}` : "");
      mount(rest, r.asked ? h("div", { class: "st-askwin" }, h("p", {}, S("readAsk", { n: r.asked.n })), drive ? h("div", { class: "st-inline" }, ["a", "b"].map((k) => h("button", { type: "button", class: "btn-small st-team-btn", style: paint({ color: colorOf(k) }), onClick: () => act("/read", { side: k }) }, teamName(k))),
          h("button", { type: "button", class: "link-btn", onClick: () => act("/read", { skip: true }) }, S("readSkip"))) : null)
        : !m && last?.winner ? h("div", { class: "st-lastread" }, h("p", {}, S("readLast", { n: last.n, team: teamName(last.winner), score, time: fmtDuration(last.sec ?? 0) })),
          drive ? h("div", { class: "st-inline" }, turn(), h("button", { type: "button", class: "btn-small", onClick: () => act("/game", { side: last.winner, undo: true }) }, S("readSkip"))) : null) : null);
    });
    once("foot", [watching(), s.look.facts, drive, d.onPhone], () => mount(foot, drive && !d.onPhone ? h("div", { class: "st-readfoot" }, watching() ? h("label", { class: "check" }, h("input", { type: "checkbox", checked: s.look.facts, onChange: (e) => act("", { look: { facts: e.target.checked } }) }), S("readFacts")) : null,
      h("button", { type: "button", class: "link-btn", onClick: () => act("/read", { on: false }) }, S("readOff"))) : null));
  }
  const turn = () => h("button", { type: "button", class: "btn-small", onClick: () => act("/read", { turn: true }) }, S("readTurn"));

  /** The match itself, the places as they are on the picture. */
  function show(m, gone, d) {
    const w = [...m.four[0].weapons, ...m.four[1].weapons], names8 = [...m.four[0].names, ...m.four[1].names], guns = new Map(w.flatMap((x, k) => (x ? [[String(k), { weaponImg: x.img, weaponName: x.name }]] : [])));
    const c = { weapons: w.map((x, k) => (x ? `${k}` : null)), names: names8, tags: null, flip: false, me: null, film: NONE, rule: m.rule };
    match.style.setProperty("--win", colorOf(m.four[0].side));
    match.style.setProperty("--loss", colorOf(m.four[1].side));
    match.classList.toggle("away", gone || m.away);
    const state = gone || m.away ? "" : m.still ? t("live.paused") : m.again ? t("stream.seen") : "", time = fmtDuration(m.t);
    once("clock", time, () => mount(clock, time));
    once("what", [m.rule, m.stageName, state], () => mount(what, [m.rule ? t(`rulesShort.${m.rule}`) : null, m.stageName, state].filter(Boolean).join(" · ") || "…"));
    once("names", m.four.map((x) => teamName(x.side)), () => m.four.forEach((x, k) => mount(names[k], teamName(x.side))));
    once("guns", [w.map((x) => x?.name), names8], () => b.guns(c, guns));
    b.set(c, { places: m.places, counts: m.four.map((x) => x.left), hold: m.hold ?? [], at: m.at ?? null, bear: m.bear ?? null }, m.t);
    const name = (k) => names8[k] || w[k]?.name || t("stream.someone");
    just.set(c, m.moments ?? [], { name, team: (i) => teamName(m.four[i].side), rule: m.rule, special: (k) => w[k]?.special ?? null, icon: (k) => weaponIcon(w[k]?.img ?? null, name(k), 24) });
    once("under", [d.canDrive], () => mount(under, d.canDrive ? turn() : null));
    sure.hidden = m.sure || gone;
  }
  return { draw };
}
