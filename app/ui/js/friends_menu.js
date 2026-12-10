// Friends button in the top bar (1.2.1), to the left of the profile: a smiley-in-a-square icon with the
// number of friends online in a small green badge; a click opens the list, like the account menu.
import { api } from "./api.js";
import { t } from "./i18n.js";
import { h, mount } from "./dom.js";
import { modeBadge, when } from "./views/common.js";
import { blurBehind } from "./backdrop.js";

const REFRESH_MS = 60_000;
const STATE_CLASS = { playing: "pos", matching: "pos", coop: "", tableturf: "", online: "", offline: "dim" };

/** Last friend list, shared by every header rebuild so changing page does not ask Nintendo again. */
let last = null; // { account, at: number, data: {friends} | null }
let account = null;
let timer = null;
let current = null; // the button on screen

const friendIcon = () =>
  h("svg", { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-linecap": "round", "aria-hidden": "true" },
    h("rect", { x: 3, y: 3, width: 18, height: 18, rx: 5 }),
    h("path", { d: "M9 9.5v.5M15 9.5v.5" }),
    h("path", { d: "M8 14.5c1.1 1.4 2.4 2 4 2s2.9-.6 4-2" }));

/** Salmon Run: a plain egg of SPLATS's own (not the game's logo). */
const eggIcon = () =>
  h("svg", { class: "coop-egg", width: 16, height: 16, viewBox: "0 0 24 24", "aria-hidden": "true" },
    h("path", { d: "M12 2.5c3.9 0 7 5.6 7 10.2a7 7 0 0 1-14 0C5 8.1 8.1 2.5 12 2.5z", fill: "#FF8A1F" }),
    h("path", { d: "M9 8.5c.6-1.3 1.5-2.4 2.4-2.9", fill: "none", stroke: "#FFE2C2", "stroke-width": "1.8", "stroke-linecap": "round" }));

const online = (d) => (d?.friends ?? []).filter((f) => f.state !== "offline");

async function load(force = false) {
  if (!force && last && last.account === account && Date.now() - last.at < REFRESH_MS) return last.data;
  let data = null;
  try {
    data = await api.get("/api/friends");
  } catch { /* unavailable: no badge */ }
  last = { account, at: Date.now(), data };
  if (current?.isConnected) paintBadge(current, data);
  return data;
}

function paintBadge(btn, data) {
  const n = online(data).length;
  const badge = btn.querySelector(".friends-badge");
  badge.textContent = n > 99 ? "99+" : String(n);
  badge.hidden = !n;
  const label = data ? t("friends.count", { on: n, all: data.friends.length }) : t("friends.unavailable");
  btn.title = `${t("friends.title")} · ${label}`;
  btn.setAttribute("aria-label", `${t("friends.title")} : ${label}`);
}

const bellIcon = (on) =>
  h("svg", { width: 18, height: 18, viewBox: "0 0 24 24", fill: on ? "currentColor" : "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
    h("path", { d: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" }),
    h("path", { d: "M10 20.5a2.2 2.2 0 0 0 4 0", fill: "none" }));

/** The bell of one friend: a notification when they come online. */
function bell(f) {
  const btn = h("button", { type: "button", class: "friend-bell" });
  const paint = () => {
    const label = t(f.watched ? "friends.unwatch" : "friends.watch", { name: f.name });
    btn.setAttribute("aria-pressed", f.watched ? "true" : "false");
    btn.setAttribute("aria-label", label);
    btn.title = label;
    btn.classList.toggle("on", !!f.watched);
    mount(btn, bellIcon(!!f.watched));
  };
  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    const want = !f.watched;
    try {
      const r = await api.post("/api/friends/watch", { id: f.id, on: want });
      f.watched = r.watched.includes(f.id);
      if (last?.data) for (const x of last.data.friends) if (x.id === f.id) x.watched = f.watched;
    } catch { /* unchanged */ }
    paint();
  });
  paint();
  return btn;
}

function row(f, focus) {
  const r = f.record;
  const rec = focus ? null : r
    ? h("span", { class: "friend-rec num" },
      r.with ? t("friends.with", { w: r.wins, l: r.losses }) : null,
      r.with && r.against ? " · " : null,
      r.against ? t("friends.against", { n: r.against }) : null,
      h("span", { class: "dim" }, ` · ${when(r.last)}`))
    : h("span", { class: "friend-rec dim" }, t("friends.never"));
  return h("div", { class: ["friend-row", f.state === "offline" ? "off" : null], role: "listitem" },
    h("span", { class: ["friend-dot", STATE_CLASS[f.state]], "aria-hidden": "true" }, "●"),
    h("span", { class: "friend-main" },
      h("span", { class: "friend-name" }, f.name),
      f.state === "offline" ? null : h("span", { class: ["friend-state", STATE_CLASS[f.state]] },
        f.mode ? modeBadge(f.mode, 16) : f.state === "coop" ? eggIcon() : null, t(`friends.${f.state}`), f.mode ? ` · ${t(`modes.${f.mode}`)}` : ""),
      rec),
    bell(f));
}

/** `accountId`: the active account; the list kept for another account is not shown. */
export function friendsMenu(accountId) {
  account = accountId;
  const menu = h("div", { class: "menu friends-menu", role: "dialog", "aria-label": t("friends.title"), hidden: true });
  const button = h("button", { type: "button", class: "iconbtn friends-btn", "aria-haspopup": "dialog", "aria-expanded": "false" },
    friendIcon(), h("span", { class: "friends-badge num", hidden: true }));
  current = button;
  paintBadge(button, last?.account === account ? last.data : null);
  load();
  timer ??= setInterval(() => current?.isConnected && load(), REFRESH_MS);

  const close = () => {
    menu.hidden = true;
    blurBehind(false);
    button.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", outside, true);
    document.removeEventListener("keydown", esc);
  };
  const outside = (e) => {
    if (!menu.contains(e.target) && !button.contains(e.target)) close();
  };
  const esc = (e) => e.key === "Escape" && close();
  button.addEventListener("click", async () => {
    if (!menu.hidden) return close();
    mount(menu, h("p", { class: "menu-label" }, t("friends.title")), h("p", { class: "friends-wait muted" }, t("common.loading")));
    menu.hidden = false;
    blurBehind(true);
    // Opens to the left of the button; if that runs off the window (button on the left), it opens to the right.
    // On a phone, app.css centres it under the bar whatever these say.
    menu.style.left = "";
    menu.style.right = "";
    if (menu.getBoundingClientRect().left < 8) {
      menu.style.left = "0";
      menu.style.right = "auto";
    }
    button.setAttribute("aria-expanded", "true");
    document.addEventListener("click", outside, true);
    document.addEventListener("keydown", esc);
    const [data, settings] = await Promise.all([load(true), api.get("/api/settings").catch(() => null)]);
    const focus = !!settings?.focus;
    if (!data) return mount(menu, h("p", { class: "menu-label" }, t("friends.title")), h("p", { class: "friends-wait muted" }, t("friends.unavailable")));
    const on = online(data), off = data.friends.filter((f) => f.state === "offline");
    mount(menu,
      h("p", { class: "menu-label" }, t("friends.title"), h("span", { class: "friends-count" }, t("friends.count", { on: on.length, all: data.friends.length }))),
      !data.friends.length ? h("p", { class: "friends-wait muted" }, t("friends.empty")) : null,
      data.friends.length && !on.length ? h("p", { class: "friends-wait muted" }, t("friends.nobody")) : null,
      h("div", { class: "friends-scroll", role: "list" },
        on.map((f) => row(f, focus)),
        off.length ? h("div", { class: "menu-sep", role: "separator" }) : null,
        off.length ? h("p", { class: "menu-label" }, `${t("friends.offline")} · ${off.length}`) : null,
        off.map((f) => row(f, focus))),
      data.friends.length ? h("p", { class: "friends-help muted" }, t("friends.watchHelp")) : null);
  });
  return h("div", { class: "account friends" }, button, menu);
}
