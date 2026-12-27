// Settings: language, sync, updates, sessions and stop-loss, notifications, rotation alerts.
import { h, mount } from "../dom.js";
import { restoreButton } from "./backupui.js";
import { importCard, moveCard } from "./bringin.js";
import { getLang, t, langSelect } from "../i18n.js";
import { updateCard } from "../update.js";
import { fmtDateTime } from "../format.js";
import { L } from "./common.js";
import { qrSvg } from "../qr.js";
import { applyColors, applyTheme, COLORS, THEMES } from "../theme.js";
import { searchItems } from "../palette.js";
import { SECTIONS, settingsHere } from "../settings_index.js";
import { pageHead } from "./filterbar.js";
import { pauseScreen, showPause } from "./pause.js";
import { voiceCard } from "./voice.js";
import { microCard } from "./micro.js";
import { accessCard } from "./access.js";
import { statusCard } from "./dstatus.js";
import { videoCard } from "./video_setup.js";

const RULES = ["zones", "tower", "rainmaker", "clams"];
const MODES = ["x", "anarchy_series"];

/** The stop-loss sound: SPLATS's chime or the player's WAV/MP3, a test on the PC, back to the chime. */
function soundPicker(ctx) {
  const box = h("div", { class: "sound-pick" });
  const note = h("span", { class: "muted small-note", role: "status" });
  const file = h("input", { type: "file", accept: ".wav,.mp3,audio/wav,audio/mpeg", hidden: true });
  const draw = (st) => {
    mount(box,
      h("span", { class: "sound-name" }, st?.custom ? (st.name || t("settings.soundOwn")) : t("settings.soundSplats")),
      h("button", { type: "button", class: "btn-small", onClick: () => file.click() }, t("settings.soundChoose")),
      h("button", {
        type: "button", class: "btn-small",
        onClick: async () => {
          await ctx.api.post("/api/sound/test").catch(() => null);
          note.textContent = t("settings.soundTested");
        },
      }, t("settings.soundTest")),
      st?.custom
        ? h("button", { type: "button", class: "btn-small", onClick: async () => draw(await ctx.api.del("/api/sound").catch(() => st)) }, t("settings.soundReset"))
        : null,
      file, note);
  };
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    if (f.size > 2_000_000) {
      note.textContent = t("settings.soundTooBig");
      return;
    }
    try {
      draw(await ctx.api.upload(`/api/sound?name=${encodeURIComponent(f.name)}`, f));
      note.textContent = t("settings.soundSaved");
    } catch (e) {
      note.textContent = t(e.code === "sound_too_big" ? "settings.soundTooBig" : "settings.soundInvalid");
    }
  });
  ctx.api.get("/api/sound").then(draw).catch(() => draw(null));
  return box;
}

/** Each pair's own colours, whatever the current one (as css/tokens.css). */
const PAIRS = { lime: ["#D6F53D", "#FF8A4C"], mint: ["#3DF0C0", "#FF6FA8"], safe: ["#5CB8FF", "#FFB52E"] };

