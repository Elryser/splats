// The rosters of the Discord page (1.9.3): several teams in one server, each with its players, its channel and its captains.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { B, channelPick, pick, rolePick, row, trouble } from "./discord_parts.js";

const MOST = 8, NEW = () => crypto.randomUUID().replace(/-/g, "").slice(0, 10), CAPTAINS = ["plan", "cancel", "score", "ask"];
export const rostersOf = (page) => page.d.server.settings.rosters.list;
/** "Captains: plan a scrim": said once, in the title. */
const bare = (s) => s.replace(/^[^:：]+[:：]\s*/, "").replace(/^./u, (x) => x.toLocaleUpperCase());
const called = (page, r) => r.name || B("rosters.nth", { n: rostersOf(page).indexOf(r) + 1 });
/** Its name, once there are several to tell apart. */
export const rosterName = (page, id) => {
  const l = rostersOf(page), r = l.length > 1 ? l.find((x) => x.id === id) : null;
  return r ? called(page, r) : "";
};
export const rosterPick = (page, value, onChange) => pick(B("rosters.which"), rostersOf(page).map((r) => [r.id, called(page, r)]), value, onChange);
/** Those a poll is sent to; none pressed: to a channel of its own. */
export function sentTo(page, ids, onChange) {
  const chip = (name, on, f) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(on), onClick: f }, name);
  return h("div", { class: "dc-set" }, h("strong", {}, B("rosters.send")), h("div", { class: "dc-chips" },
    rostersOf(page).map((r) => chip(called(page, r), ids.includes(r.id), () => onChange(ids.includes(r.id) ? ids.filter((x) => x !== r.id) : [...ids, r.id]))), chip(B("rosters.one"), !ids.length, () => onChange([]))));
}

function card(page, r) {
  const { server } = page.d, all = () => rostersOf(page), put = (list) => page.keep({ rosters: { list } });
  const set = (x, quiet) => (page.keeping = (page.keeping ?? Promise.resolve()).then(() => page.keep({ rosters: { list: all().map((y) => (y.id === r.id ? { ...y, ...x } : y)) } }, quiet)));
  const away = h("button", { type: "button", class: "btn-small danger", onClick: () => (away.dataset.sure ? put(all().filter((x) => x.id !== r.id)) : (away.dataset.sure = "1", away.textContent = B("forgetSure"))) }, B("remove"));
  return h("section", { class: "card" }, h("div", { class: "between" }, h("input", { class: "input dc-name", type: "text", value: r.name, maxlength: 40, placeholder: B("rosters.nth", { n: all().indexOf(r) + 1 }), "aria-label": B("rosters.name"), onChange: (e) => set({ name: e.target.value }, true) }), away),
    row(B("rosters.scrims"), channelPick(page.d, r.channel, (channel) => set({ channel }), { label: B("rosters.scrims") })), r.channel ? trouble(server.rosters[r.id]?.scrims) : h("p", { class: "dc-bad" }, B("t.noChannel")),
    row(B("rosters.polls"), channelPick(page.d, r.polls, (polls) => set({ polls }), { none: B("rosters.same"), label: B("rosters.polls") })), trouble(server.rosters[r.id]?.polls),
    row(B("rosters.role"), rolePick(page.d, r.role, (role) => set({ role }), { label: B("rosters.role") })),
    row(B("rosters.captain"), rolePick(page.d, r.captain, (captain) => set({ captain }), { label: B("rosters.captain") })),
    server.teams.length ? row(B("rosters.team"), pick(B("rosters.team"), [["", "—"], ...server.teams.map((x) => [x.id, x.name])], r.team ?? "", (x) => set({ team: x ? Number(x) : null })), B("rosters.teamHelp")) : null);
}

export function rosters(page) {
  const l = rostersOf(page), { scrims } = page.d.server.settings;
  // The first one takes what the scrims already have.
  const add = () => page.keep({ rosters: { list: [...l, { id: NEW(), name: "", role: l.length ? "" : scrims.role, channel: l.length ? "" : scrims.channel, polls: "", captain: l[0]?.captain ?? "", team: null }] } });
  const plus = l.length < MOST ? h("button", { type: "button", class: ["btn-small", l.length ? null : "primary"], onClick: add }, B("rosters.add")) : null;
  return h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, l.length ? null : h("section", { class: "card" }, h("h2", {}, B("m.rosters")), h("p", { class: "muted" }, B("h.rosters")), h("div", { class: "dc-foot" }, plus)), l.map((r) => card(page, r)), l.length ? h("div", { class: "dc-foot" }, plus) : null),
    h("div", { class: "dc-col" }, l.length ? h("section", { class: "card" }, h("h2", {}, B("m.rosters")), h("p", { class: "muted" }, B("h.rosters"))) : null,
      h("section", { class: "card" }, h("h2", {}, B("rosters.cmds")), h("p", { class: "muted set-help" }, B("rosters.captainHelp")),
        h("ul", { class: "dc-caps" }, CAPTAINS.map((k) => h("li", { class: l.some((r) => r.captain) ? "on" : null }, h("code", {}, `/${t(`bot.cmd.n_${k}`)}`), h("span", {}, bare(B(`cmd.h_${k}`)))))))));
}
