import { h, mount } from "../dom.js";
import { restoreButton } from "./backupui.js";
import { getLang, t, langSelect } from "../i18n.js";
import { stepTrail } from "../welcomeflow.js";

const STEPS = ["stepLang", "stepConsent", "stepLogin", "stepSync"];

// 1.3.16: the art (app/ui/art): a colour background (CSS) and the characters on top, framed by the CSS per screen size.
function art() {
  return h("div", { class: "welcome-art", "aria-hidden": "true" },
    h("img", { class: "welcome-chars", src: "art/welcome-chars.webp", alt: "" }));
}

function stepper(i) {
  return h("ol", { class: "steps", "aria-label": "Progression" },
    STEPS.map((s, k) => h("li", { class: k < i ? "done" : k === i ? "current" : null, "aria-current": k === i ? "step" : null }, h("span", {}), `${k + 1} · ${t(`welcome.${s}`)}`)));
}

export async function render(root, ctx, arg) {
  const adding = arg === "add"; // "#/welcome/add": log in one more Nintendo account
  let step = -1; // -1 = landing
  let pollTimer = null;
  const panel = h("div", { class: "welcome-panel" });
  mount(root, h("div", { class: "welcome" }, art(), panel));

  const logo = () => h("div", { class: "welcome-logo" }, h("img", { src: "brand/logo-v.svg", alt: "SPLATS", width: 240, height: 173 }));
  const errorBox = h("p", { class: "error", role: "alert" });

  // 1.3.16: a way back on every step but the first sync (adding an account used to leave no way out but quitting).
  const trail = stepTrail(() => ctx.status?.loggedIn === true);
  const leave = () => {
    if (history.length > 1) history.back();
    else ctx.navigate("#/home");
  };
  const backButton = () => trail.canBack(step)
    ? h("button", { type: "button", class: "welcome-back", onClick: () => {
      const to = trail.back();
      if (to === "leave") leave();
      else if (to !== null) go(to, true);
    } }, t("match.back"))
    : null;
  const show = (...content) => mount(panel, backButton(), ...content);

  const restoredNote = h("p", { class: "ok", role: "status", style: { margin: 0 } });
  function landing() {
    show(
      h("div", { style: { marginTop: "auto", display: "flex", flexDirection: "column", gap: "18px" } },
        logo(),
        h("p", { style: { margin: 0, fontSize: "22px", fontWeight: 700, maxWidth: "520px" } }, t("welcome.tagline")),
        h("p", { class: "muted", style: { margin: 0, fontWeight: 600, maxWidth: "520px" } }, t("welcome.local"))),
      h("div", { style: { display: "flex", flexDirection: "column", gap: "14px", maxWidth: "520px", marginTop: "18px" } },
        h("button", { type: "button", class: "btn-glow", onClick: () => go(0) }, t("welcome.connect")),
        restoreButton(ctx, () => restoredNote.replaceChildren(t("backup.restoredLogin")), "btn-glow"),
        restoredNote),
      h("div", { style: { marginTop: "auto" } }, stepper(-1)),
      h("div", { class: "between dim", style: { fontSize: "12px", fontWeight: 600 } }, h("span", {}, t("app.notAffiliated")), ctx.status?.demo ? h("span", { class: "badge" }, t("app.demoBadge")) : null));
  }

  function langStep() {
    let lang = getLang();
    const pick = langSelect(h, lang, async (l) => {
      lang = l;
      await ctx.setLangOnly(l);
      langStep();
    });
    show(logo(), stepper(0),
      h("div", { class: "welcome-body" },
        h("h1", { class: "page-title" }, t("welcome.langTitle")),
        h("div", { class: "chip-group" }, pick),
        h("button", { type: "button", class: "btn-glow", onClick: async () => {
          await ctx.api.post("/api/settings", { lang });
          try {
            localStorage.setItem("splats.langChosen", "1");
          } catch { /* ignore */ }
          go(ctx.status?.consent ? 2 : 1);
        } }, t("welcome.continue"))));
  }

  function consentStep() {
    show(logo(), stepper(1),
      h("div", { class: "welcome-body" },
        h("h1", { class: "page-title" }, t("welcome.consentTitle")),
        h("p", {}, t("welcome.consentBody1")), h("p", {}, t("welcome.consentBody2")), h("p", { class: "muted" }, t("welcome.consentBody3")),
        h("p", { class: "consent-risk", role: "note" }, t("welcome.consentRisk")),
        h("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap" } },
          h("button", { type: "button", class: "btn-glow", onClick: async () => {
            await ctx.api.post("/api/setup/consent");
            await ctx.refreshStatus();
            go(2);
          } }, t("welcome.accept")),
          h("button", { type: "button", class: "btn-small", style: { height: "56px" }, onClick: () => (adding && ctx.status?.loggedIn ? leave() : go(-1)) }, t("welcome.decline")))));
  }

  function loginStep() {
    const input = h("input", { id: "cb", class: "input", type: "text", autocomplete: "off", spellcheck: "false", placeholder: "npf71b963c1b7b6d119://auth#…" });
    const submit = h("button", { type: "submit", class: "btn-glow" }, t("welcome.validate"));
    errorBox.textContent = "";
    show(logo(), stepper(2),
      h("div", { class: "welcome-body" },
        h("h1", { class: "page-title" }, t("welcome.loginTitle")),
        h("p", {}, t("welcome.loginStep1")),
        h("button", { type: "button", class: "btn-glow", onClick: async () => {
          errorBox.textContent = "";
          try {
            const { url } = await ctx.api.post("/api/setup/login/start", { add: adding });
            window.open(url, "_blank", "noopener");
          } catch (e) {
            errorBox.textContent = t("welcome.loginError", { msg: e.code ?? e.message });
          }
        } }, t("welcome.openNintendo")),
        h("p", {}, t("welcome.loginStep2")),
        h("form", { style: { display: "flex", flexDirection: "column", gap: "12px" }, onSubmit: async (e) => {
          e.preventDefault();
          errorBox.textContent = "";
          submit.disabled = true;
          try {
            await ctx.api.post("/api/setup/login/finish", { callbackUrl: input.value });
            await ctx.refreshStatus();
            go(3);
          } catch (err) {
            errorBox.textContent = err.code === "bad_link" ? t("welcome.badLink") : err.code === "expired" ? t("welcome.expired") : t("welcome.loginError", { msg: err.code ?? err.message });
          } finally {
            submit.disabled = false;
          }
        } },
          h("div", { class: "field" }, h("label", { for: "cb" }, `${t("welcome.loginStep3")} ${t("welcome.pasteLabel")}`), input),
          submit),
        errorBox));
  }

  async function syncStep() {
    const bar = h("div", { style: { width: "0%" } });
    const label = h("p", { class: "num", role: "status" }, t("common.loading"));
    // 1.3.14: the installer (or the tray menu) already asked about starting with Windows: no second question.
    const chosen = (await ctx.api.get("/api/settings").catch(() => null))?.autostartChosen === true;
    const autostart = chosen ? null : h("input", { type: "checkbox", id: "autostart", checked: true });
    const finish = h("button", { type: "button", class: "btn-glow", disabled: true, onClick: async () => {
      if (autostart) await ctx.api.post("/api/settings", { autostart: autostart.checked });
      ctx.navigate("#/home");
    } }, t("welcome.finish"));
    show(logo(), stepper(3),
      h("div", { class: "welcome-body" },
        h("h1", { class: "page-title" }, t("welcome.syncTitle")),
        h("p", { class: "muted" }, t("welcome.syncBody")),
        h("div", { class: "progress" }, bar),
        label,
        autostart ? h("label", { for: "autostart", style: { display: "flex", gap: "10px", alignItems: "center", fontWeight: 600 } }, autostart, t("welcome.autostart")) : null,
        finish, errorBox));
    const tick = async () => {
      const s = await ctx.refreshStatus().catch(() => null);
      const sync = s?.sync;
      if (sync?.progress) {
        const pct = sync.progress.total ? Math.round((sync.progress.done / sync.progress.total) * 100) : 0;
        bar.style.width = `${pct}%`;
        label.textContent = t("welcome.syncProgress", { done: sync.progress.done, total: sync.progress.total });
      }
      if (sync?.state === "ok" && sync.lastSyncAt) {
        bar.style.width = "100%";
        label.textContent = t("welcome.syncDone", { n: sync.matchesStored });
        finish.disabled = false;
        return;
      }
      if (sync?.state === "auth_broken" || sync?.state === "network_error") {
        errorBox.textContent = t("welcome.loginError", { msg: sync.lastError ?? sync.state });
        finish.disabled = false;
      }
      pollTimer = setTimeout(tick, 2000);
    };
    tick();
  }

  function go(i, back = false, first = false) {
    if (!back && !first) trail.forward(step, i);
    step = i;
    clearTimeout(pollTimer);
    [landing, langStep, consentStep, loginStep, syncStep][step + 1]();
  }

  ctx.setLangOnly ??= async (l) => {
    const { setLang } = await import("../i18n.js");
    await setLang(l);
  };
  go(adding ? (ctx.status?.consent ? 2 : 1) : -1, false, true);
  return () => clearTimeout(pollTimer);
}