export async function render(root, ctx, arg) {
  const s = await ctx.api.get("/api/settings");
  const msg = h("span", { class: "dim", "aria-live": "polite" });
  const save = async (patch) => {
    try {
      Object.assign(s, await ctx.api.post("/api/settings", patch));
      msg.textContent = t("settings.saved");
    } catch {
      msg.textContent = t("common.error");
    }
  };
  const num = (value, min, max, onChange, label) => {
    const el = h("input", { class: "input small num", type: "number", min, max, value, "aria-label": label, style: { width: "84px" } });
    el.addEventListener("change", () => onChange(Number(el.value)));
    return el;
  };
  const windowSelect = (value, onChange) => {
    const el = h("select", { class: "input small", "aria-label": t("settings.window") },
      ["app", "browser"].map((v) => h("option", { value: v, selected: v === value ? true : null }, t(`settings.window_${v}`))));
    el.addEventListener("change", () => onChange(el.value));
    return el;
  };
  // 1.3.16: an on/off setting is a switch (the row's title says what it turns on); a box with its own text stays a box.
  const check = (checked, onChange, label) => {
    const el = h("input", { type: "checkbox", checked });
    el.addEventListener("change", () => onChange(el.checked));
    return label === t("settings.on")
      ? h("label", { class: "set-check switch" }, el, h("span", { class: "sr-only" }, label))
      : h("label", { class: "set-check" }, el, label);
  };
  const row = (label, control, help) =>
    h("div", { class: "set-row", "data-label": label }, h("div", {}, h("strong", {}, label), help ? h("p", { class: "muted set-help" }, help) : null), control);
  const sl = () => ({ ...s.stopLoss });
  // 1.3.18: the colours, first of the card and shown as small samples (black by default, the former purple).
  const themePicker = () => {
    const box = h("div", { class: "theme-pick", role: "radiogroup", "aria-label": t("settings.theme") });
    const draw = () => mount(box, ...THEMES.map((v) =>
      h("button", { type: "button", class: "theme-opt", role: "radio", "aria-checked": String(s.theme === v), "data-swatch": v,
        onClick: () => {
          if (s.theme === v) return;
          s.theme = applyTheme(v);
          draw();
          save({ theme: v });
        } },
        h("span", { class: "theme-sw", "aria-hidden": "true" }, h("span", { class: "sw-bar" }), h("span", { class: "sw-bar short" }), h("span", { class: "sw-dot" })),
        h("span", { class: "theme-name" }, t(`settings.theme_${v}`)))));
    draw();
    return box;
  };
  // 1.6: the pair of a win and a loss, shown as the badges of a match list; one is made for colour blindness.
  const colorPicker = () => {
    const box = h("div", { class: "theme-pick", role: "radiogroup", "aria-label": t("settings.colors") });
    const draw = () => mount(box, COLORS.map((v) =>
      h("button", { type: "button", class: "theme-opt", role: "radio", "aria-checked": String(s.colors === v),
        onClick: () => {
          if (s.colors === v) return;
          s.colors = applyColors(v);
          draw();
          save({ colors: v });
        } },
        h("span", { class: "pair-sw", "data-pair": v, "aria-hidden": "true" }, h("b", { style: { background: PAIRS[v][0] } }, t("common.winShort")), h("b", { style: { background: PAIRS[v][1] } }, t("common.lossShort"))),
        h("span", { class: "theme-name" }, t(`settings.colors_${v}`)))));
    draw();
    return box;
  };
  const general = h("section", { class: "card" },
      h("h2", {}, t("settings.general")),
      row(t("settings.theme"), themePicker(), t("settings.themeHelp")),
      row(t("settings.colors"), colorPicker(), t("settings.colorsHelp")),
      row(t("settings.events"), check(s.eventThemes, async (v) => {
        await save({ eventThemes: v });
        if (ctx.status?.settings) ctx.status.settings.eventThemes = v;
        ctx.refreshEvent?.();
      }, t("settings.on")), t("settings.eventsHelp")),
      row(t("settings.lang"), langSelect(h, getLang(), async (l) => {
        await ctx.api.post("/api/settings", { lang: l }).catch(() => {});
        ctx.setLang(l);
      }), t("settings.langHelp")),
      row(t("health.title"), h("a", { class: "btn-small", href: "#/health" }, t("bot.see")), t("health.row")),
      row(t("settings.syncInterval"), num(s.syncIntervalMin, 3, 15, (v) => save({ syncIntervalMin: v }), t("settings.syncInterval")), t("settings.syncIntervalHelp")),
      row(t("settings.autostart"), check(s.autostart, (v) => save({ autostart: v }), t("settings.on"))),
      // 1.3.14: how the launcher opens SPLATS (its own window, or a tab of the browser).
      row(t("settings.window"), windowSelect(s.window, (v) => save({ window: v })), t("settings.windowHelp")));
  const sessions = h("section", { class: "card" },
      h("h2", {}, t("settings.sessions")),
      row(t("settings.gap"), num(s.sessionGapMin, 10, 60, (v) => save({ sessionGapMin: v }), t("settings.gap")), t("settings.gapHelp")),
      row(t("settings.lossStreak"), h("div", { class: "set-inline" },
        check(s.stopLoss.lossStreakOn, (v) => save({ stopLoss: { ...sl(), lossStreakOn: v } }), t("settings.on")),
        num(s.stopLoss.lossStreak, 2, 10, (v) => save({ stopLoss: { ...sl(), lossStreak: v } }), t("settings.lossStreak"))), t("settings.lossStreakHelp")),
      row(t("pause.setting"), check(pauseScreen.get() === "on", (v) => { pauseScreen.set(v ? "on" : "off"); msg.textContent = t("settings.saved"); }, t("settings.on")), t("pause.settingHelp")),
      row(t("settings.xpDrop"), h("div", { class: "set-inline" },
        check(s.stopLoss.xpDropOn, (v) => save({ stopLoss: { ...sl(), xpDropOn: v } }), t("settings.on")),
        num(s.stopLoss.xpDrop, 10, 300, (v) => save({ stopLoss: { ...sl(), xpDrop: v } }), t("settings.xpDrop"))), t("settings.xpDropHelp")),
      row(t("settings.formStreak"), h("div", { class: "set-inline" },
        check(s.stopLoss.formOn, (v) => save({ stopLoss: { ...sl(), formOn: v } }), t("settings.on")),
        num(s.stopLoss.formStreak, 2, 10, (v) => save({ stopLoss: { ...sl(), formStreak: v } }), t("settings.formStreak"))), t("settings.formStreakHelp")),
      row(t("settings.ideal"), check(s.stopLoss.idealOn, (v) => save({ stopLoss: { ...sl(), idealOn: v } }), t("settings.on")), t("settings.idealHelp")),
      row(t("settings.lossSound"), h("div", { class: "set-inline" }, check(s.lossSound, (v) => save({ lossSound: v }), t("settings.on")), soundPicker(ctx)),
        t("settings.lossSoundHelp")),
      row(t("settings.unlockSound"), h("div", { class: "set-inline" }, check(s.unlockSound, (v) => save({ unlockSound: v }), t("settings.on")),
        h("button", { type: "button", class: "btn-small", onClick: async () => {
          await ctx.api.post("/api/sound/test?kind=unlock").catch(() => null);
          msg.textContent = t("settings.soundTested");
        } }, t("settings.soundTest"))), t("settings.unlockSoundHelp")),
      row(t("settings.weekNotice"), check(s.weekNotice, (v) => save({ weekNotice: v }), t("settings.on")), t("settings.weekNoticeHelp")),
      row(t("settings.focus"), check(s.focus, (v) => save({ focus: v }), t("settings.on")), t("settings.focusHelp")),
      row(t("settings.notify"), check(s.notify, (v) => save({ notify: v }), t("settings.on")), t("settings.notifyHelp")));
  const alerts = h("section", { class: "card" },
      h("h2", {}, t("settings.rotationAlerts")),
      h("p", { class: "muted set-help" }, t("settings.rotationAlertsHelp")),
      h("div", { class: "set-grid" }, MODES.map((m) =>
        h("div", {}, h("strong", {}, t(`modes.${m}`)),
          RULES.map((r) => check(s.rotationAlerts.includes(`${m}:${r}`), (v) => {
            const key = `${m}:${r}`;
            const next = v ? [...new Set([...s.rotationAlerts, key])] : s.rotationAlerts.filter((x) => x !== key);
            save({ rotationAlerts: next });
          }, t(`rules.${r}`)))))),
      row(t("settings.bestMapAlerts"), check(s.bestMapAlerts, (v) => save({ bestMapAlerts: v }), t("settings.on")), t("settings.bestMapAlertsHelp")));
  // 1.4: one section at a time, its own address (#/settings/sessions), and a search over every setting.
  const cards = {
    general: () => [general, accessCard(ctx, s, { row, check, save })],
    sessions: () => [sessions, pausePreview(ctx, () => s.stopLoss.lossStreak)],
    voice: () => [voiceCard(ctx, s, { row, check, save }), microCard(ctx, s, { row, check, save })],
    rotations: () => alerts,
    backup: () => [backupCard(ctx), ctx.status?.readOnly ? null : [moveCard(ctx), importCard(ctx)]],
    phone: () => phoneCard(ctx),
    videos: () => videoCard(ctx, { row, check }),
    share: async () => [await statusCard(ctx, s, { row, check, save }), await discordCard(ctx), overlayCard()],
    patches: () => patchesCard(s, save, msg),
    updates: () => updateCard(ctx),
  };
  let current = cards[arg] ? arg : "general";
  const body = h("div", { class: "sets-body" });
  const nav = h("nav", { class: "sets-nav", "aria-label": t("sets.nav") }, SECTIONS.filter((x) => !(ctx.status?.readOnly && x.id === "videos")).map((x) =>
    h("button", { type: "button", "data-id": x.id, onClick: () => open(x.id) }, t(x.key))));
  const search = h("input", { class: "input sets-q", type: "search", placeholder: t("sets.search"), "aria-label": t("sets.search"), autocomplete: "off" });
  const index = settingsHere(ctx.status).map((x) => ({ group: "settings", ...x, label: t(x.key), also: [x.help ? t(x.help, x.vars) : "", t(SECTIONS.find((y) => y.id === x.section).key)].join(" ") }));
  /** Shows a section; `label`: the setting to bring into view (from a search). */
  const open = async (id, label = null) => {
    current = id;
    search.value = "";
    history.replaceState(null, "", `#/settings/${id}`);
    for (const b of nav.children) b.setAttribute("aria-current", b.dataset.id === id ? "page" : "false");
    const content = await cards[id]();
    if (current !== id) return;
    mount(body, content);
    const el = label ? [...body.querySelectorAll("[data-label]")].find((x) => x.dataset.label === label) : null;
    if (!el) return;
    el.classList.add("found");
    el.scrollIntoView({ block: "center" });
    el.querySelector("input, select, button")?.focus({ preventScroll: true });
  };
  search.addEventListener("input", () => {
    const q = search.value.trim();
    if (!q) return open(current);
    const found = searchItems(index, q, 12)[0]?.items ?? [];
    mount(body, h("section", { class: "card" }, found.length
      ? h("div", { class: "sets-found" }, found.map((x) => h("button", { type: "button", onClick: () => open(x.section, x.label) },
        h("strong", {}, x.label), h("span", { class: "muted" }, t(SECTIONS.find((y) => y.id === x.section).key)), x.help ? h("span", { class: "dim" }, t(x.help, x.vars)) : null)))
      : h("p", { class: "muted" }, t("sets.none", { q }))));
  });
  mount(root,
    pageHead(t("settings.title"), h("div", { class: "head-side" }, msg, search)),
    h("div", { class: "sets" }, nav, body));
  const asked = ctx.showSetting ?? null; // from the search of the whole app
  ctx.showSetting = null;
  await open(current, asked);
}

