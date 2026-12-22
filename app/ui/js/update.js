// Self-update in the page: the "new version" banner, the Settings card, and the install → restart → reload flow.
import { h, mount } from "./dom.js";
import { getLang, t } from "./i18n.js";
import { fmtDateTime, fmtPct } from "./format.js";

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LATER_KEY = "splats.updateLater";

function later() {
  try {
    return localStorage.getItem(LATER_KEY);
  } catch {
    return null;
  }
}

/** The error sentence for an updater error code. */
export function updateError(code) {
  return code ? t(`update.err.${code}`) : "";
}

/**
 * Downloads and stages the update, asks the engine to restart into it, then reloads the page once the new
 * version answers. onState receives each status ({ state, progress, ... }) plus "restarting" and "slow".
 */
export async function runInstall(api, onState) {
  let s = await api.post("/api/update/install");
  onState(s);
  while (s.state === "downloading") {
    await sleep(700);
    s = await api.get("/api/update").catch(() => s);
    onState(s);
  }
  if (s.state !== "ready") return s;
  return await restartInto(api, s, onState);
}

/** Asks the engine to restart into the staged version and reloads the page once that version answers. */
export async function restartInto(api, s, onState) {
  const target = s.latest?.version;
  onState({ ...s, state: "restarting" });
  await api.post("/api/update/restart");
  for (let i = 0; i < 120; i++) {
    await sleep(1500);
    if (i === 40) onState({ ...s, state: "slow" }); // about a minute: SPLATS.exe may not be running
    try {
      const st = await api.get("/api/status");
      if (!target || st.version === target) {
        location.reload();
        return null;
      }
    } catch { /* engine restarting */ }
  }
  return null;
}

function progressBar(p) {
  return h("div", { class: "progress update-progress", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round((p ?? 0) * 100) },
    h("div", { style: { width: `${Math.round((p ?? 0) * 100)}%` } }));
}

function stateLine(s) {
  switch (s.state) {
    case "checking": return t("update.checking");
    case "uptodate": return t("update.uptodate");
    case "available": return t("update.available", { v: s.latest.version });
    case "downloading": return t("update.downloading", { p: fmtPct(s.progress ?? 0, getLang()) });
    case "ready": return t("update.ready", { v: s.latest.version });
    case "restarting": return t("update.restarting");
    case "slow": return t("update.restartSlow");
    case "error": return updateError(s.error);
    case "unsupported": return t("update.unsupported");
    default: return "";
  }
}

/** Banner under the header when a new version is out (not on the phone, not after "Later" for that version). */
export function updateBanner(ctx) {
  const u = ctx.status?.update;
  if (ctx.status?.readOnly || !u?.version || !(u.installable || u.state === "ready") || later() === u.version) return null;
  const text = h("span", {}, u.state === "error" ? updateError(u.error) || t("update.available", { v: u.version }) : t("update.available", { v: u.version }));
  const bar = h("div", { class: "update-banner-progress" });
  const install = h("button", { type: "button", class: "btn-small primary" },
    u.state === "ready" ? t("update.restart") : t("update.install", { v: u.version }));
  const dismiss = h("button", { type: "button", class: "btn-small" }, t("update.later"));
  const box = h("div", { class: "banner info", role: "status" }, h("div", { class: "wrap" }, h("div", {}, text, bar), h("div", { class: "set-inline" }, install, dismiss)));
  dismiss.addEventListener("click", () => {
    try {
      localStorage.setItem(LATER_KEY, u.version);
    } catch { /* private mode */ }
    box.remove();
  });
  install.addEventListener("click", async () => {
    install.disabled = dismiss.disabled = true;
    ctx.updating = true;
    try {
      const end = await runInstall(ctx.api, (s) => {
        text.textContent = stateLine(s);
        mount(bar, s.state === "downloading" ? progressBar(s.progress) : null);
      });
      if (end?.state === "error") install.disabled = dismiss.disabled = false;
    } catch (e) {
      text.textContent = updateError(e.code) || t("common.error", { msg: e.message });
      install.disabled = dismiss.disabled = false;
    } finally {
      ctx.updating = false;
    }
  });
  return box;
}

/** Settings > Updates. */
export async function updateCard(ctx) {
  let s = await ctx.api.get("/api/update").catch(() => null);
  const body = h("div");
  const card = h("section", { class: "card", id: "updates" }, h("h2", {}, t("update.title")), body);
  const draw = () => {
    if (!s) return mount(body, h("p", { class: "muted" }, t("common.error", { msg: "" })));
    const busy = ["checking", "downloading", "restarting", "slow"].includes(s.state);
    const auto = h("input", { type: "checkbox", checked: s.auto, disabled: s.state === "unsupported" });
    auto.addEventListener("change", async () => {
      await ctx.api.post("/api/settings", { updateCheck: auto.checked }).catch(() => {});
      s.auto = auto.checked;
    });
    const check = busy || s.state === "unsupported" || s.state === "ready"
      ? null
      : h("button", { type: "button", class: "btn-small" }, t("update.check"));
    check?.addEventListener("click", async () => {
      s = { ...s, state: "checking" };
      draw();
      s = await ctx.api.post("/api/update/check").catch((e) => ({ ...s, state: "error", error: e.code ?? "network" }));
      draw();
    });
    const canInstall = s.installable || s.state === "ready";
    const install = canInstall
      ? h("button", { type: "button", class: "btn-small primary", disabled: busy }, s.state === "ready" ? t("update.restart") : t("update.install", { v: s.latest.version }))
      : null;
    install?.addEventListener("click", async () => {
      const onState = (x) => ((s = { ...s, ...x }), draw());
      try {
        const end = s.state === "ready" ? await restartInto(ctx.api, s, onState) : await runInstall(ctx.api, onState);
        if (end) onState(end);
      } catch (e) {
        s = { ...s, state: "error", error: e.code ?? "network" };
        draw();
      }
    });
    const line = stateLine(s);
    const news = h("button", { type: "button", class: "btn-small", onClick: async () => (await import("./views/news.js")).newsAgain(s.current) }, t("news.again"));
    mount(body,
      h("p", { class: "muted" }, t("update.current", { v: s.current }),
        s.checkedAt ? h("span", { class: "dim" }, ` · ${t("update.lastCheck", { t: fmtDateTime(s.checkedAt, getLang()) })}`) : null),
      line ? h("p", { class: s.state === "error" ? "error" : "", "aria-live": "polite" }, line) : null,
      s.state === "downloading" ? progressBar(s.progress) : null,
      h("div", { class: "set-inline", style: { margin: "10px 0", flexWrap: "wrap" } }, install, check, news),
      canInstall && s.latest?.notes
        ? h("details", { class: "update-notes", open: true }, h("summary", {}, t("update.notes")), h("pre", {}, s.latest.notes))
        : null,
      s.latest?.page && canInstall ? h("a", { href: s.latest.page, target: "_blank", rel: "noopener" }, t("update.page")) : null,
      h("div", { class: "set-row" },
        h("div", {}, h("strong", {}, t("update.auto")), h("p", { class: "muted set-help" }, t("update.autoHelp"))),
        h("label", { class: "set-check switch" }, auto, h("span", { class: "sr-only" }, t("settings.on")))));
  };
  draw();
  return card;
}
