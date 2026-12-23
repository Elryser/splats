// Playing without the sound (1.9.2): SPLATS's sentences written large at the bottom of the window (and in a small window that
// stays above the others, when the player opens it), and a coloured light around the page for each alert. The light rises and
// falls once: nothing here blinks.
import { t } from "./i18n.js";

const SIZES = { 1: 24, 2: 32, 3: 44 }, PAGE = 150;
/** What an alert is about, by its key: its colour, and how the phone vibrates. */
const KINDS = [
  [/^stoploss:/, "loss", [500, 150, 500]], [/^(ach|defi|season|prono|goal):/, "gold", [120, 80, 120, 80, 240]], [/^pause:/, "win", [250, 120, 250]], [/^rot/, "mint", [200]], [/./, "plain", [200, 100, 200]],
];
export const kindOf = (key) => KINDS.find(([re]) => re.test(key)).slice(1);

let box = null, timer = 0, queue = [], pip = null;
/** Sentences are cut where they end, never more than two lines at once. */
export function pagesOf(text, most = PAGE) {
  const out = [];
  for (const s of text.match(/[^.!?…。！？]+[.!?…。！？]*["»)]*\s*/g) ?? [text]) {
    const last = out.at(-1);
    if (last && (last + s).length <= most) out[out.length - 1] = last + s;
    else out.push(s);
  }
  return out.map((x) => x.trim()).filter(Boolean);
}
/** Long enough to be read: about fifteen letters a second, two seconds at least. */
export const readingTime = (text) => 1600 + text.length * 68;

const place = (doc) => {
  const el = doc.createElement("div");
  el.className = "cap";
  el.setAttribute("role", "status");
  doc.body.append(el);
  return el;
};
function next(size) {
  clearTimeout(timer);
  const text = queue.shift();
  // What pops up at the bottom of the page (alerts, achievements) goes above the subtitles.
  const room = (px) => document.documentElement.style.setProperty("--cap", `${px}px`);
  if (!text) {
    for (const el of [box, pip?.el]) el?.classList.remove("on");
    return room(0);
  }
  box ??= place(document);
  for (const el of [box, pip?.el].filter(Boolean)) {
    el.style.fontSize = `${SIZES[size] ?? 32}px`;
    el.textContent = text;
    el.classList.add("on");
  }
  room(box.offsetHeight + 24);
  timer = setTimeout(() => next(size), readingTime(text));
}
/** Writes what is said; a new answer takes the place of the last one. */
export function caption(text, size = 2) {
  queue = pagesOf(text);
  next(size);
}
export const hush = () => (queue = [], next());

/** A light around the page and, with a title, what it is about. */
export function flash(kind, title, body, size = 2) {
  for (const doc of [document, pip?.win.document].filter(Boolean)) {
    doc.querySelector(".glow")?.remove();
    const el = doc.createElement("div");
    el.className = `glow glow-${kind}`;
    el.setAttribute("aria-hidden", "true");
    doc.body.append(el);
    setTimeout(() => el.remove(), 4200);
  }
  if (title) caption([title, body].filter(Boolean).join(" · "), size);
}

/** The subtitles in a small window above all the others (Edge and Chrome); it needs a click. False: this browser has none. */
export async function floatCaptions(size = 2) {
  if (!globalThis.documentPictureInPicture) return false;
  const win = await documentPictureInPicture.requestWindow({ width: 760, height: 190 });
  for (const s of document.querySelectorAll('link[rel="stylesheet"],style')) win.document.head.append(s.cloneNode(true));
  win.document.documentElement.dataset.theme = document.documentElement.dataset.theme ?? "";
  win.document.body.className = "cap-float";
  win.document.title = "SPLATS";
  pip = { win, el: place(win.document) };
  win.addEventListener("pagehide", () => (pip = null));
  caption(t("access.floatReady"), size);
  return true;
}
export const canFloat = () => !!globalThis.documentPictureInPicture;

/** What SPLATS says: written, with a light when it is an alarm; the phone vibrates. */
export function tellSaid({ text, light }, access) {
  if (!access) return;
  if (access.captions) caption(text, access.size);
  if (light && access.flash) flash(light, null, null);
  if (access.vibrate) navigator.vibrate?.(light ? [250, 120, 250] : [120, 60, 120]);
}
/** What to do with alerts that have just come in: a light here, a vibration on the phone. */
export function tellAlerts(list, access) {
  if (!list.length || !access) return;
  const [kind, beat] = kindOf(list[0].key);
  if (access.flash) flash(kind, list[0].title, list[0].body, access.size);
  if (access.vibrate) navigator.vibrate?.(beat);
}
