import { api } from "./api.js";
import { defaultLang, getLang, nameNewRule, setLang, t } from "./i18n.js";
import { h, mount } from "./dom.js";
import { fmtTime } from "./format.js";
import { img, initials } from "./img.js";
import { createTicker } from "./ticker.js";
import { updateBanner } from "./update.js";
import { friendsMenu } from "./friends_menu.js";
import { keepFresh } from "./fresh.js";
import { glyph } from "./glyphs.js";
import { blurBehind } from "./backdrop.js";
import { chatById, pickChat } from "./deepcut_chats.js";
import { applyColors, applyTheme, earlyTheme } from "./theme.js";
import { activeEvent, countryOf } from "./events.js";
import { errorCard, loading, setStored } from "./views/states.js";
import { startWith } from "./views/filterbar.js";
import { matchesDoor } from "./views/matches_head.js";
import { startGroup } from "./filter_modes.js";
import { SIGN_IN, verdictOf } from "./views/health.js";
import { pauseFromAlerts } from "./views/pause.js";
import { achPill } from "./ach_badge.js";
import { followVoice } from "./voice_live.js";
import { followBubble } from "./bubble.js";
import { tellAlerts, tellSaid } from "./captions.js";
import { keepErrors, pageLabel } from "./oops.js";
import { quietCard } from "./views/achievements.js";
import { createTrail } from "./trail.js";
import { followWhy } from "./views/why.js";

earlyTheme();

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
  achievements: () => import("./views/achievements.js"),
  player: () => import("./views/player.js"),
  analysis: () => import("./views/analysis.js"),
  team: () => import("./views/team.js"),
  set: () => import("./views/set.js"),
  opponent: () => import("./views/opponent.js"),
  week: () => import("./views/week.js"),
  series: () => import("./views/series.js"),
  review: () => import("./views/review.js"),
  prep: () => import("./views/prep.js"),
  studio: () => import("./views/studio.js"),
  discord: () => import("./views/discord.js"),
  health: () => import("./views/health.js"),
  report: () => import("./views/report.js"),
  watch: () => import("./views/watch.js"),
  live: () => import("./views/live.js"),
  stream: () => import("./views/stream.js"),
  plan: () => import("./views/plan.js"),
  pro: () => import("./views/pro.js"),
};
const NAV = ["home", "rotations", "sessions", "history", "maps", "analysis", "team"];
/** The matches and the X Battles share one entry (1.9.5): it opens the page looked at last. */
const navTo = (v) => (v === "history" ? matchesDoor() : `#/${v}`), navName = (v) => t(v === "history" ? "nav.matches" : `nav.${v}`);
/** Pages reached from a nav entry keep that entry lit. */
const NAV_OF = { set: "team", opponent: "team", match: "history", xp: "history", session: "sessions", week: "sessions", series: "home", achievements: "profile", review: "analysis", watch: "analysis", live: "analysis", stream: "analysis", plan: "maps", pro: "analysis", prep: "team" };

const root = document.getElementById("app");
const ctx = {
  api,
  status: null,
  group: sessionStorage.getItem("splats.group") || "x",
  setGroup(g) {
    ctx.group = g;
    settled = true;
    try {
      sessionStorage.setItem("splats.group", g);
    } catch { /* storage unavailable */ }
  },
  weaponId: sessionStorage.getItem("splats.weapon") || null,
  season: null,
  setWeapon(id) {
    ctx.weaponId = id;
    try {
      if (id) sessionStorage.setItem("splats.weapon", id);
      else sessionStorage.removeItem("splats.weapon");
    } catch { /* storage unavailable */ }
  },
  navigate: (hash) => (location.hash = hash),
  /** From a match to its neighbour (1.9.4): the page changes, the way back (link, browser, phone) stays where one came from. */
  swap(hash) {
    history.replaceState(history.state, "", hash);
    lastHash = location.hash; // not a step of the trail
    return route();
  },
  /** The matches the page shows, as filters ({ query }) or as they are ({ items }): a match opened from it moves among them. */
  matchList: (list) => void (hereList = list),
  origin: () => trail.origin(),
  async refreshStatus() {
    const prevAccount = ctx.status?.accountId;
    ctx.status = await api.get("/api/status");
    followVoice(api, ctx.status, driven);
    openOnTheirs(prevAccount);
    followBubble(ctx, driven);
    tellLast();
    keepFresh(ctx.status.version); // left open during an update (the panel in OBS, the phone)
    pollAlerts();
    if (prevAccount && prevAccount !== ctx.status.accountId) {
      ctx.weapons = null; // another account plays other weapons
      ctx.seasons = null;
      ctx.setWeapon(null);
    }
    renderChrome();
    return ctx.status;
  },
  setLang: async (l) => {
    await setLang(l);
    route();
  },
};

