// The hands of SPLATS's assistant (1.9.2): what it is asked aloud or in writing is done here, in the open window, as a mouse
// would: go to a page, choose a filter, press a button by its name or its number, scroll, search, read what is on screen.
// Served from the downloaded pack (/api/micro/pilot.js): nothing of it is in SPLATS while the assistant is not installed.
import { blocks, buttons, clean, flat } from "./read.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => [...root.querySelectorAll(s)];
const plain = (s) => clean(s).toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const main = () => $("main") ?? document.body;
/** What is on top of the page: the search, a dialog. */
const top = () => $$("[aria-modal=true]").filter((x) => x.getClientRects().length && !x.closest("[hidden]")).at(-1) ?? null;

/** Until the page has stopped changing. */
function settled(most = 4500, still = 180) {
  return new Promise((ok) => {
    let timer = 0;
    const end = () => (clearTimeout(timer), clearTimeout(late), seen.disconnect(), ok());
    const seen = new MutationObserver(() => (clearTimeout(timer), timer = setTimeout(end, still)));
    const late = setTimeout(end, most);
    seen.observe(document.body, { childList: true, subtree: true, characterData: true });
    timer = setTimeout(end, still * 1.5);
  });
}
const shown = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 3 && r.height > 3 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(el).visibility !== "hidden";
};
/** A short light on what has been pressed: the player sees what their voice did. */
function flash(el) {
  el.scrollIntoView?.({ block: "nearest" });
  el.animate?.([{ outline: "3px solid var(--win, #D6F53D)", outlineOffset: "2px" }, { outline: "3px solid transparent", outlineOffset: "6px" }], { duration: 650 });
}
async function press(el) {
  flash(el);
  el.click();
  await settled();
}

// ------------------------------------------------------------------ going somewhere

