// The commands and the server's part of the Discord page (1.9.3): who comes in, the roles taken with a reaction, one's own messages.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { toField, toNumbers, toWords } from "../discord_md.js";
import { B, channelPick, dayHour, drawMessage, field, ico, pick, previewCard, rolePick, row, toggle, trouble } from "./discord_parts.js";
import { partPage } from "./discord_posts.js";
import { getLang } from "../i18n.js";

const COMMANDS = ["rotation", "stats", "weapon", "map", "session", "scrim", "poll", "replays", "splats"], SHOWN = ["rotation", "stats", "weapon", "map", "session"];
/** Without a team, nobody asks for them. */
export const TEAM_ONLY = ["scrim", "poll", "replays"];
const key = () => crypto.randomUUID().replace(/-/g, "").slice(0, 10);

export function commands(page) {
  const s = page.d.server.settings.commands, a = page.d.server.settings.ask, keep = (x) => page.keep({ commands: x }), show = page.command ??= "rotation", seen = previewCard(page, "commands", () => ({ command: show }), { test: false, title: `/${B(`cmd.n_${show}`)}` });
  return h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, B("m.commands")), toggle(B("m.commands"), s.on, (on) => keep({ on }))), h("p", { class: "muted set-help" }, B("h.commands")),
      h("div", { class: "dc-cmds" }, COMMANDS.filter((c) => page.d.server.settings.profile !== "solo" || !TEAM_ONLY.includes(c)).map((c) => h("div", { class: ["dc-cmd", c === show ? "on" : null] },
        h("button", { type: "button", disabled: !SHOWN.includes(c), onClick: () => (page.command = c, page.draw()) }, h("b", {}, `/${B(`cmd.n_${c}`)}`), h("span", {}, B(`cmd.h_${c}`))),
        toggle(`/${B(`cmd.n_${c}`)}`, s.list.includes(c), (on) => keep({ list: on ? [...s.list, c] : s.list.filter((x) => x !== c) }))))),
      row(B("cmds.role"), rolePick(page.d, s.role, (role) => keep({ role }), { none: B("everyone"), label: B("cmds.role") })),
      row(B("cmds.hidden"), toggle(B("cmds.hidden"), s.hidden, (hidden) => keep({ hidden })), B("cmds.hiddenHelp"))),
    s.list.includes("splats") ? h("section", { class: "card" }, h("h2", {}, `/${B("cmd.n_splats")}`), h("p", { class: "muted set-help" }, B(page.d.assistant ? "cmds.askHelp" : "cmds.askNone")),
      page.d.assistant ? [row(B("cmds.ai"), toggle(B("cmds.ai"), a.ai, (ai) => page.keep({ ask: { ai } })), B("cmds.aiHelp")), row(B("cmds.perHour"), pick(B("cmds.perHour"), [5, 10, 20, 50, 100].map((n) => [n, n]), a.perHour, (n) => page.keep({ ask: { perHour: Number(n) } })))]
        : h("div", { class: "dc-foot" }, h("button", { type: "button", class: "btn-small", onClick: () => page.ctx.navigate("#/settings/voice") }, t("micro.title")))) : null),
    h("div", { class: "dc-col" }, seen.el));
}

/** A text of one's own, kept a moment after the last letter; the words between braces are put with a click. */
function writing(value, onText, { rows = 3, words = [], max = 1000, placeholder = "" } = {}) {
  let timer = 0;
  const el = h("textarea", { class: "input dc-text", rows, maxlength: max, placeholder });
  el.value = value;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => onText(el.value), 500);
  };
  el.addEventListener("input", later);
  el.addEventListener("change", () => (clearTimeout(timer), onText(el.value)));
  return h("div", { class: "dc-writing" }, el, words.length ? h("div", { class: "dc-chips" }, words.map(([w, name]) => h("button", { type: "button", class: "btn-small", onClick: () => {
    el.setRangeText(w, el.selectionStart, el.selectionEnd, "end");
    el.focus();
    later();
  } }, name))) : null);
}
/** The words between braces, in the reader's language. */
const said = (s) => (getLang().startsWith("fr") ? s.replace("{member}", "{membre}").replace("{server}", "{serveur}").replace("{count}", "{nombre}") : s);
const WORDS = () => (getLang().startsWith("fr") ? ["membre", "serveur", "nombre"] : ["member", "server", "count"]).map((w, i) => [`{${w}}`, B(`welcome.w${i}`)]);

export const welcome = (page) => partPage(page, "welcome", (s, keep) => [
  page.d.members === false ? h("p", { class: "dc-bad" }, B("welcome.members")) : null,
  h("div", { class: "dc-set" }, h("strong", {}, B("welcome.text")), writing(s.text, (text) => keep({ text }, true), { words: WORDS(), placeholder: said(t("bot.say.hello")) })),
  row(B("welcome.role"), rolePick(page.d, s.role, (role) => keep({ role }), { none: B("none"), give: true, label: B("welcome.role") }), B("welcome.roleHelp")),
  row(B("welcome.bye"), toggle(B("welcome.bye"), s.bye, (bye) => keep({ bye }))),
  s.bye ? writing(s.byeText, (byeText) => keep({ byeText }, true), { rows: 2, words: WORDS(), placeholder: said(t("bot.say.bye")) }) : null,
]);