/** 1.9.3: until a mode is chosen, the pages open on the one this player plays. Settled once: never changed under their eyes. */
let settled = !!sessionStorage.getItem("splats.group");
function openOnTheirs(prevAccount) {
  nameNewRule(ctx.status.newRule);
  setStored(ctx.status.sync?.matchesStored ?? null);
  if (prevAccount && prevAccount !== ctx.status.accountId) settled = false;
  const plays = ctx.status.plays;
  if (settled || !plays || !Object.values(plays).some(Boolean)) return;
  settled = true;
  startWith(ctx.group = startGroup(plays));
}

export function ago(iso) {
  if (!iso) return t("time.never");
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return t("time.justNow");
  if (min < 60) return t("time.minutesAgo", { n: min });
  return t("time.hoursAgo", { n: Math.round(min / 60) });
}

const icon = {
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
      h("path", { d: "M3 2l9 9-9 9", fill: "none", stroke: "var(--win)", "stroke-width": "3", "stroke-linecap": "round", "stroke-linejoin": "round" })),
};
ctx.icon = icon;

/** SPLATS as a panel of OBS (1.7): the studio alone, without the menu around it. */
const dock = new URLSearchParams(location.search).has("dock");
if (dock) document.documentElement.classList.add("dock");

const shell = {
  // The menu stays at the top of the screen while the page scrolls (1.3.8); Deep Cut's banner scrolls away.
  header: h("div", { class: "top-sticky" }),
  ticker: h("div", { class: "ticker-host" }),
  banner: h("div"),
  main: h("main", { class: "page wrap", id: "main" }),
  footer: h("div"),
  // 1.9.4: on a phone, the four pages one opens the most and the menu, at the bottom, under the thumb.
  tabs: h("div", { class: "tabs-host" }),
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
  if (sync.state === "network_error") return t(`health.${verdictOf(sync)}.t`);
  if (sync.state === "paused") return t("status.paused");
  return t("status.ok", { ago: ago(sync.lastSyncAt) });
}

/** Search everything (1.4): a button that looks like a field, Ctrl+K from anywhere. The search itself: views/palette.js. */
const openSearch = async () => {
  if (currentView === "welcome") return;
  closeMenu(false);
  const { openPalette } = await import("./views/palette.js");
  openPalette(ctx, { view: currentView, reload: route, resync: resyncNow, tell: toast });
};
function searchButton() {
  return h("button", { type: "button", class: "search-btn", "aria-label": t("pal.open"), onClick: openSearch, "aria-haspopup": "dialog", "aria-keyshortcuts": "Control+K" },
    h("svg", { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2.4, "stroke-linecap": "round", "aria-hidden": "true" }, h("path", { d: "M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M16 16l4.5 4.5" })),
    h("span", {}, t("pal.open")), h("kbd", {}, `${t("pal.kCtrl")} K`));
}
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
    e.preventDefault(); // the browser's own Ctrl+K goes to its address bar
    openSearch();
  }
});

