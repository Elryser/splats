// Builds SPLATS's own pages without a window and reads them (1.9.2), away from the engine's thread. It uses the very code of
// the pages (app/ui) and their data (the engine's address on this PC): what is read is what is shown. It only looks:
// nothing but GET leaves from here.
import { pretend } from "./dom.js";
import { blocks, buttons, clean, flat } from "./read.js";

let ready = null, pending = 0, ctx = null, ui = "", body = null;
const timers = new Set(), later = globalThis.setTimeout.bind(globalThis);
const wait = (ms) => new Promise((r) => later(r, ms));
const quiet = () => {
  for (const stop of timers) stop();
  timers.clear();
};
/** Until the page has everything it asked for. */
async function settled() {
  for (let still = 0, i = 0; still < 3 && i < 1500; i++) {
    await wait(4);
    still = pending ? 0 : still + 1;
  }
}

async function open({ base, uiUrl, lang }) {
  ui = uiUrl;
  body = pretend(base);
  // A page's own timers (a clock, a poll) end with it: here nobody closes the window. One that fails says nothing: what it
  // sent (a POST) went nowhere, so what it waits for is not there.
  const safe = (f) => async (...a) => {
    try {
      await f(...a);
    } catch { /* the page goes on */ }
  };
  for (const [set, clear] of [["setTimeout", "clearTimeout"], ["setInterval", "clearInterval"]]) {
    const start = globalThis[set].bind(globalThis), stop = globalThis[clear].bind(globalThis);
    Object.defineProperty(globalThis, set, { configurable: true, writable: true, value: (f, ...a) => {
      const id = start(typeof f === "function" ? safe(f) : f, ...a);
      timers.add(() => stop(id));
      return id;
    } });
  }
  const real = globalThis.fetch.bind(globalThis);
  Object.defineProperty(globalThis, "fetch", { configurable: true, writable: true, value: async (u, o) => {
    if ((o?.method ?? "GET") !== "GET") return new Response("null", { status: 200 });
    pending++;
    try {
      return await real(typeof u === "string" ? new URL(u, base) : u, o);
    } finally {
      pending--;
    }
  } });
  const [{ api }, i18n] = await Promise.all([import(`${ui}api.js`), import(`${ui}i18n.js`)]);
  await i18n.setLang(lang);
  ctx = {
    api, status: await api.get("/api/status"), group: "x", weaponId: null, season: null, patch: "", weapons: null, seasons: null,
    setGroup: (g) => (ctx.group = g), setWeapon: (id) => (ctx.weaponId = id), navigate: () => {}, refreshStatus: async () => {}, setLang: async () => {},
    // The way from a match to the next one, and back to where one came from (1.9.4): here nobody goes anywhere.
    swap: async () => {}, matchList: () => {}, origin: () => null, icon: new Proxy({}, { get: () => () => null }),
  };
}

const tabsOf = (root) => [...root.querySelectorAll(".mx-tab,.ach-seg > *")].filter((b) => b.localName === "button" || b.localName === "a");
/** `f`: { group, sub, rule, weaponId, season } as the filter bar has them. */
async function build(page, tab, f = {}) {
  const i = page.indexOf("/"), view = i < 0 ? page : page.slice(0, i), arg = i < 0 ? undefined : page.slice(i + 1), root = document.createElement("main");
  body.replaceChildren(root);
  ctx.weaponId = f.weaponId ?? null;
  ctx.season = f.season ?? null;
  ctx.patch = "";
  ctx.status = await ctx.api.get("/api/status");
  location.hash = `#/${page}`;
  const mod = await import(`${ui}views/${view}.js`), done = await mod.render(root, ctx, arg);
  await settled();
  const press = async (b) => {
    if (b.localName === "a" && b.href.startsWith("#/")) {
      location.hash = b.href;
      await mod.render(root, ctx, b.href.slice(2).split("/").slice(1).join("/") || undefined);
    } else b.click();
    await settled();
  };
  if (tab) {
    const b = tabsOf(root).find((x) => clean(flat(x)) === tab);
    if (b && b.getAttribute("aria-pressed") !== "true" && b.getAttribute("aria-current") !== "page") await press(b);
  }
  // The page keeps its filters from one time to the next: they are always set, those of the page when none is asked.
  const chip = async (k) => {
    const b = root.querySelector(`.fbar [data-k="${k}"]`);
    if (b && b.getAttribute("aria-pressed") !== "true") await press(b);
    return !!b;
  };
  if (root.querySelector(".fbar")) {
    await chip(f.group ?? "x");
    if (f.sub) await chip(f.sub);
    await chip(f.rule ? `r-${f.rule}` : "r-all");
  }
  return { root, press, leave: () => (typeof done === "function" && done(), quiet()) };
}
const plain = (root) => blocks(root).map(({ title, lines }) => ({ title, lines }));

const DO = {
  async read({ page, tab, filter }) {
    const p = await build(page, tab, filter), scope = p.root.querySelector(".fbar-line");
    const out = { blocks: plain(p.root), scope: scope ? clean(flat(scope)) : null };
    p.leave();
    return out;
  },
  /** One page and all its tabs: titles, the names of the lines, the buttons. */
  async tour({ page }) {
    // The day, week, month and season of a report are pages of their own.
    const p = await build(page), names = page.startsWith("week/") ? [] : tabsOf(p.root).map((b) => clean(flat(b))), out = [];
    const take = (tab) => out.push({ page, tab, blocks: plain(p.root), buttons: [...buttons(p.root).keys()] });
    take(names[0] ?? null);
    for (const name of names.slice(1)) {
      const b = tabsOf(p.root).find((x) => clean(flat(x)) === name);
      if (!b) continue;
      await p.press(b);
      take(name);
    }
    p.leave();
    return out;
  },
};
self.onmessage = async ({ data }) => {
  try {
    ready ??= open(data.open);
    await ready;
    self.postMessage({ n: data.n, ok: await DO[data.do](data) });
  } catch (e) {
    self.postMessage({ n: data.n, error: String(e?.stack ?? e) });
  }
};
// A page may leave something behind it that fails once it is gone: the reader goes on.
for (const what of ["unhandledrejection", "error"]) self.addEventListener(what, (e) => e.preventDefault());
