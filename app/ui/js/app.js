import { api } from "./api.js";
import { defaultLang, getLang, setLang, t } from "./i18n.js";
import { h, mount } from "./dom.js";
import { fmtTime } from "./format.js";
import { img, initials } from "./img.js";

const VIEWS = {
  welcome: () => import("./views/welcome.js"),
  home: () => import("./views/home.js"),
  xp: () => import("./views/xp.js"),
  maps: () => import("./views/maps.js"),
  history: () => import("./views/history.js"),
  match: () => import("./views/match.js"),
  rotations: () => import("./views/rotations.js"),
  sessions: () => import("./views/sessions.js"),
  session: () => import("./views/session.js"),
  settings: () => import("./views/settings.js"),
  profile: () => import("./views/profile.js"),
  player: () => import("./views/player.js"),
};
const NAV = ["home", "rotations", "sessions", "xp", "maps", "history"];

const root = document.getElementById("app");
const ctx = {
  api,
  status: null,
  group: sessionStorage.getItem("splats.group") || "x",
  setGroup(g) {
    ctx.group = g;
    try {
      sessionStorage.setItem("splats.group", g);
    } catch { /* storage unavailable */ }
  },
  weaponId: sessionStorage.getItem("splats.weapon") || null,
  setWeapon(id) {
    ctx.weaponId = id;
    try {
      if (id) sessionStorage.setItem("splats.weapon", id);
      else sessionStorage.removeItem("splats.weapon");
    } catch { /* storage unavailable */ }
  },
  navigate: (hash) => (location.hash = hash),
  async refreshStatus() {
    const prevAccount = ctx.status?.accountId;
    ctx.status = await api.get("/api/status");
    pollAlerts();
    if (prevAccount && prevAccount !== ctx.status.accountId) {
      ctx.weapons = null; // another account plays other weapons
      ctx.setWeapon(null);
    }
    renderChrome();
    return ctx.status;
  },
  setLang: async (l) => {
    await setLang(l);
    search = null; // rebuilt with the new placeholder
    route();
  },
};

export function ago(iso) {
  if (!iso) return t("time.never");
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return t("time.justNow");
  if (min < 60) return t("time.minutesAgo", { n: min });
  return t("time.hoursAgo", { n: Math.round(min / 60) });
}