/** What a losing streak shows (1.4), small, with the threshold set beside it; and the real screen, sped up. */
function pausePreview(ctx, streak) {
  const title = () => t("session.lossStreak", { n: streak() });
  const mini = h("div", { class: "pz-mini", "aria-hidden": "true" });
  const draw = () => mount(mini, h("strong", {}, title()), h("span", {}, "4:12"));
  draw();
  const card = h("section", { class: "card" }, h("h2", {}, t("sets.preview")), mini,
    h("div", {}, h("button", { type: "button", class: "btn-small", onClick: () => showPause(ctx, { title: title(), demo: true }) }, t("sets.previewOpen"))),
    h("p", { class: "muted small-note", style: { margin: 0 } }, t("sets.previewNote")));
  card.addEventListener("pointerenter", draw);
  return card;
}

async function phoneCard(ctx) {
  const box = h("div", {});
  const draw = (p) => {
    const toggle = h("input", { type: "checkbox", checked: p.enabled, onChange: async () => draw(await ctx.api.post("/api/phone", { enabled: toggle.checked })) });
    // mount, not replaceChildren: it skips the null and flattens the list (they showed as "null[object …]").
    mount(box,
      h("label", { class: "check" }, toggle, t("phone.enable")),
      p.error ? h("p", { class: "error", style: { margin: 0 } }, p.error === "port_in_use" ? t("phone.portInUse") : t("common.error", { msg: p.error })) : null,
      p.enabled && p.running
        ? [
          h("p", { class: "muted set-help" }, p.links.length ? t("phone.open") : t("phone.noNetwork")),
          p.links.map((l) => [
            h("div", { class: "patch-row" }, h("code", { class: "url-box" }, l),
              h("button", { type: "button", class: "btn-small", onClick: (e) => navigator.clipboard?.writeText(l).then(() => (e.target.textContent = t("overlay.copied"))) }, t("overlay.copy"))),
            // 1.3.15: the same link as a QR code, for the phone's camera.
            h("div", { class: "qr-row" }, qrSvg(h, l, 132, t("phone.qrLabel")), h("p", { class: "muted small-note" }, t("phone.qr"))),
          ]),
          h("button", { type: "button", class: "btn-small", onClick: async () => draw(await ctx.api.post("/api/phone", { newKey: true })) }, t("phone.newKey")),
        ]
        : null);
  };
  draw(await ctx.api.get("/api/phone"));
  return h("section", { class: "card" }, h("h2", {}, t("phone.title")), h("p", { class: "muted set-help" }, t("phone.help")), box);
}

