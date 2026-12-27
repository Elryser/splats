// The player of the recordings (1.9.5), made to look at one's own matches: the match alone and not the whole file, one step from
// each moment, frame by frame, slow motion, a moment in a loop or all of them in a row, a picture on hover, zoom, drawing, notes.
// The keys are those of the players everybody knows. Nothing is cut or copied: a "clip" is two times in the player's own file.
import { h, mount } from "./dom.js";
import { t } from "./i18n.js";
import { fmtDuration } from "./format.js";
import { glyph } from "./glyphs.js";
import { createThumbs } from "./film_thumbs.js";
import { drawingPad, paint } from "./film_draw.js";
import { fileTime, matchTime } from "./vision/place.js";

/** What is shown around a moment, in seconds. */
export const BEFORE = 8, AFTER = 2.5;
const SPEEDS = [0.25, 0.5, 1, 1.5, 2], KEEP = "splats.player", LEAD = 3, TAIL = 6;

const recall = () => {
  try {
    return JSON.parse(localStorage.getItem(KEEP)) ?? {};
  } catch {
    return {};
  }
};
const remember = (v) => {
  try {
    localStorage.setItem(KEEP, JSON.stringify(v));
  } catch { /* private window */ }
};
/** Where the match is in the file: in one piece, a little before and after included, or in several (a replay, paused and wound). */
const segsOf = (c) => c.segs ?? [[Math.max(0, c.start - LEAD), c.start + c.len + TAIL, Math.max(-LEAD, -c.start)]];
const times = (n) => `×${String(n).replace(".", t("film.point"))}`;

/**
 * @param {{ onTime?: (sec: number | null) => void, onPart?: (i: number | null) => void, onNote?: ((n: { t: number, text: string, draw: any[] }, old?: any) => Promise<any>) | null,
 *   noteFor?: ((old?: any) => Node) | null }} o `noteFor`: the page's own field in the form of a note
 * @returns the element, with `load(clip)`, `go(sec)`, `run(parts)`, `side(views)`, `now()`, `leave()`, `stop()`, `thumbs`, `keysFrom(around)`
 */
