import { h, mount } from "../dom.js";
import { restoreButton } from "./backupui.js";
import { getLang, t, langSelect } from "../i18n.js";
import { doorsOf, playedModes, stepTrail } from "../welcomeflow.js";
import { getLang as L } from "../i18n.js";
import { fmtNum } from "../format.js";
import { verdictOf } from "./health.js";

const STEPS = ["stepLang", "stepConsent", "stepLogin", "stepSync"];

// 1.3.16: the art (app/ui/art): a colour background (CSS) and the characters on top, framed by the CSS per screen size.
function art() {
  return h("div", { class: "welcome-art", "aria-hidden": "true" },
    h("img", { class: "welcome-chars", src: "art/welcome-chars.webp", alt: "" }));
}

function stepper(i) {
  return h("ol", { class: "steps", "aria-label": t("welcome.steps") },
    STEPS.map((s, k) => h("li", { class: k < i ? "done" : k === i ? "current" : null, "aria-current": k === i ? "step" : null }, h("span", {}), `${k + 1} · ${t(`welcome.${s}`)}`)));
}

/** The one step everybody misses: a right-click, drawn. Our own drawing, not Nintendo's page. */
function rightClick() {
  return h("div", { class: "wl-draw", "aria-hidden": "true" },
    h("span", { class: "wl-pill" }, t("welcome.pick")),
    h("div", { class: "wl-menu" }, h("span", {}, t("welcome.menuOpen")), h("span", { class: "on" }, t("welcome.menuCopy"))),
    h("svg", { class: "wl-mouse", width: 34, height: 46, viewBox: "0 0 34 46" },
      h("path", { d: "M17 1.500h1A14.500 14.500 0 0 1 32.500 16v4H17z", fill: "var(--win)" }),
      h("rect", { x: 1.5, y: 1.5, width: 31, height: 43, rx: 15.5, fill: "none", stroke: "currentColor", "stroke-width": 2.5 }), h("path", { d: "M17 2v18M2 20h30", fill: "none", stroke: "currentColor", "stroke-width": 2.5 })));
}

/** What went wrong, in words that say what to do; never an internal message when the cause is known. */
function explain(e) {
  const c = e.data?.cause;
  if (e.code === "bad_link") return t("welcome.badLink");
  if (e.code === "expired") return t("welcome.expired");
  if (c === "signed_out" || c === "changed") return t("welcome.linkUsed");
  if (c && c !== "unknown") return `${t(`health.${c}.t`)}. ${t(`health.${c}.w`)}`;
  return t("welcome.loginError", { msg: e.code ?? e.message });
}

/** 1.9.4: what the first matches already say (app/analyze/first_facts.ts), in a few words and one line. */
function factText(f) {
  const n1 = (v) => fmtNum(v, 1, L());
  switch (f.kind) {
    case "deaths": return [t("welcome.fact.deaths", { n: n1(f.mine) }), t("welcome.fact.deathsX", { weapon: f.weaponName, n: n1(f.theirs) })];
    case "mode": return [t("welcome.fact.mode", { w: f.wins, l: f.losses, rule: t(`rules.${f.rule}`) }), f.most ? t("welcome.fact.modeX", { most: t(`rules.${f.most}`) }) : t("welcome.fact.modeSame")];
    case "again": return [t("welcome.fact.again", { name: f.name, n: f.n }), t("welcome.fact.againX", { lost: f.lost })];
    case "streak": return [t("welcome.fact.streak", { n: f.n }), t("welcome.fact.streakX")];
    default: return [t("welcome.fact.ko", { n: f.n }), t("welcome.fact.koX", { wins: f.wins })];
  }
}