/** 1.6: OBS has its own page, in the menu of the profile picture. The address of before still works. */
function overlayCard() {
  const url = `${location.origin}/overlay.html`;
  return h("section", { class: "card" },
    h("h2", {}, t("studio.title")),
    h("p", { class: "muted set-help" }, t("studio.fromSettings")),
    h("div", {}, h("a", { class: "btn-small primary", href: "#/studio" }, t("studio.open"))),
    h("p", { class: "muted small-note", style: { margin: 0 } }, t("studio.oldBar")),
    h("div", { class: "patch-row" }, h("code", { class: "url-box" }, url),
      h("button", { type: "button", class: "btn-small", onClick: (e) => navigator.clipboard?.writeText(url).then(() => (e.target.textContent = t("overlay.copied"))) }, t("overlay.copy"))));
}

async function discordCard(ctx) {
  const d = await ctx.api.get("/api/discord");
  const msg = h("p", { class: "muted", role: "status", style: { margin: 0 } });
  const url = h("input", { class: "input", type: "password", autocomplete: "off", placeholder: d.configured ? t("discord.keep", { hint: d.hint }) : "https://discord.com/api/webhooks/…", "aria-label": t("discord.url") });
  const recap = h("input", { type: "checkbox", checked: d.recap });
  const hide = h("input", { type: "checkbox", checked: d.hideName });
  const save = async (extra = {}) => {
    try {
      const body = { recap: recap.checked, hideName: hide.checked, ...extra };
      if (url.value.trim()) body.webhook = url.value;
      const r = await ctx.api.post("/api/discord", body);
      url.value = "";
      url.placeholder = r.configured ? t("discord.keep", { hint: r.hint }) : "https://discord.com/api/webhooks/…";
      msg.textContent = r.configured ? t("discord.saved") : t("discord.removed");
    } catch (e) {
      msg.textContent = e.code === "bad_webhook" ? t("discord.bad") : t("common.error", { msg: e.message });
    }
  };
  return h("section", { class: "card" },
    h("h2", {}, t("discord.title")),
    // 1.9.3: the bot does all of this, and much more, on a page of its own.
    ctx.status?.readOnly ? null : h("div", { class: "set-row", "data-label": t("bot.bot") }, h("div", {}, h("strong", {}, t("bot.fromSettings")), h("p", { class: "muted set-help" }, t("bot.fromHelp"))), h("a", { class: "btn-small primary", href: "#/discord", style: { display: "inline-flex", alignItems: "center" } }, t("news.open"))),
    h("p", { class: "muted set-help" }, t("discord.help")),
    url,
    h("label", { class: "check" }, recap, t("discord.recap")),
    h("label", { class: "check" }, hide, t("discord.hide")),
    h("div", { class: "patch-row" },
      h("button", { type: "button", class: "btn-small primary", onClick: () => save() }, t("team.save")),
      h("button", { type: "button", class: "btn-small", onClick: async () => {
        msg.textContent = t("discord.sending");
        try {
          await ctx.api.post("/api/discord/test", {});
          msg.textContent = t("discord.sent");
        } catch (e) {
          msg.textContent = e.code === "no_webhook" ? t("discord.none") : e.code === "no_session" ? t("discord.noSession") : t("discord.failed");
        }
      } }, t("discord.test")),
      d.configured ? h("button", { type: "button", class: "btn-small danger", onClick: () => save({ webhook: "" }) }, t("discord.remove")) : null),
    msg);
}