const TABS = ".mx-tab,.ach-seg > *,[role=tab]";
async function go(page, env) {
  const [path, anchor] = page.split("#"), hash = `#/${path}`;
  if (location.hash === hash) await env.reload();
  else location.hash = hash;
  await settled(6000);
  if (anchor) {
    const name = plain(env.t(`${path.split("/")[0]}.${anchor}`)), at = $$("h1,h2,h3", main()).find((x) => plain(flat(x)) === name) ?? $(`#${CSS.escape(anchor)}`);
    at?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
}
async function tab(name) {
  const b = $$(TABS, main()).find((x) => plain(flat(x)) === plain(name));
  if (b && b.getAttribute("aria-pressed") !== "true" && b.getAttribute("aria-current") !== "page") await press(b);
  return !!b;
}

// ------------------------------------------------------------------ the filters

const chip = async (k) => {
  const b = $(`.fbar [data-k="${CSS.escape(k)}"]`, main());
  if (b && b.localName === "button" && b.getAttribute("aria-pressed") !== "true") await press(b);
  return !!b;
};
/** `all`: what is open again ("seasons", "weapons", "modes"). False: this page has none of it. */
async function filter(f, all, env) {
  if (!$(".fbar", main())) {
    // A page with its own choice of mode (Match X, a set): the button that bears its name.
    const names = f.rule ? [`rules.${f.rule}`, `rulesShort.${f.rule}`].map((k) => plain(env.t(k))) : [], b = $$("button[aria-pressed],[role=tab],a[aria-current]", main()).find((x) => names.includes(plain(flat(x))));
    if (b && b.getAttribute("aria-pressed") !== "true") await press(b);
    return !!b;
  }
  const { ctx } = env, before = JSON.stringify([ctx.season, ctx.weaponId]);
  let done = false;
  if (all.includes("modes")) done = await chip("all") || done, await chip("r-all");
  if (all.includes("seasons")) ctx.season = "all", ctx.patch = "", done = true;
  if (all.includes("weapons")) ctx.setWeapon(null), done = true;
  if (f.season) ctx.season = f.season, done = true;
  if (f.weaponId) ctx.setWeapon(f.weaponId), done = true;
  if (JSON.stringify([ctx.season, ctx.weaponId]) !== before) await env.reload(), await settled();
  if (f.group) done = await chip(f.group) || done;
  if (f.sub) done = await chip(f.sub) || done;
  if (f.rule) {
    // Turf War has no rule to choose: every mode, then the rule.
    if (!await chip(`r-${f.rule}`)) await chip("all"), done = await chip(`r-${f.rule}`) || done;
    else done = true;
  }
  return done;
}
const scope = () => clean(flat($(".fbar-line", main()) ?? { childNodes: [], localName: "i", classList: { contains: () => false }, getAttribute: () => null }));

// ------------------------------------------------------------------ pressing something

/** The buttons that can be pressed now: those of the dialog on top, else the page's and the menu's. */
const pressable = () => buttons(top() ?? document.body);
/** The one whose name is closest to what was said. */
function closest(name) {
  const q = plain(name), words = q.split(" ").filter((w) => w.length > 2);
  if (!q) return null;
  let best = null, score = 0;
  for (const [label, el] of pressable()) {
    const l = plain(label);
    if (!l || !el.getClientRects().length) continue;
    const same = words.filter((w) => l.split(" ").some((x) => x === w || (w.length > 4 && (x.startsWith(w.slice(0, -1)) || w.startsWith(x) && x.length > 4)))).length;
    const s = l === q ? 3 : l.startsWith(q) || q.startsWith(l) && l.length > 3 ? 2 : words.length && same === words.length ? 1.5 : same / Math.max(words.length, l.split(" ").length);
    // Of two alike, the one on screen.
    const v = s + (shown(el) ? 0.05 : 0);
    if (v > score) score = v, best = el;
  }
  return score >= 0.5 ? best : null;
}

let labels = null;
function hideNumbers() {
  labels?.box.remove();
  labels = null;
}
/** A number on everything that can be pressed, on screen. */
function numbers() {
  hideNumbers();
  const box = document.createElement("div"), list = [];
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:99999;font:700 13px/1 system-ui,sans-serif";
  for (const el of $$("button,a[href],summary,[role=button],[role=option],select,input:not([type=hidden]),tr.clickable", top() ?? document)) {
    if (el.disabled || !shown(el) || list.length > 98) continue;
    const r = el.getBoundingClientRect(), n = document.createElement("span");
    // Something else is over it.
    const over = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
    if (over && !el.contains(over) && !over.contains(el)) continue;
    list.push(el);
    n.textContent = String(list.length);
    n.style.cssText = `position:absolute;left:${Math.max(2, Math.round(r.left) - 6)}px;top:${Math.max(2, Math.round(r.top) - 6)}px;padding:4px 6px;border-radius:7px;background:#D6F53D;color:#111;box-shadow:0 0 0 2px #0009`;
    box.append(n);
  }
  document.body.append(box);
  labels = { box, list };
  addEventListener("scroll", hideNumbers, { once: true, capture: true });
  setTimeout(() => labels?.box === box && hideNumbers(), 45_000);
  return list.length;
}

// ------------------------------------------------------------------ the search

const results = () => $$(".pal .pal-item:not([data-group=ask])");
const nameOf = (item) => clean($("strong", item)?.textContent ?? flat(item));
async function search(q, env) {
  if (!$(".pal")) await env.openSearch();
  await settled(1500, 90);
  const input = $(".pal-q");
  if (!input) return null;
  input.value = q;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  // The players come from the engine a moment later.
  await wait(420);
  await settled(1500, 120);
  return results();
}

// ------------------------------------------------------------------ the size of the page

const ZOOM = "splats.zoom", STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6];
const zoomNow = () => Number(document.documentElement.style.zoom || 1);
function zoom(by) {
  const i = STEPS.findIndex((x) => Math.abs(x - zoomNow()) < 0.03), z = STEPS[Math.max(0, Math.min(STEPS.length - 1, (i < 0 ? 2 : i) + by))], same = z === zoomNow();
  document.documentElement.style.zoom = z === 1 ? "" : String(z);
  try {
    localStorage.setItem(ZOOM, String(z));
  } catch { /* storage unavailable */ }
  return !same;
}