export async function render(root, ctx, arg) {
  const adding = arg === "add"; // "#/welcome/add": log in one more Nintendo account
  const again = arg === "again" && ctx.status?.consent; // "#/welcome/again": the sign-in ran out, straight to it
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
        oldPc(),
        restoredNote),
      h("div", { style: { marginTop: "auto" } }, stepper(-1)),
      h("div", { class: "between dim", style: { fontSize: "12px", fontWeight: 600 } }, h("span", {}, t("app.notAffiliated")), ctx.status?.demo ? h("span", { class: "badge" }, t("app.demoBadge")) : null));
  }

  /** 1.9.4: this PC is the new one: a code to type on the old one, and everything comes across. */
  function oldPc() {
    const box = h("div", {}), go = h("button", { type: "button", class: "link-btn wl-old", onClick: async () => {
      const { movePart } = await import("./bringin.js");
      box.replaceChildren(movePart(ctx, { only: "to", onDone: () => restoredNote.replaceChildren(t("backup.restoredLogin")) }));
    } }, t("move.fromOld"));
    box.append(go);
    return box;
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
    let busy = false;
    const check = async () => {
      if (busy) return;
      busy = submit.disabled = true;
      errorBox.textContent = "";
      submit.textContent = t("welcome.checking");
      try {
        await ctx.api.post("/api/setup/login/finish", { callbackUrl: input.value });
        await ctx.refreshStatus();
        go(3);
      } catch (e) {
        errorBox.textContent = explain(e);
        // This link is spent: the field is ready for the next one.
        if (e.data?.cause === "signed_out") input.value = "";
      } finally {
        busy = submit.disabled = false;
        submit.textContent = t("welcome.validate");
      }
    };
    // The right link needs no button; a wrong one is told as soon as it is pasted.
    input.addEventListener("paste", () => setTimeout(() => input.value.trim() && check()));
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
        h("p", {}, t("welcome.loginStep2")), rightClick(), h("p", { class: "muted wl-note" }, t("welcome.noClick")),
        h("form", { style: { display: "flex", flexDirection: "column", gap: "12px" }, onSubmit: (e) => (e.preventDefault(), check()) },
          h("div", { class: "field" }, h("label", { for: "cb" }, `${t("welcome.loginStep3")} ${t("welcome.pasteLabel")}`), input, h("small", { class: "muted" }, t("welcome.autoCheck"))),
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
      if (sync?.state === "ok" && sync.lastSyncAt) return readyStep(autostart);
      if (sync?.cause) {
        const v = verdictOf(sync);
        errorBox.textContent = `${t(`health.${v}.t`)}. ${t(`health.${v}.w`)} ${t(`health.${v}.d`)}`;
        finish.disabled = false;
      } else errorBox.textContent = "";
      pollTimer = setTimeout(tick, 2000);
    };
    tick();
  }

  /** The matches are in: what was found, and three places to start from, chosen for what this player plays. */
  async function readyStep(autostart) {
    const n = ctx.status.sync.matchesStored, plays = ctx.status.plays;
    const facts = n ? (await ctx.api.get("/api/first-facts").catch(() => null))?.facts ?? [] : [];
    const leaveTo = (hash) => async () => {
      if (autostart) await ctx.api.post("/api/settings", { autostart: autostart.checked }).catch(() => null);
      ctx.navigate(hash);
    };
    show(logo(), stepper(4),
      h("div", { class: "welcome-body" },
        h("h1", { class: "page-title", role: "status" }, n ? t("welcome.syncDone", { n: fmtNum(n, 0, L()) }) : t("welcome.ready")),
        n ? h("div", { class: "wl-found" }, playedModes(plays).map((m) => h("span", {}, t(`modes.${m}`), " ", h("strong", { class: "num" }, plays[m])))) : h("p", {}, t("welcome.none")),
        facts.length ? [h("h2", { class: "wl-where" }, t(facts.length === 3 ? "welcome.facts" : "welcome.factsFew")), h("div", { class: "wl-facts" }, facts.map((f) => h("div", {}, factText(f).map((x, i) => h(i ? "p" : "strong", {}, x)))))] : null,
        h("p", { class: "muted" }, t("welcome.leaveOn")),
        autostart ? h("label", { for: "autostart", style: { display: "flex", gap: "10px", alignItems: "center", fontWeight: 600 } }, autostart, t("welcome.autostart")) : null,
        h("h2", { class: "wl-where" }, t("welcome.where")),
        h("div", { class: "wl-doors" }, doorsOf(plays).map((k) => h("button", { type: "button", onClick: leaveTo(`#/${k}`) }, h("strong", {}, k === "achievements" ? t("ach.title") : k === "settings" ? t("settings.title") : t(`nav.${k}`)), h("span", {}, t(`welcome.go.${k}`))))),
        h("button", { type: "button", class: "btn-glow", onClick: leaveTo("#/home") }, t("welcome.finish"))));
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
  go(again ? 2 : adding ? (ctx.status?.consent ? 2 : 1) : -1, false, true);
  return () => clearTimeout(pollTimer);
}
