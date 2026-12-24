// What the parts of the Discord page share (1.9.3): a setting that is kept as soon as it is changed, the choice of a channel or
// of a role, what is wrong with it, and the message as the server will see it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { lines, timeText } from "../discord_md.js";
import { fmtTime } from "../format.js";
import { L } from "./common.js";

export const B = (k, v) => t(`bot.${k}`, v);
const P = { fill: "none", stroke: "currentColor", "stroke-width": 2.1, "stroke-linecap": "round", "stroke-linejoin": "round" };
const PATHS = {
  solo: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20a7 7 0 0 1 14 0", team: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 19.500a6.500 6.500 0 0 1 13 0M16 4.300a3.500 3.500 0 0 1 0 6.400M18.500 14a6.500 6.500 0 0 1 3 5.500",
  home: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", recap: "M4 19V9M10 19V5M16 19v-7M21 19H3", rotations: "M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5",
  feats: "M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7 6.600 19.600l1.100-6L3.200 9.400l6.100-.8z", week: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4",
  results: "M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8", scrims: "M5 5l14 14M19 5L5 19", polls: "M4 5h16M4 5v4h10V5M4 13h16v4H4zM4 21h7",
  rosters: "M12 3l7 3v5c0 4.500-3 7.700-7 9-4-1.300-7-4.500-7-9V6zM12 3v17M5 11h14",
  commands: "M15 5L9 19M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z", welcome: "M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M4 12h11M11 8l4 4-4 4",
  roles: "M12 3l8 3v6c0 4.600-3.400 7.800-8 9-4.600-1.200-8-4.400-8-9V6zM9 12l2 2 4-4", messages: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3", x: "M6 6l12 12M18 6L6 18", down: "M6 9l6 6 6-6", plus: "M12 5v14M5 12h14",
};
export const ico = (name, size = 20) => h("svg", { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": "true", ...P }, h("path", { d: PATHS[name] }));

export const toggle = (label, on, onChange) => {
  const el = h("input", { type: "checkbox", checked: !!on });
  el.addEventListener("change", () => onChange(el.checked, el));
  return h("label", { class: "set-check switch" }, el, h("span", { class: "sr-only" }, label));
};
/** One line: what it is, what it changes, its control. */
export const row = (label, control, help = null) => h("div", { class: "set-row" }, h("div", {}, h("strong", {}, label), help ? h("p", { class: "muted set-help" }, help) : null), control);
export const pick = (label, options, value, onChange) => {
  const el = h("select", { class: "input", "aria-label": label }, options.map(([v, name, off]) => h("option", { value: v, selected: String(v) === String(value), disabled: !!off }, name)));
  el.addEventListener("change", () => onChange(el.value));
  return el;
};
export const field = (label, control, help = null) => h("label", { class: "st-field" }, h("span", {}, label), control, help ? h("small", {}, help) : null);
export const dayNames = () => Array.from({ length: 7 }, (_, i) => new Date(2026, 1, 1 + i).toLocaleDateString(L(), { weekday: "long" })); // a Sunday first
/** Hours and dates as everywhere in SPLATS: "samedi 26 décembre, 21 h". */
export const hourName = (x) => fmtTime(new Date(2026, 0, 1, x).toISOString(), L());
export const dayHour = (iso, how = { weekday: "long", day: "numeric", month: "long" }) => `${new Date(iso).toLocaleDateString(L(), how)}, ${fmtTime(iso, L())}`;
export const hours = () => Array.from({ length: 24 }, (_, i) => [i, hourName(i)]);

/** The channels, under the names of their groups; the one that was deleted meanwhile says so. */
export function channelPick(d, value, onChange, { none = null, label = B("channel") } = {}) {
  const list = d.server.channels, known = list.some((c) => c.id === value), groups = [...new Set(list.map((c) => c.group ?? ""))], opt = (c) => h("option", { value: c.id, selected: c.id === value }, `# ${c.name}`);
  const el = h("select", { class: ["input", !value && !none ? "dc-want" : null], "aria-label": label }, h("option", { value: "", selected: !value }, none ?? B("pickChannel")), value && !known ? h("option", { value, selected: true }, B("t.gone")) : null,
    groups.map((g) => (g ? h("optgroup", { label: g }, list.filter((c) => c.group === g).map(opt)) : list.filter((c) => !c.group).map(opt))));
  el.addEventListener("change", () => onChange(el.value));
  return el;
}
/** `give`: the bot must be able to give it; otherwise it only calls it. */
export const rolePick = (d, value, onChange, { none = B("noRole"), give = false, label = B("role") } = {}) => pick(label, [["", none], ...d.server.roles.map((r) => [r.id, give && r.trouble ? `${r.name} (${B(`rt.${r.trouble}`)})` : r.name, give && !!r.trouble && r.id !== value])], value, onChange);

/** What stops a part: a channel that is gone, rights that are missing. */
export function trouble(x) {
  if (!x) return null;
  return h("p", { class: "dc-bad", role: "status" }, x.code === "gone" ? B("t.goneHelp") : B("t.rights", { list: x.need.map((k) => B(`r.${k}`)).join(", ") }));
}

// ---------------------------------------------------------------- the message as it will be seen

const TAGS = { b: "strong", i: "em", u: "u", s: "s", code: "code" };
function piece(x, d) {
  if (typeof x === "string") return x;
  if (TAGS[x.k]) return h(TAGS[x.k], {}, x.in.map((y) => piece(y, d)));
  if (x.k === "link") return h("span", { class: "dm-link" }, x.in.map((y) => piece(y, d)));
  if (x.k === "time") return h("span", { class: "dm-time" }, timeText(x.at, x.how, L()));
  if (x.k === "emoji") return `:${x.name}:`;
  if (x.k === "channel") return h("span", { class: "dm-at" }, `#${d.server.channels.find((c) => c.id === x.id)?.name ?? "?"}`);
  const r = x.k === "role" ? d.server.roles.find((y) => y.id === x.id) : null;
  return h("span", { class: "dm-at", style: r?.color ? { color: r.color } : null }, `@${r?.name ?? (x.k === "user" ? nameOf(d, x.id) : "?")}`);
}
export const nameOf = (d, id) => {
  const s = d.server, l = [...s.scrims.flatMap((x) => [...x.yes, ...x.maybe, ...x.no]), ...s.polls.flatMap((x) => x.answers.flatMap((a) => a.who))];
  return l.find((x) => x.id === id)?.name ?? B("newMember");
};
const text = (s, d) => lines(s).map((l) => h("div", { class: `dm-${l.as}` }, l.in.length ? l.in.map((x) => piece(x, d)) : "\u00a0"));

/** Three side by side at most; two share the line, one has it all. */
export function fieldRows(fields) {
  const out = [];
  for (let i = 0; i < fields.length;) {
    let n = 0;
    while (n < 3 && fields[i + n]?.inline) n++;
    for (const f of fields.slice(i, i + Math.max(1, n))) out.push([f, 12 / Math.max(1, n)]);
    i += Math.max(1, n);
  }
  return out;
}

/** One of Discord's polls, before anybody has voted. */
const drawPoll = (p) => h("div", { class: "dm-poll" }, h("div", { class: "dm-title" }, p.question.replace(/ (?=[?!:;»])/g, "\u00a0")), h("small", {}, B(p.multi ? "polls.pickMany" : "polls.pickOne")),
  p.answers.map((a) => h("div", {}, a.emoji ? h("span", {}, /^\w+:\d+$/.test(a.emoji) ? "🙂" : a.emoji) : null, h("b", {}, a.text), h("i", { class: p.multi ? "many" : null }))),
  h("footer", {}, h("small", {}, B("polls.left", { t: p.hours < 48 ? B("hoursN", { n: p.hours }) : B("polls.days", { n: Math.round(p.hours / 24) }) })), h("em", {}, B("polls.vote"))));
export function drawMessage(m, d) {
  if (!m) return h("p", { class: "muted dc-none" }, B("nothing"));
  return h("div", { class: "dm" }, h("img", { class: "dm-face", src: "brand/icon.svg", alt: "", width: 42, height: 42 }), h("div", { class: "dm-in" },
    h("div", { class: "dm-who" }, h("strong", {}, d.name || "SPLATS"), h("span", {}, "APP"), h("small", {}, new Date().toLocaleTimeString(L(), { hour: "numeric", minute: "2-digit" }))),
    m.content ? h("div", { class: "dm-text" }, text(m.content, d)) : null, m.poll ? drawPoll(m.poll) : null,
    (m.embeds ?? []).map((e) => h("div", { class: "dm-card", style: { "--c": e.color } },
      h("div", { class: "dm-main" }, e.author ? h("div", { class: "dm-author" }, e.author.name) : null, e.title ? h("div", { class: "dm-title" }, text(e.title, d)) : null, e.description ? h("div", {}, text(e.description, d)) : null,
        e.fields ? h("div", { class: "dm-fields" }, fieldRows(e.fields).map(([f, span]) => h("div", { class: "dm-field", style: { gridColumn: `span ${span}` } }, h("b", {}, text(f.name, d)), text(f.value, d)))) : null,
        e.image ? h("img", { class: "dm-image", src: e.image.url, alt: "", loading: "lazy" }) : null, e.footer ? h("div", { class: "dm-foot" }, e.footer.text) : null),
      e.thumbnail ? h("img", { class: "dm-thumb", src: e.thumbnail.url, alt: "", onError: (x) => x.target.remove() }) : null))));
}

/** The card beside the settings: the message with what is on the page now, and one sent for good to see it on Discord. */
export function previewCard(page, part, extra = () => ({}), { test = true, title = B("preview") } = {}) {
  const box = h("div", { class: "dc-seen" }), note = h("span", { class: "muted", role: "status" });
  let turn = 0;
  const draw = async () => {
    const mine = ++turn, r = await page.ctx.api.post("/api/bot/preview", { server: page.d.server.id, part, settings: page.d.server.settings, ...extra() }).catch(() => null);
    if (mine !== turn || !r) return;
    page.seen[key()] = r.message;
    mount(box, drawMessage(r.message, page.d));
  }, key = () => `${part}:${extra().id ?? extra().command ?? ""}`;
  // The last one seen, at once: the page does not jump each time a setting changes.
  if (key() in page.seen) mount(box, drawMessage(page.seen[key()], page.d));
  const send = h("button", { type: "button", class: "btn-small", onClick: async () => {
    send.disabled = true;
    mount(note, "…");
    try {
      await page.ctx.api.post("/api/bot/test", { server: page.d.server.id, part });
      mount(note, B("tested", { c: page.d.server.channels.find((c) => c.id === page.d.server.settings[part]?.channel)?.name ?? "" }));
    } catch (e) {
      mount(note, B(["no_channel", "nothing", "failed"].includes(e.code) ? `e.${e.code}` : "e.failed"));
    }
    send.disabled = false;
  } }, B("test"));
  draw();
  return { draw, el: h("section", { class: "card dc-preview" }, h("h2", {}, title), box, test ? h("div", { class: "dc-foot" }, send, note) : null) };
}