export function roles(page) {
  const { settings } = page.d.server, menus = settings.roles.menus, put = (l, quiet = false) => page.keep({ roles: { on: true, menus: l } }, quiet), add = () => {
    const id = key();
    page.open = id;
    put([...menus, { id, channel: "", title: "", text: "", one: false, items: [] }]);
  };
  const m = menus.find((x) => x.id === page.open) ?? menus[0], seen = m ? previewCard(page, "roles", () => ({ id: m.id }), { test: false }) : null, msg = h("span", { class: "muted", role: "status" });
  const set = (x, quiet = false) => put(page.d.server.settings.roles.menus.map((y) => (y.id === m.id ? { ...y, ...x } : y)), quiet).then(() => quiet && seen.draw());
  const items = () => page.d.server.settings.roles.menus.find((y) => y.id === m.id).items, item = (i, x, quiet) => set({ items: items().map((y, n) => (n === i ? { ...y, ...x } : y)) }, quiet);
  if (!m) return h("section", { class: "card dc-start" }, h("h2", {}, B("m.roles")), h("p", { class: "muted" }, B("h.roles")), h("button", { type: "button", class: "btn-small primary", onClick: add }, B("roles.add")));
  const list = m.items.map((it, i) => {
    const e = h("input", { class: "input dc-emoji", type: "text", value: /:\d+$/.test(it.emoji) ? `<:${it.emoji}>` : it.emoji, "aria-label": B("roles.emoji"), maxlength: 60 });
    e.addEventListener("change", () => e.value.trim() && item(i, { emoji: e.value.trim() }));
    const l = h("input", { class: "input", type: "text", value: it.label, placeholder: B("roles.label"), "aria-label": B("roles.label"), maxlength: 80 });
    l.addEventListener("change", () => item(i, { label: l.value }, true));
    return h("div", { class: "dc-item" }, e, rolePick(page.d, it.role, (role) => role && item(i, { role }), { none: "—", give: true, label: B("roles.role") }), l,
      h("button", { type: "button", class: "iconbtn", "aria-label": B("remove"), title: B("remove"), onClick: () => set({ items: items().filter((_, n) => n !== i) }) }, ico("x", 16)));
  });
  const free = page.d.server.roles.filter((r) => !r.trouble && !m.items.some((x) => x.role === r.id));
  const EMOJI = ["🔵", "🟢", "🟡", "🟠", "🔴", "🟣", "⚪", "🟤", "🛡️", "⚔️"], next = EMOJI.find((e) => !m.items.some((x) => x.emoji === e));
  return h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, B("m.roles")), h("div", { class: "dc-chips" }, menus.length > 1 ? menus.map((x, i) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(x.id === m.id), onClick: () => (page.open = x.id, page.draw()) }, x.title || `${i + 1}`)) : null, h("button", { type: "button", class: "btn-small", onClick: add }, B("roles.add")))),
      h("p", { class: "muted set-help" }, B("h.roles")), row(B("channel"), channelPick(page.d, m.channel, (channel) => set({ channel }))), m.channel ? trouble(page.d.server.trouble.roles) : null,
      h("div", { class: "dc-set" }, field(B("roles.title"), h("input", { class: "input", type: "text", value: m.title, placeholder: B("say.roles"), maxlength: 200, onChange: (e) => set({ title: e.target.value }, true) })), field(B("roles.text"), writing(m.text, (text) => set({ text }, true), { rows: 2 }))),
      h("div", { class: "dc-items" }, list, free.length && next ? h("button", { type: "button", class: "btn-small", onClick: () => set({ items: [...m.items, { emoji: next, role: free[0].id, label: "" }] }) }, B("roles.addItem")) : null),
      row(B("roles.one"), toggle(B("roles.one"), m.one, (one) => set({ one }))),
      h("div", { class: "dc-foot" }, h("button", { type: "button", class: "btn-small primary", disabled: !m.items.length || !m.channel, onClick: async () => {
        const ok = await page.act("/menu", { id: m.id }, () => mount(msg, B("e.failed")));
        if (ok) mount(msg, B("sent"));
      } }, B(m.message ? "update" : "publish")), h("button", { type: "button", class: "btn-small danger", onClick: () => put(menus.filter((x) => x.id !== m.id)) }, B("remove")), msg))),
    h("div", { class: "dc-col" }, seen.el));
}

