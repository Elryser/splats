// The team's part of the Discord page (1.9.3): the scrims and who comes, who is free this week.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { toField } from "../discord_md.js";
import { B, channelPick, dayHour, field, hourName, hours, pick, previewCard, rolePick, row, toggle, trouble } from "./discord_parts.js";
import { codesRow, whenRow } from "./discord_posts.js";
import { copyText, L, replayChip } from "./common.js";

const FORMATS = ["", "BO3", "BO5", "BO7", "BO9"], REMINDERS = [15, 30, 60, 120, 1440];
const people = (l) => l.map((x) => x.name).join(", ");
/** Tomorrow at nine, until something is chosen. */
const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(21, 0, 0, 0);
  return d.toISOString();
};

/** The scrim being written: kept while the page is open, whatever else changes on it. */
const draftOf = (page) => (page.draft ??= { id: null, at: toField(tomorrow()), format: "", vs: "", opp: "", note: "", weekly: false });

function form(page, seen) {
  const f = draftOf(page), msg = h("p", { class: "dc-bad", role: "status" });
  let timer = 0;
  const put = (k, v) => {
    f[k] = v;
    clearTimeout(timer);
    timer = setTimeout(seen, 250);
  };
  const text = (k, o = {}) => h("input", { class: "input", type: "text", value: f[k], autocomplete: "off", ...o, onInput: (e) => put(k, e.target.value) });
  const known = h("select", { class: "input", onChange: (e) => {
    put("opp", e.target.value);
    const o = page.opponents?.find((x) => x.id === f.opp);
    if (o?.name && !f.vs) page.draw(), put("vs", o.name), page.draw();
  } });
  const fill = () => mount(known, h("option", { value: "" }, "—"), (page.opponents ?? []).slice(0, 60).map((o) => h("option", { value: o.id, selected: o.id === f.opp }, o.name ?? B("scrims.with", { name: o.lead }))));
  fill();
  if (!page.opponents) page.ctx.api.get("/api/bot/opponents").then((r) => (page.opponents = r.list, fill())).catch(() => {});
  const send = h("button", { type: "button", class: "btn-small primary", onClick: async () => {
    const at = new Date(f.at);
    send.disabled = true;
    mount(msg);
    const ok = await page.act("/scrim", { id: f.id, at: Number.isNaN(at.getTime()) ? "" : at.toISOString(), format: f.format, vs: f.vs, opp: f.opp || null, note: f.note, weekly: f.weekly }, (code) => mount(msg, B(["bad_date", "no_channel"].includes(code) ? `e.${code}` : "e.failed")));
    send.disabled = false;
    if (!ok) return;
    page.draft = null;
    page.draw();
  } }, B(f.id ? "scrims.change" : "scrims.publish"));
  return h("section", { class: "card" }, h("h2", {}, B(f.id ? "scrims.edit" : "scrims.new")),
    h("div", { class: "dc-form" }, field(B("scrims.when"), h("input", { class: "input", type: "datetime-local", value: f.at, onInput: (e) => put("at", e.target.value) })), field(B("scrims.format"), pick(B("scrims.format"), FORMATS.map((x) => [x, x || "—"]), f.format, (v) => put("format", v))),
      field(B("scrims.vs"), text("vs", { maxlength: 60 })), field(B("scrims.opp"), known, B("scrims.oppHelp")), h("div", { class: "wide" }, field(B("scrims.note"), text("note", { maxlength: 300 })))),
    row(B("scrims.weekly"), toggle(B("scrims.weekly"), f.weekly, (v) => put("weekly", v))),
    msg, h("div", { class: "dc-foot" }, send, f.id ? h("button", { type: "button", class: "btn-small", onClick: () => (page.draft = null, page.draw()) }, t("common.cancel")) : null));
}