function accountMenu(acc) {
  const menu = h("div", { class: "menu", role: "menu", hidden: true });
  const button = h("button", { type: "button", class: "player", "aria-haspopup": "menu", "aria-expanded": "false", title: t("account.menu") },
    h("span", { class: "avatar", "aria-hidden": "true" }, img(acc.icon, "", initials(acc.name))),
    h("span", { class: "who" }, h("strong", {}, acc.name), h("span", {}, acc.nameId ? `#${acc.nameId}` : "")));
  const close = () => {
    menu.hidden = true;
    blurBehind(false);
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
      item([glyph("profile", 24), t("account.profile")], () => {
        close();
        ctx.navigate("#/profile");
      }, { class: "menu-item me" }),
      item([glyph("settings"), t("account.settings")], () => {
        close();
        ctx.navigate("#/settings");
      }),
      // 1.9.3: the player's own Discord bot; the PC's alone.
      ctx.status.readOnly ? null : item([glyph("discord"), t("discord.title")], () => {
        close();
        ctx.navigate("#/discord");
      }),
      // 1.6: the OBS studio, just under the settings; a mark while it is on air.
      item([glyph("studio"), t("studio.title"), ctx.status.onAir ? h("span", { class: "menu-air" }, t("studio.onAir")) : null], () => {
        close();
        ctx.navigate("#/studio");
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
      item([glyph("add"), t("account.add")], () => {
        close();
        ctx.navigate("#/welcome/add");
      }),
      h("div", { class: "menu-sep", role: "separator" }),
      item([glyph("logout"), t("account.logout")], async () => {
        close();
        if (!window.confirm(t("account.logoutConfirm", { name: acc.name }))) return;
        await api.post("/api/accounts/logout", { id: ctx.status.accountId });
        await ctx.refreshStatus();
        route();
      }, { class: "menu-item danger" }));
    menu.hidden = false;
    blurBehind(true);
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
  // 1.4: a losing streak opens the break screen (also when the page is opened within its 5 minutes); no toast on top.
  const paused = currentView !== "welcome" && pauseFromAlerts(ctx, alerts);
  // 1.9.2: what cannot be heard is seen, and felt on the phone.
  if (currentView !== "welcome") tellAlerts(fresh, ctx.status?.settings?.access);
  for (const a of fresh.reverse()) {
    if (a.key.startsWith("ach:")) unlocked(a);
    else if (!paused || !/^stoploss:[^:]+:streak:/.test(a.key)) toast(a.title, a.body);
  }
}

/** The phone does not follow the voice as it speaks: it writes its last sentence when it hears of it. */
let saidLast = null;
function tellLast() {
  const { said, settings: st, readOnly } = ctx.status, first = saidLast === null;
  if (!said || said.n === saidLast) return void (saidLast ??= said?.n ?? 0);
  saidLast = said.n;
  if (first || !readOnly || Date.now() - Date.parse(said.at) > 40_000) return;
  tellSaid(said, st.access);
}

/** 1.9: achievements just unlocked, as a badge that opens. The sound comes from the PC, once, page open or not. */
async function unlocked(a) {
  const card = await api.get(`/api/achievements/card?ids=${encodeURIComponent(a.key.split(":").pop())}`).catch(() => null);
  if (!card) return toast(a.title, a.body);
  document.querySelector(".ach-pop")?.remove();
  const el = h("a", { class: "ach-pop", href: "#/achievements/all", role: "status", onClick: () => el.remove() }, achPill(card));
  document.body.append(el);
  setTimeout(() => el.remove(), 9000);
}

/** 1.9: the first count, or achievements of a long absence: said once in the page, without a sound. */
function tellQuiet() {
  const q = ctx.status?.ach, old = document.querySelector(".toasts .ach-quiet");
  if (!q || ctx.status.readOnly || dock || ["welcome", "profile", "achievements"].includes(currentView)) return old?.remove();
  if (old) return;
  const card = quietCard(q, h("a", { class: "ach-go", href: "#/achievements/all" }, t("ach.look")));
  card.append(h("button", { type: "button", class: "toast-close", "aria-label": t("common.close"), onClick: () => {
    card.remove();
    ctx.status.ach = null;
    api.post("/api/achievements/seen").catch(() => {});
  } }, "×"));
  toastBox().append(card);
}

function toastBox() {
  let box = document.getElementById("toasts");
  if (!box) {
    box = h("div", { id: "toasts", class: "toasts", role: "status", "aria-live": "polite" });
    document.body.append(box);
  }
  return box;
}

function toast(title, body) {
  const box = toastBox(), el = h("div", { class: "toast" }, h("strong", {}, title), body ? h("p", {}, body) : null,
    h("button", { type: "button", class: "toast-close", "aria-label": t("common.close"), onClick: () => el.remove() }, "×"));
  box.append(el);
  setTimeout(() => el.remove(), 15000);
}

let headerKey = null;
let resyncBtn = null;

function resyncButton() {
  const s = ctx.status;
  const syncing = s?.sync?.state === "syncing";
  const btn = h("button", {
    class: ["iconbtn", "resync", syncing ? "spin" : null], type: "button", title: `${t("header.resync")} · ${syncLabel(s)}`,
    "aria-label": `${t("header.resync")} : ${syncLabel(s)}`, disabled: syncing,
    onClick: () => {
      // Spins at once, then follows the sync until it ends (a status every 1.5 s, at most a minute).
      btn.classList.add("spin");
      btn.disabled = true;
      api.post("/api/sync").catch(() => null).then(() => followSync(Date.now()));
    },
  }, icon.sync(), h("span", { class: "dot", style: { background: syncDot(s) } }));
  return btn;
}

/** The banner's "Try again" when Nintendo does not answer: a sync now, the header's button turning meanwhile. */
function resyncNow() {
  api.post("/api/sync").catch(() => null).then(() => followSync(Date.now()));
}

/** Each status refresh redraws the button (spinning while the sync runs). */
async function followSync(started) {
  await new Promise((r) => setTimeout(r, 1500));
  await ctx.refreshStatus().catch(() => null);
  if (ctx.status?.sync?.state === "syncing" && Date.now() - started < 60_000) return followSync(started);
}

// The header is rebuilt only when the page or the account changes, so a status refresh (every 10 s)
// never wipes what the player is typing in the search box or an open menu; it only updates the sync button.
/**
 * The phone menu (1.3.9): at 720 px and below the links leave the bar for a burger on the right, which opens them
 * full screen, large, over the page. Closed by its cross, Escape, or going to a page. The PC bar is unchanged.
 */
let menuSheet = null;

function closeMenu(focusBack = true) {
  if (!menuSheet) return;
  const small = matchMedia("(max-width: 720px)").matches;
  menuSheet.remove();
  menuSheet = null;
  document.body.classList.remove("menu-open");
  renderTabs(currentView);
  const btn = document.querySelector(small ? ".tabs-menu" : ".burger");
  btn?.setAttribute("aria-expanded", "false");
  if (focusBack) btn?.focus();
}

function openMenu(current) {
  closeMenu(false);
  const here = NAV_OF[current] ?? current;
  const link = (v, label, cls = null) => h("a", { href: navTo(v), class: cls, "aria-current": v === here ? "page" : null, onClick: () => closeMenu(false) }, label);
  menuSheet = h("div", {
    class: "menu-sheet", id: "menu-sheet", role: "dialog", "aria-modal": "true", "aria-label": t("nav.main"),
    onKeydown: (e) => { if (e.key === "Escape") closeMenu(); },
  },
  h("button", { type: "button", class: "menu-close", "aria-label": t("nav.close"), onClick: () => closeMenu() },
    h("svg", { width: 22, height: 22, viewBox: "0 0 16 16", "aria-hidden": "true" },
      h("path", { d: "M3 3l10 10M13 3L3 13", stroke: "currentColor", "stroke-width": "2.4", "stroke-linecap": "round" }))),
  h("button", { type: "button", class: "menu-search", onClick: openSearch }, t("pal.open")),
  h("nav", { class: "menu-big", "aria-label": t("nav.main") }, NAV.map((v) => link(v, navName(v)))),
  ctx.status?.account
    ? h("div", { class: "menu-small" }, [["profile", "account.profile"], ["settings", "account.settings"], ctx.status.readOnly ? null : ["discord", "discord.title"], ["studio", "studio.title"]].filter(Boolean)
      .map(([v, key]) => link(v, [glyph(v, v === "profile" ? 27 : 23), t(key)], v === "profile" ? "me" : null)))
    : null);
  document.body.append(menuSheet);
  document.body.classList.add("menu-open");
  document.querySelector(".burger")?.setAttribute("aria-expanded", "true");
  renderTabs(current);
  (menuSheet.querySelector("a[aria-current='page']") ?? menuSheet.querySelector("a"))?.focus();
}

/** The bar at the bottom of a phone (1.9.4). Its last button opens the menu, and closes it: the bar stays over it. */
const TABS = {
  home: ["M4 10.8L12 4l8 6.800V20H4z"], sessions: ["M4 5.500h16V20H4z", "M4 10.500h16", "M9.500 10.500V20"], analysis: ["M5 20v-7", "M12 20V5", "M19 20v-11"],
  team: ["M9 11.200a3.600 3.600 0 1 0 0-7.200 3.600 3.600 0 0 0 0 7.200z", "M2.800 20c.3-3.900 2.700-6 6.200-6s5.900 2.100 6.200 6", "M16 4.300a3.500 3.500 0 0 1 0 6.700", "M17.600 14.300c2.200.6 3.400 2.500 3.600 5.700"],
};
function renderTabs(current) {
  const here = NAV_OF[current] ?? current, on = !!menuSheet;
  const icon = (d, more = {}) => h("svg", { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2.3, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...more }, d.map((x) => h("path", { d: x })));
  const page = (v) => h("a", { href: `#/${v}`, "aria-current": v === here && !on ? "page" : null, onClick: () => { if (location.hash === `#/${v}`) { closeMenu(false); scrollTo({ top: 0, behavior: "smooth" }); } } }, icon(TABS[v]), h("span", {}, t(`nav.${v}`)));
  mount(shell.tabs, h("nav", { class: "tabs", "aria-label": t("nav.quick") }, Object.keys(TABS).map(page),
    h("button", { type: "button", class: ["tabs-menu", on ? "on" : null], "aria-expanded": on ? "true" : "false", "aria-controls": "menu-sheet", "aria-current": !on && !(here in TABS) ? "true" : null, onClick: () => menuSheet ? closeMenu() : openMenu(current) },
      on ? icon(["M6 6l12 12", "M18 6L6 18"]) : icon(["M5 12h.01", "M12 12h.01", "M19 12h.01"], { "stroke-width": 4.600 }), h("span", {}, t(on ? "common.close" : "nav.menu")))));
}

function burgerButton(current) {
  return h("button", {
    type: "button", class: "burger", "aria-label": t("nav.menu"), "aria-expanded": "false", "aria-controls": "menu-sheet",
    onClick: () => openMenu(current),
  }, h("svg", { width: 22, height: 22, viewBox: "0 0 22 22", "aria-hidden": "true" },
    ["M3 5.5h16", "M3 11h16", "M3 16.5h16"].map((d) => h("path", { d, stroke: "currentColor", "stroke-width": "2.4", "stroke-linecap": "round" }))));
}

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
  resyncBtn = resyncButton();
  mount(shell.header,
    h("header", { class: "topbar" },
      h("div", { class: "wrap" },
        h("a", { class: "logo", href: "#/home", "aria-label": "SPLATS" }, h("img", { src: "brand/logo.svg", alt: "SPLATS", width: 604, height: 130 })),
        // Short in the bar (its full wording on hover): the long one pushed the bar onto two lines.
        s?.demo ? h("span", { class: "badge", title: t("app.demoBadge") }, t("app.demoShort")) : null,
        h("nav", { class: "nav", "aria-label": t("nav.main") },
          NAV.map((v) => h("a", { href: navTo(v), "aria-current": v === (NAV_OF[current] ?? current) ? "page" : null }, navName(v)))),
        searchButton(),
        resyncBtn,
        acc ? friendsMenu(s.accountId) : null,
        acc ? accountMenu(acc) : null,
        burgerButton(current))));
}

let tickerTimer = null;
let ticker = null;
/** The rotation Deep Cut last talked about: they speak at launch and when a new rotation starts, once. */
let talkedFor = null;
/** Deep Cut's own conversations: one when SPLATS opens, then one every 20 minutes. */
const CHAT_EVERY_MS = 20 * 60_000;
const CHAT_RECENT_KEY = "splats.deepcut.recent";
let lastChatAt = 0;
const TICKER_ORDER = ["x", "anarchy_series", "anarchy_open", "turf", "challenge", "fest"];
const GAP = "\u2003—\u2003";
/** Who says each line of a dialogue (see ticker.talk.* in the dictionaries). */
const TALKS = {
  a: ["shiver", "frye", "shiver", "frye", "bigman", "shiver"],
  b: ["frye", "shiver", "frye", "bigman", "shiver", "frye"],
  c: ["bigman", "shiver", "frye", "shiver", "frye", "bigman"],
  challenge: ["shiver", "frye", "bigman"],
  fest: ["frye", "shiver", "bigman"],
};

function slotLabel(sl) {
  if (sl.mode === "challenge") return sl.event?.name ?? t("modes.challenge");
  if (sl.mode === "fest") return sl.variant ? `${t("modes.fest")} ${t(`rotations.fest_${sl.variant}`)}` : t("modes.fest");
  return t(`modes.${sl.mode}`);
}
const stagesOf = (sl) => sl.stages.map((st) => st.name).join(" / ");
/** "Scorch Gorge et Eeltail Alley": the stages as a spoken list, in the app language. */
const stagesSaid = (sl) => {
  const names = sl.stages.map((st) => st.name);
  try {
    return new Intl.ListFormat(getLang(), { type: "conjunction" }).format(names);
  } catch {
    return names.join(" / ");
  }
};

async function renderTicker() {
  if (!ticker) {
    ticker = createTicker(shell.ticker);
    placeEventChip(); // createTicker empties its host
  }
  const s = ctx.status;
  const parts = [];
  if (currentEvent?.daysLeft === 0 && currentEvent.id !== "fest") parts.push(t(`events.${currentEvent.id}Day`)); // 1.3.18: the day itself
  try {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const today = await api.get(`/api/matches?from=${encodeURIComponent(midnight.toISOString())}&limit=500`);
    const w = today.items.filter((m) => m.outcome === "win").length, l = today.items.filter((m) => m.outcome === "loss").length;
    if (w + l > 0) parts.push(t("ticker.session", { w, l }));
  } catch { /* not logged in yet */ }
  let cur = [];
  try {
    const sch = await api.get("/api/schedules");
    cur = [...sch.current].sort((a, b) => TICKER_ORDER.indexOf(a.mode) - TICKER_ORDER.indexOf(b.mode));
    for (const sl of cur) {
      // Turf War is its own rule: "TERRITOIRE : GUERRE DE TERRITOIRE" would say it twice.
      const label = sl.rule === "turf" && sl.mode === "turf" ? t("rules.turf") : slotLabel(sl);
      const rule = sl.rule === "turf" && sl.mode === "turf" ? "" : t(`rules.${sl.rule}`);
      parts.push(rule
        ? t("ticker.rotation", { mode: label.toUpperCase(), rule: rule.toUpperCase(), stages: stagesOf(sl).toUpperCase() })
        : `${label.toUpperCase()} · ${stagesOf(sl).toUpperCase()}`);
    }
    const ends = cur.filter((sl) => sl.mode !== "challenge").map((sl) => sl.end).sort();
    if (ends[0]) parts.push(t("ticker.nextAll", { time: fmtTime(ends[0], getLang()) }));
    if (!cur.length) parts.push(t("ticker.noRotation"));
  } catch {
    parts.push(t("ticker.noRotation"));
  }
  const broken = s?.sync?.state === "auth_broken";
  parts.push(broken ? t("ticker.connBroken") : t("ticker.connOk"));
  parts.push(t("ticker.lastSync", { ago: ago(s?.sync?.lastSyncAt).toUpperCase() }));
  const text = parts.join(GAP) + GAP;

  const key = cur.filter((sl) => sl.mode !== "challenge").map((sl) => sl.start).sort()[0] ?? null;
  if (key && key !== talkedFor) {
    talkedFor = key;
    const seg = await deepCutSegment(cur, key);
    if (seg) ticker.say(seg);
  }
  if (Date.now() - lastChatAt >= CHAT_EVERY_MS) {
    lastChatAt = Date.now();
    const seg = await chatSegment();
    if (seg) ticker.say(seg);
  }
  ticker.setNormal(() => h("span", { class: "tk-seg" }, text), text);
}

/**
 * Deep Cut's segment: a dialogue on the new rotations (one of three, changing with each rotation), the
 * Challenge and the Splatfest when there is one, then their own lines from the game on events.
 */
async function deepCutSegment(cur, key) {
  const dc = await api.get("/api/deepcut").catch(() => null);
  const one = (mode) => cur.find((sl) => sl.mode === mode);
  const x = one("x"), series = one("anarchy_series"), open = one("anarchy_open"), turf = one("turf");
  const rule = (sl) => (sl ? t(`rules.${sl.rule}`) : "");
  const vars = {
    xRule: rule(x), xStages: x ? stagesSaid(x) : "",
    sRule: rule(series), sStages: series ? stagesSaid(series) : "",
    oRule: rule(open), oStages: open ? stagesSaid(open) : "",
    tStages: turf ? stagesSaid(turf) : "",
  };
  const lines = [];
  const play = (name, v) => TALKS[name].forEach((who, i) => lines.push({ who, text: t(`ticker.talk.${name}.${i + 1}`, v) }));
  if (x && series && open && turf) play(["a", "b", "c"][Math.floor(Date.parse(key) / 7_200_000) % 3], vars);
  for (const sl of cur.filter((s) => s.mode === "challenge")) play("challenge", { name: slotLabel(sl), rule: rule(sl), stages: stagesSaid(sl) });
  const fest = one("fest");
  if (fest) play("fest", { rule: rule(fest), stages: stagesSaid(fest) });
  for (const talk of dc?.talks ?? []) for (const l of talk.lines) lines.push(l);
  if (!lines.length) return null;
  return h("span", { class: "tk-seg tk-talk" }, lines.map((l) => h("span", { class: "tk-line" }, dcIcon(dc, l.who), l.text)));
}

const dcIcon = (dc, who) => img(dc?.icons?.[who] ?? null, "", h("span", { class: `tk-dot tk-${who}` }), "tk-icon");

/** The conversations already played lately (kept in this browser, best effort). */
function recentChats() {
  try {
    const v = JSON.parse(localStorage.getItem(CHAT_RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** One of Deep Cut's own conversations for this moment, not one heard lately. */
async function chatSegment() {
  const recent = recentChats();
  const id = pickChat(new Date(), recent);
  const chat = chatById(id);
  if (!chat) return null;
  try {
    localStorage.setItem(CHAT_RECENT_KEY, JSON.stringify([...recent.filter((x) => x !== id), id].slice(-40)));
  } catch { /* storage unavailable: repeats are possible, nothing else */ }
  const dc = await api.get("/api/deepcut").catch(() => null);
  return h("span", { class: "tk-seg tk-talk" },
    chat.who.map((who, i) => h("span", { class: "tk-line" }, dcIcon(dc, who), t(`deepcut.${id}.${i + 1}`))));
}

function renderBanner() {
  const st = ctx.status?.sync?.state;
  const broken = !ctx.status?.readOnly && currentView !== "health" && (st === "auth_broken" || st === "network_error") ? verdictOf(ctx.status.sync) : null;
  // Rebuilt only when what it says changes, so the 10 s status refresh does not reset a click.
  const key = [currentView === "health", ctx.status?.readOnly, broken, ctx.status?.update?.state, ctx.status?.update?.version].join(":");
  if (!ctx.updating && (key !== updateBannerKey || !shell.banner.firstChild)) {
    updateBannerKey = key;
    if (ctx.status?.readOnly) mount(shell.banner, h("div", { class: "banner warn", role: "status" }, h("div", { class: "wrap" }, h("span", {}, t("phone.banner")))));
    // A new version may be what repairs it: it is offered under the breakdown, never hidden by it (1.9.3).
    else mount(shell.banner, broken ? brokenBanner(broken) : null, updateBanner(ctx));
  }
  updatedNotice();
}

/** One sentence on what is wrong, what can be done at once, and the page that explains. */
function brokenBanner(v) {
  const out = SIGN_IN.includes(v);
  return h("div", { class: ["banner", out ? null : "warn"], role: out ? "alert" : "status" },
    h("div", { class: "wrap" }, h("span", {}, `${t(`health.${v}.t`)}. ${t(`health.${v}.d`)}`),
      h("div", { class: "banner-acts" }, out ? h("a", { class: "btn-small", href: "#/welcome/again" }, t("status.reconnect")) : h("button", { type: "button", class: "btn-small", onClick: resyncNow }, t("common.retry")),
        h("a", { class: "btn-small", href: "#/health" }, t("health.why")))));
}

let updateBannerKey = null;
let updatedShown = false;
/** Once after an update: what is new in pictures, or "SPLATS went from 0.9.0 to 0.9.1" when there is none. */
async function updatedNotice() {
  const from = ctx.status?.update?.updatedFrom;
  if (!from || updatedShown || dock || ctx.status?.readOnly || currentView === "welcome") return;
  updatedShown = true;
  const { newsAfter } = await import("./views/news.js");
  if (!newsAfter(from, ctx.status.version)) toast(t("update.updated", { from, v: ctx.status.version }), "");
  api.post("/api/update/seen").catch(() => {});
}

/**
 * 1.9.4: "You're back", or what a patch changes. Asked for until the first sync is done, shown on the home page only and never
 * over another window; at most one at each opening.
 */
let opener = null, openerOver = false;
const openedAt = Date.now(), OPENER_WAIT = 10 * 60_000;
async function openerWindow() {
  if (openerOver || dock || !ctx.status?.loggedIn || ctx.status.readOnly) return;
  if (updatedShown || Date.now() - openedAt > OPENER_WAIT) return void (openerOver = true);
  opener ??= await api.get("/api/openers").then((o) => (o.wait ? null : o)).catch(() => null);
  if (!opener || openerOver || currentView !== "home" || document.body.classList.contains("modal-open")) return;
  openerOver = true;
  if (opener.back || opener.patch) (await import("./views/openers.js")).showOpener(ctx, opener);
}

function renderFooter() {
  mount(shell.footer, h("footer", { class: "footer" },
    h("div", { class: "wrap" },
      h("span", {}, `${t("app.notAffiliated")} · ${t("plan.footer", { name: "Sunfish (まんぼう)" })} · ${t("app.version", { v: ctx.status?.version ?? "" })} · `,
        h("a", { href: "#/report", onClick: (e) => (e.currentTarget.href = `#/report/${pageLabel(location.hash.slice(2) || "home").replace("/", ".")}`) }, t("report.title"))),
      h("a", { class: "go", href: "https://lp1.nso.nintendo.net/", target: "_blank", rel: "noopener" }, icon.chevron(), t("app.goSplatnet")))));
}

let currentView = "home";
function renderChrome() {
  if (currentView === "welcome") return;
  renderHeader(currentView);
  renderTabs(currentView);
  renderBanner();
  renderFooter();
  tellQuiet();
}

let cleanup = null;
/** Where pages were opened from (1.9.4, trail.js), the page shown now, and the list of matches it declared. */
const trail = createTrail();
let lastHash = null, hereList = null;
async function route() {
  closeMenu(false);
  blurBehind(false);
  const hash = location.hash || "#/home", backAt = lastHash === null ? null : trail.moved(lastHash, hash, scrollY, hereList), was = currentView;
  lastHash = hash;
  hereList = null;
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
  // Every page starts in SPLATS' purple; a page that shows one mode tints it (views/common.js tintPage).
  shell.main.style.removeProperty("--page-c");
  delete shell.main.dataset.tint;
  mount(root, shell.header, shell.ticker, shell.banner, shell.main, shell.footer, dock ? null : shell.tabs);
  renderChrome();
  renderTicker();
  // From one match to the next, the page stays up until the other is there: nothing jumps under the eyes.
  const next = view === "match" && was === "match";
  if (!next) mount(shell.main, loading());
  try {
    cleanup = await mod.render(shell.main, ctx, arg ? decodeURIComponent(arg) : undefined);
  } catch (e) {
    mount(shell.main, errorCard(e, route));
  }
  if (lastHash !== hash) return; // another page was asked for meanwhile
  if (!next) window.scrollTo(0, backAt ?? 0);
  if (view === "home") openerWindow();
}

// 1.3.18: event themes (events.js): Christmas, New Year, Halloween, Lunar New Year, Valentine's Day for the PC's
// country, and Splatfests. A chip by the logo with the countdown, and the colours for the stripe and the decoration.
let currentEvent = null;

// The chip sits at the left of the LED ribbon, on every page (the top bar has no room left for it).
function eventChip() {
  const e = currentEvent;
  if (!e) return null;
  const name = t(`events.${e.id}`);
  const label = e.daysLeft > 0 ? `${name} · ${t(e.daysLeft === 1 ? "events.dayLeft" : "events.daysLeft", { n: e.daysLeft })}` : t(`events.${e.id}Day`);
  return h("div", { class: "wrap ev-row" },
    h("span", { class: `ev-chip ev-${e.id}`, title: label, role: "note" },
      h("span", { class: "ev-dots", "aria-hidden": "true" }, e.colors.map((c) => h("i", { style: { background: c } }))),
      h("span", { class: "ev-label" }, label)));
}

// The ribbon's text fades out before the chip (--ev-cut: where the chip ends).
const cutTicker = () => {
  const chip = shell.ticker.querySelector(".ev-chip");
  if (chip) shell.ticker.style.setProperty("--ev-cut", `${Math.ceil(chip.getBoundingClientRect().right - shell.ticker.getBoundingClientRect().left)}px`);
};
const placeEventChip = () => {
  shell.ticker.querySelector(".ev-row")?.remove();
  const chip = eventChip();
  if (chip) {
    shell.ticker.append(chip);
    requestAnimationFrame(cutTicker);
  }
};
addEventListener("resize", cutTicker);

async function updateEvent() {
  let e = null;
  const st = ctx.status?.settings;
  if (st?.eventThemes !== false) {
    const sch = await api.get("/api/schedules").catch(() => null);
    e = activeEvent(new Date(), countryOf(navigator.languages, st?.lang ?? getLang()), sch?.fest ?? null);
  }
  currentEvent = e;
  const root = document.documentElement;
  if (e) {
    root.dataset.event = e.id;
    e.colors.forEach((c, i) => root.style.setProperty(`--ev${i + 1}`, c));
  } else delete root.dataset.event;
  placeEventChip();
}
ctx.refreshEvent = updateEvent;

/** What the assistant may ask of the window (voice_live.js, 1.9.2). */
const driven = {
  ctx, t, reload: () => route(), openSearch: () => openSearch(),
  /** Something was changed in the settings: the window follows. */
  async settings() {
    await ctx.refreshStatus();
    const st = ctx.status?.settings;
    if (!st) return;
    applyTheme(st.theme);
    applyColors(st.colors);
    if (st.lang !== getLang()) await setLang(st.lang);
    await route();
  },
};
try {
  const z = Number(localStorage.getItem("splats.zoom"));
  if (z >= 0.8 && z <= 1.6 && z !== 1) document.documentElement.style.zoom = String(z);
} catch { /* storage unavailable */ }

async function start() {
  keepErrors();
  let lang = defaultLang();
  try {
    const s = await api.get("/api/status");
    ctx.status = s;
    openOnTheirs();
    followVoice(api, s, driven);
    if (s.settings?.theme) applyTheme(s.settings.theme);
    if (s.settings?.colors) applyColors(s.settings.colors);
    if (s.settings?.lang && localStorage.getItem("splats.langChosen")) lang = s.settings.lang;
  } catch { /* engine starting */ }
  await setLang(lang);
  window.addEventListener("hashchange", route);
  followWhy(ctx);
  await route();
  followBubble(ctx, driven);
  pollAlerts(); // a break already running shows at once, not at the first refresh
  await updateEvent().catch(() => {});
  setInterval(() => updateEvent().catch(() => {}), 30 * 60_000);
  setInterval(async () => {
    const prev = ctx.status?.sync?.lastSyncAt;
    await ctx.refreshStatus().catch(() => {});
    openerWindow();
    if (ctx.status?.sync?.lastSyncAt !== prev && currentView !== "welcome") ctx.onNewData?.();
  }, 10_000);
  clearInterval(tickerTimer);
  tickerTimer = setInterval(() => currentView !== "welcome" && renderTicker(), 60_000);
}

start();
