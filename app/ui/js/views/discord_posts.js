// What SPLATS posts by itself (1.9.3): each part has its switch, its channel, a few choices, and its message as it will be.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { B, channelPick, dayNames, hours, pick, previewCard, rolePick, row, toggle, trouble } from "./discord_parts.js";

const MODES = ["x", "anarchy_series", "anarchy_open", "challenge", "turf"], CALLED = ["x", "anarchy_series", "anarchy_open", "challenge"], RULES = ["zones", "tower", "rainmaker", "clams"];
const count = (label, list, value, set, name = (n) => String(n)) => pick(label, list.map((n) => [n, name(n)]), value, (v) => set(Number(v)));

/** The settings on one side, the message on the other. `rows`: what is under the switch and the channel. */
export function partPage(page, part, rows, more = {}) {
  const s = () => page.d.server.settings[part], keep = async (x, quiet = false) => {
    await page.keep({ [part]: x }, quiet);
    if (quiet) seen.draw(); // else the page has been drawn again, with its message
  };
  const seen = previewCard(page, part, more.extra);
  const head = h("div", { class: "between" }, h("h2", {}, B(`m.${part}`)), toggle(B(`m.${part}`), s().on, (on) => keep({ on })));
  return h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, h("section", { class: "card" }, head, h("p", { class: "muted set-help" }, B(`h.${part}`)),
      row(B("channel"), channelPick(page.d, s().channel, (channel) => keep({ channel }))), s().channel ? trouble(page.d.server.trouble[part]) : s().on ? h("p", { class: "dc-bad" }, B("t.noChannel")) : null, rows(s(), keep)), more.under?.(keep) ?? null),
    h("div", { class: "dc-col" }, seen.el, more.beside?.() ?? null));
}

export const recap = (page) => {
  const seen = previewCard(page, "live", undefined, { test: false, title: B("recap.liveSeen") });
  return partPage(page, "recap", (s, keep) => [
    row(B("recap.live"), toggle(B("recap.live"), s.live, (live) => keep({ live })), B("recap.liveHelp")),
    row(B("recap.min"), count(B("recap.min"), [1, 2, 3, 5, 8, 10], s.min, (min) => keep({ min }), (n) => t(n === 1 ? "common.matchesOne" : "common.matches", { n }))),
    row(B("recap.maps"), toggle(B("recap.maps"), s.maps, (maps) => keep({ maps }))),
    row(B("recap.private"), toggle(B("recap.private"), s.private, (x) => keep({ private: x }))),
    row(B("recap.hideName"), toggle(B("recap.hideName"), s.hideName, (hideName) => keep({ hideName }))),
  ], { beside: () => (page.d.server.settings.recap.live ? seen.el : null) });
};

export const rotations = (page) => partPage(page, "rotations", (s, keep) => [
  h("div", { class: "dc-set" }, h("strong", {}, B("rot.modes")), h("div", { class: "dc-chips" }, MODES.map((m) => {
    const on = s.modes.includes(m);
    return h("button", { type: "button", class: "btn-small", "aria-pressed": String(on), onClick: () => keep({ modes: MODES.filter((x) => (x === m ? !on : s.modes.includes(x))) }) }, t(`modes.${m}`));
  }))),
  row(B("rot.next"), count(B("rot.next"), [0, 1, 2, 3, 4, 5], s.next, (next) => keep({ next }))),
  row(B("rot.mine"), toggle(B("rot.mine"), s.mine, (mine) => keep({ mine })), B("rot.mineHelp")),
], {
  under: (keep) => {
    const s = page.d.server.settings.rotations;
    return h("section", { class: "card" }, h("h2", {}, B("rot.alerts")), h("p", { class: "muted set-help" }, B("rot.alertsHelp")),
      h("div", { class: "dc-grid", role: "group", "aria-label": B("rot.alerts") }, h("span"), RULES.map((r) => h("b", {}, t(`rulesShort.${r}`))), CALLED.map((m) => [h("b", {}, t(`modes.${m}`)), RULES.map((r) => {
        const k = `${m}:${r}`, el = h("input", { type: "checkbox", checked: s.alerts.includes(k), "aria-label": `${t(`modes.${m}`)}, ${t(`rulesShort.${r}`)}` });
        el.addEventListener("change", () => keep({ alerts: el.checked ? [...page.d.server.settings.rotations.alerts, k] : page.d.server.settings.rotations.alerts.filter((x) => x !== k) }));
        return h("label", {}, el);
      })])),
      row(B("role"), rolePick(page.d, s.role, (role) => keep({ role }))));
  },
});

export const feats = (page) => partPage(page, "feats", (s, keep) => [
  row(B("feats.records"), toggle(B("feats.records"), s.records, (records) => keep({ records }))),
  row(B("feats.tier"), pick(B("feats.tier"), [["", B("feats.t_none")], ["b", B("feats.t_b")], ["a", B("feats.t_a")], ["o", B("feats.t_o")]], s.tier, (tier) => keep({ tier }))),
  row(B("feats.badges"), toggle(B("feats.badges"), s.badges, (badges) => keep({ badges }))),
  row(B("feats.streak"), count(B("feats.streak"), [0, 3, 5, 7, 10], s.streak, (streak) => keep({ streak }), (n) => (n ? B("feats.every", { n }) : B("never")))),
]);

export const whenRow = (label, s, keep, help = null) => row(label, h("div", { class: "dc-when" }, pick(label, dayNames().map((n, i) => [i, n]), s.day, (day) => keep({ day: Number(day) })), pick(B("hour"), hours(), s.hour, (hour) => keep({ hour: Number(hour) }))), help);
export const week = (page) => partPage(page, "week", (s, keep) => whenRow(B("week.when"), s, keep, B("week.whenHelp")));

/** The replay codes, under the results and the scrims: one choice for both. */
export const codesRow = (page) => row(B("results.codes"), toggle(B("results.codes"), page.d.server.settings.results.codes, (codes) => page.keep({ results: { codes } })), B("results.codesHelp"));
export const results = (page) => partPage(page, "results", (s, keep) => [
  row(B("results.min"), count(B("results.min"), [1, 2, 3, 4, 5], s.min, (min) => keep({ min }))),
  row(B("results.comps"), toggle(B("results.comps"), s.comps, (comps) => keep({ comps }))),
  row(B("results.names"), toggle(B("results.names"), s.names, (names) => keep({ names })), B("results.namesHelp")),
  codesRow(page),
]);
