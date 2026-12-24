// The scrims of the Discord page (1.9.3): the date, who comes, how it ended.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { toField } from "../discord_md.js";
import { B, channelPick, dayHour, field, pick, previewCard, rolePick, row, toggle, trouble } from "./discord_parts.js";
import { codesRow } from "./discord_posts.js";
import { copyText, replayChip } from "./common.js";
import { rosterName, rosterPick, rostersOf } from "./discord_rosters.js";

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
const draftOf = (page) => (page.draft ??= { id: null, at: toField(tomorrow()), format: "", vs: "", opp: "", note: "", weekly: false, roster: null });
/** The roster it is for: the first one, until another is chosen. */
const forWhom = (page) => (page.draft?.roster && rostersOf(page).some((r) => r.id === page.draft.roster) ? page.draft.roster : rostersOf(page)[0]?.id ?? null);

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
    const ok = await page.act("/scrim", { id: f.id, at: Number.isNaN(at.getTime()) ? "" : at.toISOString(), format: f.format, vs: f.vs, opp: f.opp || null, note: f.note, weekly: f.weekly, roster: forWhom(page) }, (code) => mount(msg, B(["bad_date", "no_channel"].includes(code) ? `e.${code}` : "e.failed")));
    send.disabled = false;
    if (!ok) return;
    page.draft = null;
    page.draw();
  } }, B(f.id ? "scrims.change" : "scrims.publish"));
  return h("section", { class: "card" }, h("h2", {}, B(f.id ? "scrims.edit" : "scrims.new")),
    rostersOf(page).length > 1 && !f.id ? row(B("rosters.which"), rosterPick(page, forWhom(page), (v) => put("roster", v))) : null,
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

/** Played without the one who has SPLATS: its score, by hand. */
function score(page, s, act) {
  if (page.score !== s.id) return h("button", { type: "button", class: "btn-small", onClick: () => (page.score = s.id, page.draw()) }, B("scrims.score"));
  const n = (v, k) => h("input", { class: "input", type: "number", min: 0, max: 99, inputmode: "numeric", value: v ?? "", "aria-label": B(`cmd.d_${k}`), required: true }), a = n(s.result?.a, "us"), b = n(s.result?.b, "them");
  return h("form", { class: "dc-give", onSubmit: async (e) => {
    e.preventDefault();
    page.score = null;
    await act({ score: { a: Number(a.value), b: Number(b.value) } });
  } }, a, h("span", {}, "–"), b, h("button", { type: "submit", class: "btn-small primary" }, B("scrims.change")), h("small", { class: "muted" }, B("scrims.scoreHelp")));
}
function scrimCard(page, s) {
  const planned = s.status === "planned", col = (k, l) => h("div", { class: `dc-who ${k}` }, h("b", {}, `${B(`say.${k}`)} (${l.length})`), h("span", {}, people(l) || "—"));
  const act = (body) => page.act("/scrim", { id: s.id, ...body }), ago = new Date(s.at) < new Date();
  return h("article", { class: ["dc-scrim", planned ? null : "off"] },
    h("div", { class: "between" }, h("div", {}, h("strong", {}, s.vs ? B("say.scrimVs", { team: s.vs }) : B("say.scrim")), h("span", { class: "muted" }, [rosterName(page, s.roster), dayHour(s.at), s.format, s.weekly ? B("scrims.weekly") : "", s.by ? B("scrims.by", { name: s.by }) : ""].filter(Boolean).join(" · "))),
      s.result ? h("b", { class: ["dc-score", s.result.a > s.result.b ? "win" : s.result.a < s.result.b ? "loss" : null] }, `${s.result.a} – ${s.result.b}`) : s.status === "cancelled" ? h("span", { class: "muted" }, B("say.cancelled")) : null),
    planned ? h("div", { class: "dc-cols" }, col("yes", s.yes), col("maybe", s.maybe), col("no", s.no)) : null,
    replays(s),
    planned && !s.posted ? h("p", { class: "dc-bad" }, B("scrims.notPosted")) : null,
    h("div", { class: "dc-foot" }, ago && s.status !== "cancelled" && !s.maps ? score(page, s, act) : null, planned
      ? [h("button", { type: "button", class: "btn-small", onClick: () => (page.draft = { id: s.id, at: toField(s.at), format: s.format, vs: s.vs, opp: s.opp ?? "", note: s.note, weekly: s.weekly }, page.draw(), page.top()) }, B("scrims.edit")), h("button", { type: "button", class: "btn-small danger", onClick: () => act({ cancel: true }) }, B("scrims.cancel"))]
      : h("button", { type: "button", class: "btn-small", onClick: () => act({ forget: true }) }, B("remove"))));
}

export function scrims(page) {
  const s = page.d.server.settings.scrims, keep = (x) => page.keep({ scrims: x }), f = draftOf(page), at = new Date(f.at);
  const seen = previewCard(page, "scrims", () => ({ fresh: !f.id, id: f.id, at: Number.isNaN(at.getTime()) ? "" : new Date(f.at).toISOString(), format: f.format, vs: f.vs, note: f.note, roster: forWhom(page) }), { test: false });
  const list = page.d.server.scrims, planned = list.filter((x) => x.status === "planned").reverse(), past = list.filter((x) => x.status !== "planned").slice(0, 6);
  return h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, form(page, () => seen.draw()),
      h("section", { class: "card" }, h("h2", {}, B("scrims.settings")),
        rostersOf(page).length
          ? row(B("m.rosters"), h("button", { type: "button", class: "btn-small", onClick: () => page.go("rosters") }, B("see")), B("h.rosters"))
          : [row(B("channel"), channelPick(page.d, s.channel, (channel) => keep({ channel }))), s.channel ? trouble(page.d.server.trouble.scrims) : null, row(B("role"), rolePick(page.d, s.role, (role) => keep({ role })), B("scrims.roleHelp"))],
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