export function messages(page) {
  const list = page.d.server.settings.messages.list, put = (l, quiet = false) => page.keep({ messages: { list: l } }, quiet), all = () => page.d.server.settings.messages.list, add = () => {
    const id = key();
    page.write = id;
    put([...all(), { id, name: "", channel: "", body: "", embed: null, at: null, every: "" }]);
  };
  const m = list.find((x) => x.id === page.write) ?? list[0];
  if (!m) return h("section", { class: "card dc-start" }, h("h2", {}, B("m.messages")), h("p", { class: "muted" }, B("h.messages")), h("button", { type: "button", class: "btn-small primary", onClick: add }, B("msg.add")));
  const seen = h("div", { class: "dc-seen" }), msg = h("span", { class: "muted", role: "status" }), mine = () => all().find((x) => x.id === m.id);
  // Nothing of SPLATS in it: the page can draw it by itself, while it is typed.
  const look = () => {
    const x = mine(), e = x.embed;
    mount(seen, x.body.trim() || (e && (e.title || e.text || e.image)) ? drawMessage({ content: x.body, embeds: e && (e.title || e.text || e.image) ? [{ title: e.title || null, description: e.text || null, color: e.color, footer: e.footer ? { text: e.footer } : null, image: e.image ? { url: e.image } : null }] : [] }, page.d) : h("p", { class: "muted dc-none" }, B("msg.empty")));
  };
  const set = (x, quiet = false) => put(all().map((y) => (y.id === m.id ? { ...y, ...x } : y)), quiet).then(() => quiet && look()), embed = (x, quiet = true) => set({ embed: { title: "", text: "", color: "#D6F53D", footer: "", image: "", ...mine().embed, ...x } }, quiet);
  look();
  const e = m.embed, line = (label, k, max) => field(label, h("input", { class: "input", type: k === "image" ? "url" : "text", value: e[k], maxlength: max, placeholder: k === "image" ? "https://" : null, onChange: (x) => embed({ [k]: x.target.value }) }));
  return h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, B("m.messages")), h("button", { type: "button", class: "btn-small", onClick: add }, B("msg.add"))),
      list.length > 1 ? h("div", { class: "dc-chips" }, list.map((x) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(x.id === m.id), onClick: () => (page.write = x.id, page.draw()) }, x.name || x.embed?.title || x.body.slice(0, 24) || B("msg.new")))) : null,
      h("div", { class: "dc-form" }, field(B("msg.name"), h("input", { class: "input", type: "text", value: m.name, maxlength: 60, onChange: (x) => set({ name: x.target.value }, true) })), field(B("channel"), channelPick(page.d, m.channel, (channel) => set({ channel })))),
      field(B("msg.body"), writing(toWords(m.body, page.d.server), (v) => set({ body: toNumbers(v, page.d.server) }, true), { rows: 4, max: 2000, words: page.d.server.roles.slice(0, 8).map((r) => [`@${r.name}`, `@${r.name}`]) })),
      row(B("msg.card"), toggle(B("msg.card"), !!e, (on) => (on ? embed({}, false) : set({ embed: null })))),
      e ? h("div", { class: "dc-form" }, line(B("msg.title"), "title", 256), field(B("msg.color"), h("input", { class: "input dc-color", type: "color", value: e.color, onChange: (x) => embed({ color: x.target.value }) })), h("div", { class: "wide" }, field(B("msg.text"), writing(toWords(e.text, page.d.server), (v) => embed({ text: toNumbers(v, page.d.server) }), { rows: 5, max: 3500 }))), line(B("msg.footer"), "footer", 300), line(B("msg.image"), "image", 500)) : null,
      h("div", { class: "dc-foot" }, h("button", { type: "button", class: "btn-small primary", disabled: !m.channel, onClick: async () => {
        const ok = await page.act("/message", { id: m.id, what: "send" }, (code) => mount(msg, B(code === "empty" ? "msg.empty" : "e.failed")));
        if (ok) mount(msg, B("sent"));
      } }, B(m.message ? "update" : "publish")), m.message ? h("button", { type: "button", class: "btn-small", onClick: () => page.act("/message", { id: m.id, what: "delete" }) }, B("msg.takeOff")) : null, h("button", { type: "button", class: "btn-small danger", onClick: () => put(all().filter((x) => x.id !== m.id)) }, B("remove")), msg))),
    h("div", { class: "dc-col" }, h("section", { class: "card dc-preview" }, h("h2", {}, B("preview")), seen, m.sentAt ? h("p", { class: "muted set-help" }, B("last", { t: dayHour(m.sentAt) })) : null),
      h("section", { class: "card" }, h("h2", {}, B("msg.later")), h("p", { class: "muted set-help" }, B("msg.laterHelp")),
        row(B("msg.at"), h("input", { class: "input", type: "datetime-local", value: m.at ? toField(m.at) : "", "aria-label": B("msg.at"), onChange: (x) => set({ at: x.target.value ? new Date(x.target.value).toISOString() : null }) })),
        row(B("msg.every"), pick(B("msg.every"), [["", B("msg.once")], ["day", B("msg.day")], ["week", B("msg.week")]], m.every, (every) => set({ every }))), m.at && !m.channel ? h("p", { class: "dc-bad" }, B("t.noChannel")) : null)));
}