/** The replays of a scrim: each code is copied with a click, or all of them for the team. */
function replays(s) {
  if (s.status !== "done" || !s.maps) return null;
  if (!s.codes.length) return h("p", { class: "muted set-help" }, B("say.noCodes"));
  const all = h("button", { type: "button", class: "btn-small", onClick: async () => {
    const ok = await copyText(s.codes.map((c) => `${c.n}. ${c.map} ${c.code}`).join("\n"));
    mount(all, B(ok === false ? "e.failed" : "scrims.codesCopied"));
    setTimeout(() => mount(all, B("scrims.copyCodes")), 2000);
  } }, B("scrims.copyCodes"));
  return h("div", { class: "dc-codes" }, h("div", { class: "between" }, h("b", {}, B("scrims.codesN", { a: s.codes.length, b: s.maps })), s.codes.length > 1 ? all : null),
    h("ul", {}, s.codes.map((c) => h("li", {}, h("span", {}, `${c.n}. ${c.map}`), replayChip(c.code, { state: "ok", until: c.until, update: null })))));
}

function scrimCard(page, s) {
  const planned = s.status === "planned", col = (k, l) => h("div", { class: `dc-who ${k}` }, h("b", {}, `${B(`say.${k}`)} (${l.length})`), h("span", {}, people(l) || "—"));
  const act = (body) => page.act("/scrim", { id: s.id, ...body });
  return h("article", { class: ["dc-scrim", planned ? null : "off"] },
    h("div", { class: "between" }, h("div", {}, h("strong", {}, s.vs ? B("say.scrimVs", { team: s.vs }) : B("say.scrim")), h("span", { class: "muted" }, [dayHour(s.at), s.format, s.weekly ? B("scrims.weekly") : ""].filter(Boolean).join(" · "))),
      s.result ? h("b", { class: ["dc-score", s.result.a > s.result.b ? "win" : s.result.a < s.result.b ? "loss" : null] }, `${s.result.a} – ${s.result.b}`) : s.status === "cancelled" ? h("span", { class: "muted" }, B("say.cancelled")) : null),
    planned ? h("div", { class: "dc-cols" }, col("yes", s.yes), col("maybe", s.maybe), col("no", s.no)) : null,
    replays(s),
    planned && !s.posted ? h("p", { class: "dc-bad" }, B("scrims.notPosted")) : null,
    h("div", { class: "dc-foot" }, planned
      ? [h("button", { type: "button", class: "btn-small", onClick: () => (page.draft = { id: s.id, at: toField(s.at), format: s.format, vs: s.vs, opp: s.opp ?? "", note: s.note, weekly: s.weekly }, page.draw(), page.top()) }, B("scrims.edit")), h("button", { type: "button", class: "btn-small danger", onClick: () => act({ cancel: true }) }, B("scrims.cancel"))]
      : h("button", { type: "button", class: "btn-small", onClick: () => act({ forget: true }) }, B("remove"))));
}

export function scrims(page) {
  const s = page.d.server.settings.scrims, keep = (x) => page.keep({ scrims: x }), f = draftOf(page), at = new Date(f.at);
  const seen = previewCard(page, "scrims", () => ({ fresh: !f.id, id: f.id, at: Number.isNaN(at.getTime()) ? "" : new Date(f.at).toISOString(), format: f.format, vs: f.vs, note: f.note }), { test: false });
  const list = page.d.server.scrims, planned = list.filter((x) => x.status === "planned").reverse(), past = list.filter((x) => x.status !== "planned").slice(0, 6);
  return h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, form(page, () => seen.draw()),
      h("section", { class: "card" }, h("h2", {}, B("scrims.settings")),
        row(B("channel"), channelPick(page.d, s.channel, (channel) => keep({ channel }))), s.channel ? trouble(page.d.server.trouble.scrims) : null,
        row(B("role"), rolePick(page.d, s.role, (role) => keep({ role })), B("scrims.roleHelp")),
        h("div", { class: "dc-set" }, h("strong", {}, B("scrims.remind")), h("p", { class: "muted set-help" }, B("scrims.remindHelp")), h("div", { class: "dc-chips" }, REMINDERS.map((m) => {
          const on = s.remind.includes(m);
          return h("button", { type: "button", class: "btn-small", "aria-pressed": String(on), onClick: () => keep({ remind: on ? s.remind.filter((x) => x !== m) : [...s.remind, m].slice(-3) }) }, m === 1440 ? B("dayBefore") : m < 60 ? B("minutes", { n: m }) : B("hoursN", { n: m / 60 }));
        }))),
        row(B("scrims.short"), toggle(B("scrims.short"), s.short, (short) => keep({ short })), B("scrims.shortHelp")),
        codesRow(page),
        row(B("scrims.event"), toggle(B("scrims.event"), s.event, (event) => keep({ event })), B("scrims.eventHelp")),
        row(B("scrims.sheet"), channelPick(page.d, s.sheet, (sheet) => keep({ sheet }), { none: B("never"), label: B("scrims.sheet") }), B("scrims.sheetHelp")), s.sheet ? trouble(page.d.server.trouble.sheet) : null)),
    h("div", { class: "dc-col" }, seen.el, planned.length ? h("section", { class: "card" }, h("h2", {}, B("scrims.next")), planned.map((x) => scrimCard(page, x))) : null, past.length ? h("section", { class: "card" }, h("h2", {}, B("scrims.past")), past.map((x) => scrimCard(page, x))) : null));
}

