// Search everything (1.4), with Ctrl+K or the header's button: your weapons and what to do with them, the maps with
// your win %, the players you met, the pages, the settings. Arrows, Enter, Escape. The matching is in palette.js.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { pct } from "./common.js";
import { img, initials, weaponIcon } from "../img.js";
import { searchItems } from "../palette.js";
import { SECTIONS, settingsHere } from "../settings_index.js";
import { levelClass, sumWr } from "../reliability.js";
import { applyColors, applyTheme, COLORS, THEMES } from "../theme.js";
import { canMini, openMini } from "../mini.js";
import { canAsk, isQuestion, micButton, talkBox } from "./ask.js";

const ICONS = {
  page: "M5 4h9l5 5v11H5zM14 4v5h5", chart: "M5 19v-6M12 19V5M19 19v-9", list: "M4 7h16M4 12h16M4 17h10", filter: "M4 7h16M7 12h10M10 17h4",
  gear: "M4 8h9M17 8h3M4 16h3M11 16h9M15 8a2 2 0 1 0 0-.01M9 16a2 2 0 1 0 0-.01", sync: "M20 11a8 8 0 0 0-14-5L4 8M4 3v5h5M4 13a8 8 0 0 0 14 5l2-2M20 21v-5h-5", wave: "M2.5 14c2.4-5 4.7-5 7 0s4.7 5 7 0 3.6-4.4 5-3",
  talk: "M4 5h16v11h-9l-5 4v-4H4zM8 9.5h8M8 12.5h5",
};
const glyph = (name) => h("span", { class: "pal-ico", "aria-hidden": "true" },
  h("svg", { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }, h("path", { d: ICONS[name] })));

/** Pages that hold the shared filter bar: a weapon can narrow them on the spot. */
const FILTERED = ["analysis", "history", "maps"];

let closeOpen = null;

