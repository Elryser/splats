import { api } from "./api.js";
import { defaultLang, getLang, setLang, t } from "./i18n.js";
import { h, mount } from "./dom.js";
import { fmtTime } from "./format.js";

const VIEWS = {
  welcome: () => import("./views/welcome.js"),
  home: () => import("./views/home.js"),
  xp: () => import("./views/xp.js"),
  maps: () => import("./views/maps.js"),
  history: () => import("./views/history.js"),
  match: () => import("./views/match.js"),
};
const NAV = ["home", "xp", "maps", "history"];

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
  navigate: (hash) => (location.hash = hash),
  async refreshStatus() {
    ctx.status = await api.get("/api/status");
    renderChrome();
    return ctx.status;
  },
  setLang: async (l) => {
    await setLang(l);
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

function renderHeader(current) {
  const s = ctx.status;
  const acc = s?.account;
  mount(shell.header,
    h("header", { class: "topbar" },
      h("div", { class: "wrap" },
        h("a", { class: "logo", href: "#/home", "aria-label": "SPLATS" }, "SPLATS", icon.drop(20)),
        s?.demo ? h("span", { class: "badge" }, t("app.demoBadge")) : null,
        h("nav", { class: "nav", "aria-label": t("nav.main") },
          NAV.map((v) => h("a", { href: `#/${v}`, "aria-current": v === current ? "page" : null }, t(`nav.${v}`)))),
        h("input", { class: "search", type: "search", disabled: true, placeholder: t("header.searchPlaceholder"), "aria-label": t("header.searchPlaceholder"), title: t("header.searchSoon") }),
        h("button", { class: "iconbtn", type: "button", title: syncLabel(s), "aria-label": `${t("header.alerts")} : ${syncLabel(s)}`, onClick: () => api.post("/api/sync").then(() => ctx.refreshStatus()) },
          icon.bell(), h("span", { class: "dot", style: { background: syncDot(s) } })),
        acc
          ? h("div", { class: "player" },
            acc.level != null ? h("span", { class: "level num", title: t("header.level") }, acc.level) : null,
            h("span", { class: "avatar", "aria-hidden": "true" }, (acc.name || "?").slice(0, 1).toUpperCase()),
            h("span", { class: "who" }, h("strong", {}, acc.byname ? `${acc.name}` : acc.name), h("span", {}, acc.nameId ? `#${acc.nameId}` : "")))
          : null)));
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