export function avail(page) {
  const { settings, poll, trouble: bad } = page.d.server, s = settings.avail, keep = (x) => page.keep({ avail: x }), seen = previewCard(page, "avail", undefined, { test: false }), msg = h("span", { class: "muted", role: "status" });
  const max = Math.max(1, ...(poll?.days.map((x) => x.who.length) ?? []));
  const week = poll ? h("section", { class: "card" }, h("h2", {}, B("avail.answers", { d: new Date(poll.days[0].at).toLocaleDateString(L(), { day: "numeric", month: "long" }) })), h("div", { class: "dc-days" }, poll.days.map((x, i) => {
    const d = new Date(x.at), past = d < new Date(), best = poll.best.includes(i);
    return h("button", { type: "button", class: ["dc-day", best ? "best" : null], disabled: past, title: people(x.who) || null, "aria-label": `${dayHour(x.at)}, ${x.who.length}`, onClick: () => (page.draft = { ...draftOf(page), id: null, at: toField(x.at) }, page.go("scrims")) },
      h("span", {}, d.toLocaleDateString(L(), { weekday: "short", day: "numeric" })), h("i", {}, h("b", { style: { height: `${Math.round(x.who.length / max * 100)}%` } })), h("strong", {}, String(x.who.length)));
  })), h("ul", { class: "dc-names" }, poll.days.map((x) => (x.who.length ? h("li", {}, h("b", {}, new Date(x.at).toLocaleDateString(L(), { weekday: "long" })), h("span", {}, people(x.who))) : null))), h("p", { class: "muted set-help" }, B("avail.click"))) : null;
  return h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, week, h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, B("m.avail")), toggle(B("m.avail"), s.on, (on) => keep({ on }))), h("p", { class: "muted set-help" }, B("h.avail")),
      row(B("channel"), channelPick(page.d, s.channel, (channel) => keep({ channel }))), s.channel ? trouble(bad.avail) : s.on ? h("p", { class: "dc-bad" }, B("t.noChannel")) : null,
      row(B("role"), rolePick(page.d, s.role, (role) => keep({ role }))), whenRow(B("avail.when"), s, keep, B("avail.whenHelp")),
      row(B("avail.from"), pick(B("avail.from"), hours(), s.from, (from) => keep({ from: Number(from) }))), row(B("avail.need"), pick(B("avail.need"), [2, 3, 4, 5, 6, 8].map((n) => [n, n]), s.need, (need) => keep({ need: Number(need) })), B("avail.needHelp", { h: hourName(s.from) })),
      h("div", { class: "dc-foot" }, h("button", { type: "button", class: "btn-small primary", onClick: async () => await page.act("/poll", {}, (code) => mount(msg, B(code === "no_channel" ? "e.no_channel" : "e.failed"))) }, B(poll ? "avail.again" : "avail.now")), msg))),
    h("div", { class: "dc-col" }, seen.el));
}