const icon = {
  drop: (size = 20, color = "#D6F53D") =>
    h("svg", { width: size * 0.6, height: size, viewBox: "0 0 12 20", "aria-hidden": "true" }, h("path", { d: "M6 0c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z", fill: color })),
  bell: () =>
    h("svg", { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2.2", "aria-hidden": "true" },
      h("path", { d: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" }), h("path", { d: "M10 21h4" })),
  sync: () =>
    h("svg", { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
      h("path", { d: "M20 11a8 8 0 0 0-14.3-4.9L4 8" }), h("path", { d: "M4 3v5h5" }), h("path", { d: "M4 13a8 8 0 0 0 14.3 4.9L20 16" }), h("path", { d: "M20 21v-5h-5" })),
  check: () =>
    h("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true" }, h("path", { d: "M3 8.5l3 3 7-7", fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-linecap": "round" })),
  chevron: () =>
    h("svg", { width: 14, height: 22, viewBox: "0 0 14 22", "aria-hidden": "true" },
      h("path", { d: "M3 2l9 9-9 9", fill: "none", stroke: "#D6F53D", "stroke-width": "3", "stroke-linecap": "round", "stroke-linejoin": "round" })),
};
ctx.icon = icon;

const shell = {
  header: h("div"),
  ticker: h("div"),
  banner: h("div"),
  main: h("main", { class: "page wrap", id: "main" }),
  footer: h("div"),
};

function syncDot(s) {
  const st = s?.sync?.state;
  if (st === "auth_broken" || st === "network_error") return "var(--danger)";
  if (st === "syncing") return "var(--led)";
  if (st === "paused") return "var(--dim)";
  return "var(--level)";
}

function syncLabel(s) {
  const sync = s?.sync;
  if (!sync) return t("status.idle");
  if (sync.state === "syncing") return t("status.syncing", { done: sync.progress?.done ?? 0, total: sync.progress?.total ?? "…" });
  if (sync.state === "auth_broken") return t("status.broken");
  if (sync.state === "network_error") return t("status.network");
  if (sync.state === "paused") return t("status.paused");
  return t("status.ok", { ago: ago(sync.lastSyncAt) });
}

// Player search: players met in stored matches.
function searchBox() {
  const input = h("input", { class: "search", type: "search", placeholder: t("header.searchPlaceholder"), "aria-label": t("header.searchPlaceholder"), autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-controls": "search-results" });
  const list = h("div", { class: "search-results", id: "search-results", role: "listbox", hidden: true });
  let timer = null, seq = 0, hits = [];
  const close = () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
  };
  const open = (id) => {
    close();
    input.value = "";
    ctx.navigate(`#/player/${encodeURIComponent(id)}`);
  };
  const show = (q) => {
    const items = hits.map((p) =>
      h("button", { type: "button", class: "search-hit", role: "option", onClick: () => open(p.id) },
        h("span", { class: "hit-name" }, h("strong", {}, p.name), h("span", { class: "dim" }, p.nameId ? ` #${p.nameId}` : "")),
        h("span", { class: "hit-meta num" }, t("search.meta", { n: p.encounters, w: p.with, a: p.against }))));
    mount(list, items.length ? items : h("p", { class: "muted search-empty" }, t("search.none", { q })));
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) return close();
    timer = setTimeout(async () => {
      const mine = ++seq;
      try {
        const r = await api.get(`/api/players?q=${encodeURIComponent(q)}`);
        if (mine !== seq) return;
        hits = r;
        show(q);
      } catch { /* engine busy: next keystroke retries */ }
    }, 200);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    if (e.key === "Enter" && hits[0] && !list.hidden) open(hits[0].id);
  });
  input.addEventListener("blur", () => setTimeout(close, 150));
  return h("div", { class: "search-box" }, input, list);
}

// Green while the player is in a Splatoon session: a match ended less than 15 minutes ago
// (SplatNet has no live presence; Switch Online presence would need its encrypted API every minute).
const PLAYING_MIN = 15;
function presenceLed(acc) {
  const end = acc.lastMatchEnd ? Date.parse(acc.lastMatchEnd) : NaN;
  const ago = Number.isNaN(end) ? null : Math.max(0, Math.round((Date.now() - end) / 60000));
  const on = ago != null && ago < PLAYING_MIN;
  const label = on ? t("presence.playing", { min: ago }) : ago == null ? t("presence.never") : t("presence.idle");
  return h("span", { class: `presence-led${on ? " on" : ""}`, title: label, role: "img", "aria-label": label });
}

function accountMenu(acc) {
  const menu = h("div", { class: "menu", role: "menu", hidden: true });
  const button = h("button", { type: "button", class: "player", "aria-haspopup": "menu", "aria-expanded": "false", title: t("account.menu") },
    presenceLed(acc),
    h("span", { class: "avatar", "aria-hidden": "true" }, img(acc.icon, "", initials(acc.name))),
    h("span", { class: "who" }, h("strong", {}, acc.name), h("span", {}, acc.nameId ? `#${acc.nameId}` : "")));
  const close = () => {
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", outside, true);
  };
  const outside = (e) => {
    if (!menu.contains(e.target) && !button.contains(e.target)) close();
  };
  const item = (label, onClick, extra = {}) => h("button", { type: "button", role: "menuitem", class: "menu-item", onClick, ...extra }, label);
  button.addEventListener("click", async () => {
    if (!menu.hidden) return close();
    let accounts = [];
    try {
      accounts = await api.get("/api/accounts");
    } catch { /* show the menu anyway */ }
    const switchTo = async (id) => {
      close();
      await api.post("/api/accounts/active", { id });
      await ctx.refreshStatus();
      route();
    };
    mount(menu,
      item(t("account.profile"), () => {
        close();
        ctx.navigate("#/profile");
      }),
      item(t("account.settings"), () => {
        close();
        ctx.navigate("#/settings");
      }),
      h("div", { class: "menu-sep", role: "separator" }),
      h("p", { class: "menu-label" }, t("account.accounts")),
      accounts.map((a) =>
        item(
          [h("span", { class: "menu-check" }, a.active ? icon.check() : null), `${a.name || t("account.unnamed")}${a.nameId ? ` #${a.nameId}` : ""}`,
            a.loggedIn ? null : h("span", { class: "dim" }, ` · ${t("account.loggedOut")}`)],
          () => (a.active ? close() : switchTo(a.id)),
          { "aria-checked": a.active ? "true" : "false", role: "menuitemradio" },
        )),
      item(t("account.add"), () => {
        close();
        ctx.navigate("#/welcome/add");
      }),
      h("div", { class: "menu-sep", role: "separator" }),
      item(t("account.logout"), async () => {
        close();
        if (!window.confirm(t("account.logoutConfirm", { name: acc.name }))) return;
        await api.post("/api/accounts/logout", { id: ctx.status.accountId });
        await ctx.refreshStatus();
        route();
      }, { class: "menu-item danger" }));
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    document.addEventListener("click", outside, true);
  });
  return h("div", { class: "account" }, button, menu);
}

// Alerts the engine sent (stop-loss, rotations) also show in the page while it is open.
let lastAlertAt = null;
async function pollAlerts() {
  if (!ctx.status?.loggedIn) return;
  let alerts = [];
  try {
    alerts = await api.get("/api/alerts");
  } catch {
    return;
  }
  const fresh = lastAlertAt == null ? [] : alerts.filter((a) => a.at > lastAlertAt);
  if (alerts[0]) lastAlertAt = alerts[0].at > (lastAlertAt ?? "") ? alerts[0].at : lastAlertAt;
  else lastAlertAt ??= "";
  for (const a of fresh.reverse()) toast(a.title, a.body);
}

function toast(title, body) {
  let box = document.getElementById("toasts");
  if (!box) {
    box = h("div", { id: "toasts", class: "toasts", role: "status", "aria-live": "polite" });
    document.body.append(box);
  }
  const el = h("div", { class: "toast" }, h("strong", {}, title), body ? h("p", {}, body) : null,
    h("button", { type: "button", class: "toast-close", "aria-label": t("common.close"), onClick: () => el.remove() }, "×"));
  box.append(el);
  setTimeout(() => el.remove(), 15000);
}

let headerKey = null;
let search = null;
let resyncBtn = null;

function resyncButton() {
  const s = ctx.status;
  const syncing = s?.sync?.state === "syncing";
  const btn = h("button", {
    class: ["iconbtn", "resync", syncing ? "spin" : null], type: "button", title: `${t("header.resync")} · ${syncLabel(s)}`,
    "aria-label": `${t("header.resync")} : ${syncLabel(s)}`, disabled: syncing,
    onClick: () => api.post("/api/sync").then(() => setTimeout(() => ctx.refreshStatus(), 400)),
  }, icon.sync(), h("span", { class: "dot", style: { background: syncDot(s) } }));
  return btn;
}

// The header is rebuilt only when the page or the account changes, so a status refresh (every 10 s)
// never wipes what the player is typing in the search box or an open menu; it only updates the sync button.
function renderHeader(current) {
  const s = ctx.status;
  const acc = s?.account;
  const key = JSON.stringify([current, acc, s?.accountId, s?.demo, getLang()]);
  if (key === headerKey && resyncBtn?.isConnected) {
    const next = resyncButton();
    resyncBtn.replaceWith(next);
    resyncBtn = next;
    return;
  }
  headerKey = key;
  search ??= searchBox();
  resyncBtn = resyncButton();
  mount(shell.header,
    h("header", { class: "topbar" },
      h("div", { class: "wrap" },
        h("a", { class: "logo", href: "#/home", "aria-label": "SPLATS" }, "SPLATS", icon.drop(20)),
        s?.demo ? h("span", { class: "badge" }, t("app.demoBadge")) : null,
        h("nav", { class: "nav", "aria-label": t("nav.main") },
          NAV.map((v) => h("a", { href: `#/${v}`, "aria-current": v === current ? "page" : null }, t(`nav.${v}`)))),
        search,
        resyncBtn,
        acc ? accountMenu(acc) : null)));
}

let tickerTimer = null;
async function renderTicker() {
  const s = ctx.status;
  const parts = [];
  try {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const today = await api.get(`/api/matches?from=${encodeURIComponent(midnight.toISOString())}&limit=500`);
    const w = today.items.filter((m) => m.outcome === "win").length, l = today.items.filter((m) => m.outcome === "loss").length;
    if (w + l > 0) parts.push(t("ticker.session", { w, l }));
  } catch { /* not logged in yet */ }
  try {
    const sch = await api.get("/api/schedules");
    const x = sch.current.find((r) => r.mode === "x");
    if (x) parts.push(t("ticker.rotationX", { rule: t(`rules.${x.rule}`).toUpperCase(), stages: x.stages.map((st) => st.name.toUpperCase()).join(" / ") }));
    const n = sch.nextX?.[0];
    if (n) parts.push(t("ticker.next", { time: fmtTime(n.start, getLang()), rule: t(`rules.${n.rule}`).toUpperCase() }));
    if (!x && !n) parts.push(t("ticker.noRotation"));
  } catch {
    parts.push(t("ticker.noRotation"));
  }
  const broken = s?.sync?.state === "auth_broken";
  parts.push(broken ? t("ticker.connBroken") : t("ticker.connOk"));
  parts.push(t("ticker.lastSync", { ago: ago(s?.sync?.lastSyncAt).toUpperCase() }));
  const text = parts.join(" — ") + " —";
  mount(shell.ticker,
    h("div", { class: "ticker", role: "status", "aria-label": text },
      h("div", { class: "ticker-track", "aria-hidden": "true" }, h("span", {}, text), h("span", {}, text))));
}

function renderBanner() {
  const st = ctx.status?.sync?.state;
  if (st === "auth_broken") {
    mount(shell.banner, h("div", { class: "banner", role: "alert" },
      h("div", { class: "wrap" }, h("span", {}, t("status.brokenBanner")),
        h("a", { class: "btn-small", href: "#/welcome", style: { display: "inline-flex", alignItems: "center", color: "#fff" } }, t("status.reconnect")))));
  } else if (st === "network_error") {
    mount(shell.banner, h("div", { class: "banner warn", role: "status" }, h("div", { class: "wrap" }, h("span", {}, t("status.networkBanner")))));
  } else mount(shell.banner);
}

function renderFooter() {
  mount(shell.footer, h("footer", { class: "footer" },
    h("div", { class: "wrap" },
      h("span", {}, `${t("app.notAffiliated")} · ${t("app.version", { v: ctx.status?.version ?? "" })} · `,
        h("a", { href: "/api/diagnostics", download: "SPLATS-diagnostic.zip" }, t("app.diagnostics"))),
      h("a", { class: "go", href: "https://lp1.nso.nintendo.net/", target: "_blank", rel: "noopener" }, icon.chevron(), t("app.goSplatnet")))));
}

let currentView = "home";
function renderChrome() {
  if (currentView === "welcome") return;
  renderHeader(currentView);
  renderBanner();
  renderFooter();
}

let cleanup = null;
async function route() {
  const [, name = "home", arg] = location.hash.match(/^#\/(\w+)\/?([^/]*)?/) ?? [];
  let view = VIEWS[name] ? name : "home";
  if (!ctx.status) await ctx.refreshStatus();
  if (!ctx.status.loggedIn && view !== "welcome") view = "welcome";
  currentView = view;
  if (typeof cleanup === "function") cleanup();
  cleanup = null;
  const mod = await VIEWS[view]();
  if (view === "welcome") {
    mount(root, shell.main);
    shell.main.className = "";
    cleanup = await mod.render(shell.main, ctx, arg);
    return;
  }
  shell.main.className = "page wrap";
  mount(root, shell.header, shell.ticker, shell.banner, shell.main, shell.footer);
  renderChrome();
  renderTicker();
  mount(shell.main, h("p", { class: "muted" }, t("common.loading")));
  try {
    cleanup = await mod.render(shell.main, ctx, arg ? decodeURIComponent(arg) : undefined);
  } catch (e) {
    mount(shell.main, h("p", { class: "error" }, t("common.error", { msg: e.message })), h("button", { class: "btn-small", onClick: route }, t("common.retry")));
  }
  window.scrollTo(0, 0);
}

async function start() {
  let lang = defaultLang();
  try {
    const s = await api.get("/api/status");
    ctx.status = s;
    if (s.settings?.lang && localStorage.getItem("splats.langChosen")) lang = s.settings.lang;
  } catch { /* engine starting */ }
  await setLang(lang);
  window.addEventListener("hashchange", route);
  await route();
  setInterval(async () => {
    const prev = ctx.status?.sync?.lastSyncAt;
    await ctx.refreshStatus().catch(() => {});
    if (ctx.status?.sync?.lastSyncAt !== prev && currentView !== "welcome") ctx.onNewData?.();
  }, 10_000);
  clearInterval(tickerTimer);
  tickerTimer = setInterval(() => currentView !== "welcome" && renderTicker(), 60_000);
}

start();