export function createPlayer({ onTime, onPart, onNote = null, noteFor = null } = {}) {
  const kept = recall(), thumbs = createThumbs();
  let clip = null, id = null, ready = Promise.resolve(), marks = [], run = null, turn = 0, frame = 1 / 60, seen = null, zoom = { k: 1, x: 0, y: 0 }, quiet = 0, raf = 0;
  const v = h("video", { class: "vp-video", preload: "metadata", playsinline: true });
  v.volume = kept.volume ?? 0.8;
  v.muted = kept.muted ?? false;

  const pad = drawingPad(), sheet = h("div", { class: "vp-sheet" }, v, pad.el), label = h("figcaption", { hidden: true }), wall = h("div", { class: "vp-wall" }, h("figure", { class: "main" }, sheet, label));
  const big = h("button", { type: "button", class: "vp-big", "aria-label": t("film.k.play"), onClick: () => toggle() }, glyph("play", 34));
  const said = h("p", { class: "vp-said", hidden: true, role: "status" }), word = h("p", { class: "vp-word", hidden: true });
  const small = h("canvas", { width: 208, height: 117 }), peek = h("div", { class: "vp-peek", hidden: true }, small, h("b", { class: "num" }));
  const range = h("input", { type: "range", class: "vp-range", min: "0", max: "1000", step: "1", value: "0", "aria-label": t("film.k.where") });
  const ticks = h("div", { class: "vp-ticks", "aria-hidden": "true" }), line = h("div", { class: "vp-line" }, h("i", { class: "vp-done" }), ticks, range, peek);
  const clock = h("span", { class: "vp-clock num" });

  const button = (icon, key, letter, fn, more = {}) => {
    const name = t(`film.k.${key}`);
    return h("button", { type: "button", class: "vp-b", title: letter ? `${name} (${letter})` : name, "aria-label": name, onClick: fn, ...more }, typeof icon === "string" ? glyph(icon, 20) : icon);
  };
  const play = button("play", "play", t("film.k.space"), () => toggle(), { class: "vp-b vp-play" });
  const pair = (label, back, forth, a, b, fn, cls) => h("div", { class: ["vp-pair", cls] },
    button("before", a, back, () => fn(-1)), h("span", { "aria-hidden": "true" }, label), button("after", b, forth, () => fn(1)));
  const speed = button(h("b", { class: "num" }, "×1"), "speed", "< >", () => pace(SPEEDS[(SPEEDS.indexOf(v.playbackRate) + 1) % SPEEDS.length]));
  const loop = button("loop", "loop", "R", () => again(), { class: "vp-b", "aria-pressed": "false" });
  const lens = button("zoom", "zoom", "Z", () => magnify(), { class: "vp-b mid", "aria-pressed": "false" });
  const pen = onNote ? button("pen", "draw", "D", () => write(!pad.on), { class: "vp-b mid", "aria-pressed": "false" }) : null;
  const sound = button(v.muted ? "mute" : "sound", "mute", "M", () => hush());
  const loud = h("input", { type: "range", class: "vp-vol", min: "0", max: "1", step: "0.05", value: String(v.volume), "aria-label": t("film.k.volume") });
  const help = h("div", { class: "vp-help", hidden: true });
  const bar = h("div", { class: "vp-bar" }, play, clock,
    pair(t("film.moment"), "P", "N", "prev", "next", (d) => hop(d), "vp-hop"), pair(t("film.picture"), ",", ";", "stepBack", "step", (d) => step(d), "wide"),
    h("div", { class: "vp-right" }, speed, loop, lens, pen, button("photo", "photo", "C", () => shoot(), { class: "vp-b wide" }),
      h("div", { class: "vp-sound wide" }, sound, loud),
      document.pictureInPictureEnabled ? button("small", "small", "I", () => (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(() => {}), { class: "vp-b wide" }) : null,
      button("keys", "keys", "?", () => (help.hidden = !help.hidden), { class: "vp-b wide" }), button("full", "full", "F", () => whole())));
  const noteBox = h("div", { class: "vp-note", hidden: true });
  const stage = h("div", { class: "vp-stage" }, wall, word, said, big, help, line, bar);
  const el = h("div", { class: "vp", tabindex: "-1" }, stage, noteBox);

  // ---- where we are
  let segs = [], held = 0;
  /** The time of the match on the picture; between two stretches of a replay, the last one known. */
  const now = () => (held = matchTime(segs, v.currentTime) ?? held), from = () => (clip?.segs ? 0 : segs[0]?.[2] ?? 0), to = () => (clip?.len ?? 0) + (clip?.segs ? 0 : TAIL);
  const toShare = (s) => Math.min(1, Math.max(0, (s - from()) / (to() - from() || 1)));
  const show = () => {
    const s = now(), p = toShare(s);
    if (document.activeElement !== range || !range.matches(":active")) range.value = String(Math.round(p * 1000));
    line.style.setProperty("--at", `${p * 100}%`);
    clock.textContent = `${fmtDuration(Math.min(Math.max(0, s), clip?.len ?? 0))} / ${fmtDuration(clip?.len ?? 0)}`;
    onTime?.(clip ? s : null);
    const n = marks.find((m) => m.text && s >= m.t - 0.2 && s < m.t + 4);
    word.hidden = !n;
    if (n) word.textContent = n.text;
    if (!pad.on) pad.show(marks.find((m) => m.draw?.length && Math.abs(s - m.t) < (v.paused ? 0.4 : 1.2))?.draw ?? null);
  };
  const follow = () => {
    cancelAnimationFrame(raf);
    show();
    if (run && !run.done && now() >= run.parts[turn].to) nextPart();
    else if (clip && !v.paused && !v.seeking) onward();
    together();
    if (!v.paused) raf = requestAnimationFrame(follow);
  };
  const state = () => {
    if (!v.paused) stage.classList.add("begun");
    mount(play, glyph(v.paused ? "play" : "pause", 20));
    follow();
    awake();
  };
  for (const e of ["play", "pause", "seeked", "loadeddata"]) v.addEventListener(e, state);
  v.addEventListener("volumechange", () => {
    mount(sound, glyph(v.muted || !v.volume ? "mute" : "sound", 20));
    loud.value = String(v.muted ? 0 : v.volume);
    remember({ ...recall(), volume: v.volume, muted: v.muted });
  });
  v.addEventListener("ratechange", () => mount(speed, h("b", { class: "num" }, times(v.playbackRate))));
  v.addEventListener("error", () => v.src && tell(t("film.e.cantPlay"), 0));
  // The length of one frame, seen while it plays: 60, 50 or 30 per second.
  if (v.requestVideoFrameCallback) {
    const watch = (_, m) => {
      const d = seen === null ? 0 : m.mediaTime - seen;
      if (d > 0.008 && d < 0.05) frame = frame * 0.8 + d * 0.2;
      seen = m.mediaTime;
      v.requestVideoFrameCallback(watch);
    };
    v.requestVideoFrameCallback(watch);
  }

  // ---- moving
  /** The same file is kept open from one match to the next. */
  function load(c) {
    clip = c;
    // Whose eyes, when there are several.
    label.textContent = c.name ?? "";
    label.hidden = !c.name;
    segs = segsOf(c);
    if (id !== c.id) {
      id = c.id;
      ready = new Promise((ok) => v.addEventListener("loadedmetadata", ok, { once: true }));
      v.src = `/api/videos/${id}`;
    }
    mark(c.marks ?? []);
    return ready;
  }
  function mark(list) {
    marks = [...list].sort((a, b) => a.t - b.t);
    mount(ticks, marks.map((m) => h("i", { class: m.kind, style: { left: `${toShare(m.t) * 100}%` } })), run && !run.list ? h("u", { style: { left: `${toShare(run.parts[0].from) * 100}%`, width: `${(toShare(run.parts[0].to) - toShare(run.parts[0].from)) * 100}%` } }) : null);
  }
  async function place(s, start = true) {
    await ready;
    let at = fileTime(segs, s, v.currentTime);
    if (at === null) {
      // Not filmed there: the nearest that was.
      const near = segs.flatMap(([a, b, m]) => [[a, m], [b - 0.1, m + b - a]]).sort((p, q) => Math.abs(p[1] - s) - Math.abs(q[1] - s))[0];
      at = near[0];
      if (Math.abs(near[1] - s) > 4) tell(t("film.notFilmed"), 2200);
    }
    held = matchTime(segs, at) ?? s;
    v.currentTime = Math.max(0, Math.min(at, (v.duration || 1e9) - 0.05));
    if (start) await v.play().catch(() => {});
    together(true);
  }
  /** At the end of a stretch, the one that carries on; at the end of the match, a stop. */
  function onward() {
    if (matchTime(segs, v.currentTime) !== null) return;
    const next = segs.filter(([a, , m]) => a > v.currentTime && m >= held - 45).sort((p, q) => Math.abs(p[2] - held) - Math.abs(q[2] - held))[0];
    if (next) v.currentTime = next[0] + Math.max(0, Math.min(held - next[2], next[1] - next[0] - 0.2));
    else v.pause();
  }

  // ---- the same moment through several pairs of eyes
  let tiles = [];
  /** @param {{ clip: object, name: string, onPick: () => void }[]} list the other views */
  function side(list) {
    for (const x of tiles) {
      x.v.pause();
      x.v.removeAttribute("src");
      x.v.load();
      x.el.remove();
    }
    tiles = list.map((x) => {
      const video = h("video", { preload: "auto", playsinline: true, src: `/api/videos/${x.clip.id}` });
      video.muted = true;
      const el = h("figure", {}, h("button", { type: "button", "aria-label": x.name, onClick: x.onPick }, video), h("figcaption", {}, x.name));
      wall.append(el);
      return { v: video, el, segs: segsOf(x.clip) };
    });
    wall.dataset.n = String(tiles.length + 1);
    stage.classList.toggle("walled", tiles.length > 0);
    if (tiles.length && zoom.k > 1) magnify();
    together(true);
  }
  /** Every view follows the main one: a little faster or slower when it drifts, a jump when it is far. */
  function together(jump = false) {
    if (!tiles.length) return;
    const m = now(), still = v.paused || v.seeking;
    for (const x of tiles) {
      if (x.v.readyState < 1) continue;
      const at = fileTime(x.segs, m, x.v.currentTime), off = at === null ? null : x.v.currentTime - at;
      x.el.classList.toggle("away", at === null);
      if (at === null) {
        if (!x.v.paused) x.v.pause();
        continue;
      }
      if (still) {
        if (!x.v.paused) x.v.pause();
        if (Math.abs(off) > 0.02 && !x.v.seeking) x.v.currentTime = at;
        continue;
      }
      if (jump || Math.abs(off) > 0.4) {
        if (!x.v.seeking) x.v.currentTime = at + 0.05;
      } else x.v.playbackRate = Math.max(0.1, v.playbackRate * (1 - Math.max(-0.15, Math.min(0.15, off * 1.4))));
      if (x.v.paused) x.v.play().catch(() => {});
    }
  }
  const go = (s, start = true) => {
    leave();
    return place(s, start);
  };
  const toggle = () => (v.paused ? void v.play().catch(() => {}) : v.pause());
  const move = (d) => {
    if (run && !run.list) return place(now() + d, !v.paused);
    return go(now() + d, !v.paused);
  };
  const step = (d) => {
    v.pause();
    v.currentTime = Math.max(0, v.currentTime + d * frame);
  };
  /** From moment to moment, each seen from a few seconds before. */
  function hop(d) {
    if (run?.list) return part(turn + d);
    const s = now(), m = d > 0 ? marks.find((x) => x.t - BEFORE > s + 0.6) : marks.findLast((x) => x.t - BEFORE < s - 1.5);
    if (m) go(m.t - BEFORE);
    else if (d < 0) go(0);
  }
  const pace = (n) => {
    v.playbackRate = n;
    tell(times(n));
  };

  // ---- a moment in a loop, or several in a row
  function leave() {
    if (!run) return;
    run = null;
    loop.setAttribute("aria-pressed", "false");
    mark(marks);
    onPart?.(null);
  }
  /** @param {{ from: number, to: number, clip?: object }[]} parts `again`: starts over at the end instead of stopping */
  function start(parts, { again: over = false, at = 0, list = true } = {}) {
    run = { parts, over, list, done: false };
    loop.setAttribute("aria-pressed", String(!list));
    return part(at);
  }
  async function part(i) {
    if (!run?.parts[i]) return;
    turn = i;
    run.done = true; // nothing ends while it moves
    const p = run.parts[i];
    if (p.clip && p.clip !== clip) await load(p.clip);
    else mark(marks);
    onPart?.(run.list ? i : null);
    await place(p.from);
    if (run) run.done = false;
  }
  function nextPart() {
    if (!run.list || (turn + 1 >= run.parts.length && run.over)) return void part(run.list ? 0 : turn);
    if (turn + 1 < run.parts.length) return void part(turn + 1);
    v.pause();
    leave();
  }
  function again() {
    if (run && !run.list) return leave();
    const s = now(), m = marks.find((x) => s >= x.t - BEFORE - 0.5 && s <= x.t + AFTER + 0.5), a = m ? m.t - BEFORE : s - BEFORE, b = m ? m.t + AFTER : s;
    start([{ from: Math.max(from(), a), to: Math.max(b, a + 2) }], { list: false });
    tell(t("film.looping", { a: fmtDuration(Math.max(0, a)), b: fmtDuration(b) }));
  }

  // ---- looking closer
  const put = () => {
    zoom.x = Math.min(0, Math.max(1 - zoom.k, zoom.x));
    zoom.y = Math.min(0, Math.max(1 - zoom.k, zoom.y));
    sheet.style.transform = zoom.k === 1 ? "" : `translate(${zoom.x * 100}%, ${zoom.y * 100}%) scale(${zoom.k})`;
    stage.classList.toggle("near", zoom.k > 1);
    lens.setAttribute("aria-pressed", String(zoom.k > 1));
  };
  const at = (e) => {
    const r = sheet.parentNode.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const nearer = (k, p) => {
    const n = Math.min(5, Math.max(1, k)), g = n / zoom.k;
    zoom = { k: n, x: p.x - (p.x - zoom.x) * g, y: p.y - (p.y - zoom.y) * g };
    put();
  };
  let last = { x: 0.5, y: 0.5 };
  const magnify = () => nearer(zoom.k > 1 ? 1 : 2.2, last);
  stage.addEventListener("wheel", (e) => {
    if (zoom.k === 1 && !e.ctrlKey) return; // the page keeps scrolling over the picture until it is zoomed
    e.preventDefault();
    nearer(zoom.k * (e.deltaY < 0 ? 1.18 : 1 / 1.18), at(e));
  }, { passive: false });
  let drag = null;
  sheet.addEventListener("pointerdown", (e) => {
    if (pad.on || zoom.k === 1 || e.button) return;
    drag = { ...at(e), zx: zoom.x, zy: zoom.y, moved: false };
    sheet.setPointerCapture(e.pointerId);
  });
  sheet.addEventListener("pointermove", (e) => {
    last = at(e);
    if (!drag) return;
    const p = at(e);
    drag.moved ||= Math.hypot(p.x - drag.x, p.y - drag.y) > 0.008;
    zoom.x = drag.zx + p.x - drag.x;
    zoom.y = drag.zy + p.y - drag.y;
    put();
  });
  let tap = 0;
  sheet.addEventListener("click", (e) => {
    const moved = drag?.moved;
    drag = null;
    if (pad.on || moved) return;
    // On a phone, two quick taps on a side: eight seconds back or forth, as everywhere else.
    const side = at(e).x, quick = e.timeStamp - tap < 320;
    tap = e.timeStamp;
    if (matchMedia("(pointer: coarse)").matches && quick && (side < 0.35 || side > 0.65)) {
      move(side < 0.5 ? -8 : 8);
      if (v.paused) v.play().catch(() => {});
      return;
    }
    toggle();
  });
  sheet.addEventListener("dblclick", () => !pad.on && !matchMedia("(pointer: coarse)").matches && whole());

  // ---- the line: where, and what is there
  range.addEventListener("input", () => place(from() + (range.value / 1000) * (to() - from()), !v.paused && !run) && leave());
  line.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const r = line.getBoundingClientRect(), p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), s = from() + p * (to() - from());
    look(s, p);
  });
  line.addEventListener("pointerleave", () => (peek.hidden = true));
  /** The picture at that time, over the line. */
  function look(s, p = toShare(s)) {
    if (!clip) return;
    peek.hidden = false;
    peek.style.left = `clamp(104px, ${p * 100}%, calc(100% - 104px))`;
    peek.lastChild.textContent = fmtDuration(Math.max(0, s));
    const at = fileTime(segs, s);
    if (at !== null) thumbs.now(`/api/videos/${clip.id}`, at, small);
  }

  // ---- sound, full screen, what is said on the picture
  const hush = () => (v.muted = !v.muted);
  loud.addEventListener("input", () => {
    v.volume = Number(loud.value);
    v.muted = !v.volume;
  });
  const whole = () => {
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
    else v.webkitEnterFullscreen?.();
  };
  let hush2 = 0;
  function tell(text, ms = 1300) {
    clearTimeout(hush2);
    said.textContent = text;
    said.hidden = false;
    if (ms) hush2 = setTimeout(() => (said.hidden = true), ms);
  }
  /** On the full screen, the bar leaves with the pointer. */
  function awake() {
    clearTimeout(quiet);
    stage.classList.remove("still");
    if (!v.paused && document.fullscreenElement === stage) quiet = setTimeout(() => stage.classList.add("still"), 2600);
  }
  stage.addEventListener("pointermove", awake);

  // ---- drawing, a picture to paste, a note
  function write(on, note = null) {
    if (!onNote) return;
    pad.set(on, note?.draw);
    pen.setAttribute("aria-pressed", String(on));
    stage.classList.toggle("drawing", on);
    noteBox.hidden = !on;
    if (!on) return;
    v.pause();
    if (document.fullscreenElement) document.exitFullscreen();
    const s = note?.t ?? Math.min(Math.max(0, now()), clip.len), text = h("input", { class: "input", maxlength: "240", value: note?.text ?? "", placeholder: t("film.notePh"), "aria-label": t("film.note") });
    const save = h("button", { type: "submit", class: "btn-small primary" }, t("film.noteSave"));
    mount(noteBox, pad.tools(), h("form", { onSubmit: async (e) => {
      e.preventDefault();
      const draw = pad.strokes();
      if (!text.value.trim() && !draw.length) return text.focus();
      save.disabled = true;
      await onNote({ t: Math.round(s * 10) / 10, text: text.value.trim(), draw }, note);
      write(false);
    } }, h("b", { class: "num" }, fmtDuration(s)), noteFor?.(note), text, save, h("button", { type: "button", class: "btn-small", onClick: () => shoot() }, t("film.k.photo")), h("button", { type: "button", class: "btn-small", onClick: () => write(false) }, t("common.cancel"))));
    text.focus({ preventScroll: true });
  }
  /** What is on the picture, drawing included, ready to be pasted in a message. */
  async function shoot() {
    if (!v.videoWidth) return;
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    g.setTransform(zoom.k, 0, 0, zoom.k, zoom.x * c.width, zoom.y * c.height);
    g.drawImage(v, 0, 0, c.width, c.height);
    paint(g, pad.strokes(), c.width, c.height, el);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      tell(t("film.photoDone"), 2600);
    } catch {
      const a = h("a", { href: URL.createObjectURL(blob), download: `SPLATS ${fmtDuration(Math.max(0, now())).replace(":", "-")}.png` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
  }

  // ---- the keys
  const KEYS = {
    " ": () => toggle(), k: () => toggle(), arrowleft: (e) => move(e.shiftKey ? -1 : -5), arrowright: (e) => move(e.shiftKey ? 1 : 5), j: () => move(-10), l: () => move(10),
    ",": () => step(-1), ";": () => step(1), ".": () => step(1), n: () => hop(1), p: () => hop(-1), r: () => again(), z: () => magnify(), d: () => onNote && write(!pad.on), c: () => shoot(),
    m: () => hush(), i: () => document.pictureInPictureEnabled && (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(() => {}), f: () => whole(),
    "<": () => pace(SPEEDS[Math.max(0, SPEEDS.indexOf(v.playbackRate) - 1)]), ">": () => pace(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(v.playbackRate) + 1)]),
    "?": () => (help.hidden = !help.hidden), home: () => go(0, !v.paused), escape: () => pad.on && write(false),
  };
  mount(help, h("strong", {}, t("film.k.keys")), h("dl", {}, [[t("film.k.space"), "play"], ["← →", "five"], ["⇧ ← →", "one"], [", ;", "frames"], ["P N", "moments"], ["R", "loop"], ["< >", "speed"], ["Z", "zoom"], onNote ? ["D", "draw"] : null, ["C", "photo"], ["M", "mute"], ["F", "full"]]
    .filter(Boolean).map(([k, name]) => [h("dt", { class: "num" }, k), h("dd", {}, t(`film.k.${name}`))])));
  const keys = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const field = e.target.closest("input:not([type='range']), textarea, select"), key = e.key.toLowerCase();
    if (field && key !== "escape") return;
    if ((key === " " || key === "enter") && e.target.closest("button")) return;
    if (!KEYS[key] || (key === "escape" && !pad.on)) return;
    e.preventDefault();
    e.stopPropagation();
    KEYS[key](e);
  };
  el.addEventListener("keydown", keys);
  // A button pressed with the mouse gives the keys back to the player.
  el.addEventListener("click", (e) => e.detail > 0 && !e.target.closest(".vp-note") && el.focus({ preventScroll: true }));

  pace(1);
  said.hidden = true;
  Object.assign(el, {
    /** The keys work from everything around the player as well: its list, its line. */
    keysFrom: (around) => around.addEventListener("keydown", keys),
    load, go, run: start, side,
    /** The place in its file of a time of the match, for a picture of it. */
    fileTime: (c, s) => fileTime(segsOf(c), s), now, mark, look, leave, thumbs, write,
    clip: () => clip, paused: () => v.paused, running: () => !!run?.list, pause: () => v.pause(),
    stop() {
      cancelAnimationFrame(raf);
      thumbs.stop();
      side([]);
      v.pause();
      v.removeAttribute("src");
      v.load();
    },
  });
  return el;
}