/** @param {{ view: string, reload: () => void, resync: () => void, tell: (title: string, body: string) => void }} app what only the shell can do */
export async function openPalette(ctx, app) {
  if (closeOpen) return closeOpen();
  const back = document.activeElement;
  const go = (hash) => () => ctx.navigate(hash);
  const withWeapon = (id, hash) => () => {
    ctx.setWeapon(id);
    if (location.hash === hash) app.reload();
    else ctx.navigate(hash);
  };
  const page = (hash, label, sub = null, icon = "page") => ({ group: "pages", label, also: sub, sub, lead: () => glyph(icon), run: go(hash) });
  const setting = (x) => ({ group: "pages", label: t(x.key), sub: `${t("settings.title")} · ${t(SECTIONS.find((s) => s.id === x.section).key)}`, also: t("settings.title"), lead: () => glyph("gear"),
    run: () => {
      ctx.showSetting = t(x.key);
      if (location.hash === `#/settings/${x.section}`) app.reload();
      else ctx.navigate(`#/settings/${x.section}`);
    } });
  const an = t("nav.analysis");
  const pages = [
    ...["home", "rotations", "sessions", "xp", "maps", "analysis", "team", "history"].map((v) => page(`#/${v}`, t(`nav.${v}`))),
    page("#/analysis/retenir", t("analysis.tabRetenir"), an, "chart"), page("#/analysis/perf", t("analysis.tabPerf"), an, "chart"),
    page("#/analysis/matchups", t("analysis.tabMatchups"), an, "chart"), page("#/analysis/builds", t("analysis.tabBuilds"), an, "chart"),
    page("#/analysis/review", t("analysis.tabReview"), an, "chart"), page("#/prep", t("prep.title"), t("nav.team")), page("#/studio", t("studio.title"), t("settings.title")),
    ...(ctx.status?.readOnly ? [] : [page("#/discord", t("discord.title"), t("bot.bot"))]),
    page("#/week/day-0", t("week.titleDay"), t("nav.sessions"), "wave"), page("#/week/week-0", t("week.title"), t("nav.sessions"), "wave"),
    page("#/week/month-0", t("week.titleMonth"), t("nav.sessions"), "wave"), page("#/week/season-0", t("week.titleSeason"), t("nav.sessions"), "wave"),
    page("#/profile", t("profile.title")), page("#/achievements", t("ach.title"), t("profile.title")), page("#/achievements/records", t("records.title"), t("ach.title")),
    page("#/achievements/season", t("hub.season"), t("ach.title")), page("#/achievements/mastery", t("hub.mastery"), t("ach.title")), page("#/achievements/badges", t("hub.badges"), t("ach.title")), page("#/achievements/all", t("hub.all"), t("ach.title")), page("#/settings", t("settings.title"), null, "gear"),
  ];
  const actions = [
    { group: "actions", label: t("pal.lastSession"), lead: () => glyph("wave"), run: async () => {
      const s = (await ctx.api.get("/api/sessions?limit=1"))[0];
      if (s) ctx.navigate(`#/session/${s.id}`);
    } },
    { group: "actions", label: t("pal.lastMatch"), lead: () => glyph("list"), run: async () => {
      const m = (await ctx.api.get("/api/matches?limit=1")).items[0];
      if (m) ctx.navigate(`#/match/${encodeURIComponent(m.key)}`);
    } },
    canMini() ? { group: "actions", label: t("mini.title"), sub: t("mini.help"), lead: () => glyph("list"), run: () => openMini(ctx) } : null,
    { group: "actions", label: t("header.resync"), lead: () => glyph("sync"), run: () => app.resync() },
    ...THEMES.map((v) => ({ group: "actions", label: `${t("settings.theme")} : ${t(`settings.theme_${v}`)}`, lead: () => glyph("gear"), run: () => {
      applyTheme(v);
      ctx.api.post("/api/settings", { theme: v }).catch(() => {});
    } })),
    ...COLORS.map((v) => ({ group: "actions", label: `${t("settings.colors")} : ${t(`settings.colors_${v}`)}`, lead: () => glyph("gear"), run: () => {
      applyColors(v);
      ctx.api.post("/api/settings", { colors: v }).catch(() => {});
    } })),
  ].filter(Boolean);
  let weapons = [], maps = [], players = [], shown = [], active = 0, seq = 0, timer = 0;

  const helper = canAsk(ctx.status), hint = t(helper ? "pal.placeholderAsk" : "pal.placeholder");
  const input = h("input", { class: "pal-q", type: "text", placeholder: hint, "aria-label": t("pal.placeholder"), autocomplete: "off", spellcheck: "false", role: "combobox", "aria-expanded": "true", "aria-controls": "pal-list", "aria-autocomplete": "list" });
  const list = h("div", { class: "pal-list", id: "pal-list", role: "listbox", "aria-label": t("pal.open") });
  const key = (k) => h("kbd", {}, k);
  const talk = helper ? talkBox(ctx, { clear: () => (input.value = "", draw(), input.focus()), close: () => close(), gone: (text) => app.tell("SPLATS", text) }) : null;
  const box = h("div", { class: "pal", role: "dialog", "aria-modal": "true", "aria-label": t("pal.open") },
    h("div", { class: "pal-head" },
      h("svg", { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "var(--win)", "stroke-width": 2.4, "stroke-linecap": "round", "aria-hidden": "true" }, h("path", { d: "M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M16 16l4.5 4.5" })),
      input, micButton(ctx, input), h("button", { type: "button", class: "pal-esc", onClick: () => close(), "aria-label": t("common.close") }, t("pal.kEsc"))),
    talk?.box, list,
    h("div", { class: "pal-foot" }, h("span", {}, key("↑"), key("↓"), t("pal.choose")), h("span", {}, key(t("pal.kEnter")), t("pal.enter")), h("span", {}, key(t("pal.kCtrl")), key("K"), t("pal.anywhere"))));
  const backdrop = h("div", { class: "pal-back", onPointerdown: (e) => e.target === backdrop && close() }, box);
  const close = () => {
    clearTimeout(timer);
    backdrop.remove();
    document.body.classList.remove("modal-open");
    closeOpen = null;
    back?.focus?.();
  };
  closeOpen = close;

  const run = (item) => {
    if (item?.stay) return item.run();
    close();
    item?.run();
  };
  const mark = (i) => {
    active = Math.max(0, Math.min(shown.length - 1, i));
    list.querySelectorAll("[role=option]").forEach((el, k) => {
      el.setAttribute("aria-selected", k === active ? "true" : "false");
      if (k === active) el.scrollIntoView({ block: "nearest" });
    });
    input.setAttribute("aria-activedescendant", shown.length ? `pal-${active}` : "");
  };
  const draw = () => {
    const q = input.value.trim();
    // Nothing typed: where to go and what to do. Else the weapons found first, with what the best one opens.
    const groups = q
      ? searchItems([...weapons, ...maps, ...players, ...pages, ...settingsHere(ctx.status).map(setting), ...actions], q, { weapons: 4, maps: 4, players: 5, pages: 6, actions: 3 })
      : [{ group: "pages", items: pages.slice(0, 8) }, { group: "actions", items: actions.slice(0, 3) }];
    const w = groups[0]?.group === "weapons" ? groups[0].items[0] : null;
    if (w) {
      const more = [
        { label: t("pal.buildsWith", { weapon: w.label }), sub: an, lead: () => glyph("chart"), run: withWeapon(w.id, "#/analysis/builds") },
        { label: t("pal.matchesWith", { weapon: w.label }), sub: t("nav.history"), lead: () => glyph("list"), run: withWeapon(w.id, "#/history") },
        FILTERED.includes(app.view) ? { label: t("pal.filterWith", { weapon: w.label }), sub: t("pal.keepFilters"), lead: () => glyph("filter"), run: () => { ctx.setWeapon(w.id); app.reload(); } } : null,
      ].filter(Boolean);
      const acts = groups.find((g) => g.group === "actions");
      if (acts) acts.items = [...more, ...acts.items];
      else groups.push({ group: "actions", items: more });
    }
    // 1.9.2: a question goes to SPLATS first; a name is looked for first.
    if (talk && q) {
      const one = { group: "ask", items: [{ label: t("pal.askThis", { q }), sub: t("pal.askSub"), lead: () => glyph("talk"), stay: true, run: () => talk.ask(q) }] };
      if (isQuestion(q) || talk.talking() || !groups.length) groups.unshift(one);
      else groups.push(one);
    }
    // While they talk, the rest leaves the room to the answers.
    if (talk?.talking() && !q) groups.length = 0;
    shown = groups.flatMap((g) => g.items);
    let i = 0;
    mount(list, shown.length
      ? groups.map((g) => [h("p", { class: "pal-group", role: "presentation" }, t(`pal.${g.group}`)), g.items.map((item) => {
        const k = i++;
        return h("div", { class: "pal-item", "data-group": g.group, role: "option", id: `pal-${k}`, "aria-selected": "false", onPointermove: () => active !== k && mark(k), onClick: () => run(item) },
          item.lead(), h("span", { class: "pal-text" }, h("strong", {}, item.label), item.sub ? h("span", {}, item.sub) : null), item.end ? h("span", { class: "pal-end num" }, item.end()) : null);
      })])
      : q ? h("p", { class: "muted pal-none" }, t("pal.none", { q })) : h("p", { class: "muted pal-none" }, t("pal.askMore")));
    mark(0);
  };
  const askPlayers = () => {
    clearTimeout(timer);
    const q = input.value.trim(), mine = ++seq;
    if (q.length < 2) {
      players = [];
      return;
    }
    timer = setTimeout(async () => {
      const r = await ctx.api.get(`/api/players?q=${encodeURIComponent(q)}`).catch(() => []);
      if (mine !== seq || !box.isConnected) return;
      // The server already matched the name: the typed text is added so the shared matching keeps them.
      players = r.map((p) => ({ group: "players", label: p.nameId ? `${p.name} #${p.nameId}` : p.name, also: q, sub: t("search.meta", { n: p.encounters, w: p.with, a: p.against }),
        lead: () => h("span", { class: "pal-ico" }, initials(p.name).slice(0, 1)), run: go(`#/player/${encodeURIComponent(p.id)}`) }));
      const keep = active;
      draw();
      mark(keep);
    }, 180);
  };
  input.addEventListener("input", () => {
    draw();
    askPlayers();
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") mark(active + 1);
    else if (e.key === "ArrowUp") mark(active - 1);
    else if (e.key === "Enter" && e.target === input) run(shown[active]);
    else if (e.key === "Tab") {
      // The field and the buttons of the box, one after the other: the focus stays in it.
      const stops = [input, ...box.querySelectorAll("button")], i = stops.indexOf(document.activeElement);
      stops[(i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
  document.body.append(backdrop);
  document.body.classList.add("modal-open");
  draw();
  input.focus();

  // Your weapons and maps, once per opening: the list is there at once, these join it when they answer.
  ctx.weapons ??= await ctx.api.get("/api/weapons").catch(() => []);
  const heat = await ctx.api.get("/api/heatmap?group=all").catch(() => null);
  if (!box.isConnected) return;
  weapons = ctx.weapons.map((w) => ({ group: "weapons", id: w.id, label: w.name, sub: t("common.matches", { n: w.n }), lead: () => weaponIcon(w.img, w.name, 34), run: withWeapon(w.id, "#/analysis/perf") }));
  maps = (heat?.rows ?? []).map((r) => {
    const wr = sumWr(r.cells.map((c) => c.wr));
    return { group: "maps", label: r.stageName, sub: t("common.matches", { n: wr.n }), lead: () => h("span", { class: "pal-ico" }, img(r.stageImg, "", initials(r.stageName), "pal-map")),
      end: () => h("span", { class: levelClass(wr) }, pct(wr.rate)), run: go("#/maps") };
  });
  if (input.value.trim()) draw();
}