function backupCard(ctx) {
  return h("section", { class: "card" },
    h("h2", {}, t("backup.title")),
    h("p", { class: "muted set-help" }, t("backup.help")),
    h("div", { class: "patch-row" },
      h("a", { class: "btn-small primary", href: "/api/backup", download: "" }, t("backup.download")),
      h("a", { class: "btn-small", href: "/api/export.csv", download: "" }, t("backup.csv"))),
    restoreButton(ctx, () => ctx.refreshStatus?.()),
    copyBox(ctx));
}

/**
 * 1.3.15: the weekly backup also copied off the PC (OneDrive, a USB key): if the disk dies or Windows is
 * reinstalled, the history is still there (SplatNet only keeps the latest 50 matches of each kind).
 */
function copyBox(ctx) {
  const box = h("div", { class: "copy-box" });
  const draw = async (note = null, bad = false) => {
    const c = await ctx.api.get("/api/backup/copy").catch(() => null);
    if (!c) return;
    const input = h("input", { class: "input", value: c.dir ?? "", placeholder: c.suggest ?? "D:\\SPLATS", "aria-label": t("backup.copyDir"), spellcheck: "false" });
    const save = async (dir) => {
      try {
        await ctx.api.post("/api/backup/copy", { dir });
        draw(dir ? t("backup.copySaved") : t("backup.copyRemoved"));
      } catch (e) {
        const known = ["notAbsolute", "notFound", "notWritable", "insideData"].includes(e.code);
        draw(t(`backup.copyErr.${known ? e.code : "notFound"}`), true);
      }
    };
    const status = c.error
      ? h("p", { class: "neg small-note" }, t("backup.copyFailed", { date: fmtDateTime(c.error.at, L()) }))
      : c.at
      ? h("p", { class: "ok small-note" }, t("backup.copyLast", { date: fmtDateTime(c.at, L()) }))
      : c.dir
      ? h("p", { class: "muted small-note" }, t("backup.copyPending"))
      : null;
    mount(box,
      h("h3", {}, t("backup.copyTitle")),
      h("p", { class: "muted set-help" }, t("backup.copyHelp", { n: 50 })),
      h("div", { class: "copy-row" },
        input,
        h("button", { type: "button", class: "btn-small primary", onClick: () => save(input.value.trim() || null) }, t("backup.copySave")),
        c.suggest && c.dir !== c.suggest
          ? h("button", { type: "button", class: "btn-small", onClick: () => { input.value = c.suggest; save(c.suggest); } }, t("backup.copyOneDrive"))
          : null),
      c.dir
        ? h("div", { class: "patch-row" },
          h("button", { type: "button", class: "btn-small", onClick: async (ev) => {
            ev.currentTarget.disabled = true;
            const r = await ctx.api.post("/api/backup/copy/now").catch((e) => e.data);
            draw(r?.ok ? t("backup.copyDone") : t("backup.copyFailedNow"), !r?.ok);
          } }, t("backup.copyNow")),
          h("button", { type: "button", class: "btn-small", onClick: () => save(null) }, t("backup.copyRemove")))
        : null,
      status,
      note ? h("p", { class: [bad ? "neg" : "ok", "small-note"], role: "status" }, note) : null);
  };
  draw();
  return box;
}