const scroller = () => {
  const box = top();
  return box ? [box, ...$$("*", box)].find((x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY)) ?? box : document.scrollingElement;
};
const roll = (y, whole) => (scroller()[whole ? "scrollTo" : "scrollBy"]({ top: y, behavior: "smooth" }), { ok: true });
const turn = async (key, env) => {
  const name = plain(env.t(key)), b = [...pressable()].find(([l, el]) => plain(l) === name && !el.disabled && el.getClientRects().length)?.[1];
  if (!b) return { ok: false };
  await press(b);
  return { ok: true };
};

/** The orders; each one answers what it did. `env`: what only the window's shell can do (app.js). */
const DO = {
  async open(o, env) {
    while (top()) if (!close()) break;
    await go(o.page, env);
    if (o.tab) await tab(o.tab);
    const kept = !o.filter || await filter(o.filter, [], env);
    return { ok: true, page: location.hash.slice(2), unfiltered: !kept };
  },
  async filter(o, env) {
    return { ok: await filter(o.filter ?? {}, o.all ?? [], env), what: scope() };
  },
  async clear(_o, env) {
    return { ok: await filter({}, ["modes", "seasons", "weapons"], env) };
  },
  async click(o) {
    const el = closest(o.name) ?? (o.free ? closest(o.free) : null);
    if (!el) return { ok: false };
    await press(el);
    return { ok: true, name: clean(flat(el)) };
  },
  async number(o) {
    const el = labels?.list[o.nth - 1];
    hideNumbers();
    if (!el?.isConnected) return { ok: false };
    if (el.matches("input,select")) el.focus();
    else await press(el);
    return { ok: true };
  },
  numbers: () => ({ ok: numbers() > 0 }),
  nonumbers: () => (hideNumbers(), { ok: true }),
  down: () => roll(scroller().clientHeight * 0.75),
  up: () => roll(-scroller().clientHeight * 0.75),
  top: () => roll(0, true),
  bottom: () => roll(1e7, true),
  back: async () => (history.back(), await settled(), { ok: true }),
  forward: async () => (history.forward(), await settled(), { ok: true }),
  next: (_o, env) => turn("common.next", env),
  prev: (_o, env) => turn("common.prev", env),
  close: () => ({ ok: close() }),
  reload: async (_o, env) => (await env.reload(), await settled(), { ok: true }),
  settings: async (_o, env) => (await env.settings(), await settled(), { ok: true }),
  bigger: () => ({ ok: zoom(1) }),
  smaller: () => ({ ok: zoom(-1) }),
  read() {
    const of = (root) => blocks(root).map(({ title, lines }) => ({ title, lines })), over = top() ? of(top()) : [];
    return { ok: true, page: location.hash.slice(2), blocks: over.length ? over : of(main()) };
  },
  async search(o, env) {
    const l = await search(o.q ?? "", env);
    return l ? { ok: true, total: o.q ? l.length : 0, items: l.slice(0, 5).map(nameOf) } : { ok: false };
  },
  async pick(o) {
    const el = results()[o.nth - 1], name = el && nameOf(el);
    if (!el) return { ok: false };
    await press(el);
    return { ok: true, name };
  },
  copy: async (o) => ({ ok: await navigator.clipboard.writeText(o.text).then(() => true, () => false) }),
  voice: (_o, env) => env.nextVoice(),
  dictated: (o) => (dispatchEvent(new CustomEvent("splats:dictated", { detail: o.text })), { ok: true }),
  ping: () => ({ ok: true }),
};
/** Closes what is on top of the page. */
function close() {
  const box = top();
  if (!box) return false;
  const b = [...box.querySelectorAll("button")].find((x) => /esc|close|fermer/i.test(`${x.className} ${x.getAttribute("aria-label") ?? ""}`));
  if (b) b.click();
  else (box.contains(document.activeElement) ? document.activeElement : box).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  return true;
}

/** What is done in the page itself: the search, still open after a question, gives it its place back. */
const IN_PAGE = ["filter", "clear", "down", "up", "top", "bottom", "back", "forward", "next", "prev", "reload", "read"];
export async function obey(o, env) {
  if (IN_PAGE.includes(o.do) && $(".pal")) close();
  // The numbers were those of what was on screen.
  if (!["number", "numbers", "ping", "settings"].includes(o.do)) hideNumbers();
  const f = DO[o.do];
  return f ? await f(o, env) : { ok: false };
}