function patchesCard(s, save, msg) {
  const list = h("div", {});
  const drawList = () => {
    list.replaceChildren(...s.patches.map((p) =>
      h("div", { class: "patch-row" },
        h("code", {}, p.version), h("span", { class: "dim" }, p.date),
        h("button", { type: "button", class: "btn-small", onClick: async () => {
          await save({ patches: s.patches.filter((x) => x.version !== p.version) });
          drawList();
        } }, t("settings.patchRemove")))));
  };
  drawList();
  const version = h("input", { class: "input small", placeholder: "12.1.0", "aria-label": t("settings.patchVersion"), style: { width: "96px" } });
  const date = h("input", { class: "input small", type: "date", "aria-label": t("settings.patchDate"), style: { width: "150px" } });
  const add = h("button", { type: "button", class: "btn-small", onClick: async () => {
    const v = version.value.trim(), d = date.value;
    if (!/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(v) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      msg.textContent = t("settings.patchBad");
      return;
    }
    await save({ patches: [...s.patches.filter((x) => x.version !== v), { version: v, date: d }] });
    version.value = "";
    date.value = "";
    drawList();
  } }, t("settings.patchAdd"));
  return h("section", { class: "card" },
    h("h2", {}, t("settings.patches")),
    h("p", { class: "muted set-help" }, t("settings.patchesHelp")),
    list,
    h("div", { class: "patch-row" }, version, date, add));
}
