// The polls of the Discord page (1.9.3): the ones the player prepares, sent now or by themselves, and what the members answered.
import { h, mount } from "../dom.js";
import { toField } from "../discord_md.js";
import { B, channelPick, dayHour, dayNames, field, hourName, hours, ico, pick, previewCard, rolePick, row, toggle, trouble } from "./discord_parts.js";
import { rosterName, rostersOf, sentTo } from "./discord_rosters.js";

const MOST = 10, NEW = () => crypto.randomUUID().replace(/-/g, "").slice(0, 10);
/** Monday first. */
const days = () => [1, 2, 3, 4, 5, 6, 0].map((i) => dayNames()[i]);
const lasts = (n) => (n < 48 ? B("hoursN", { n }) : B("polls.days", { n: Math.round(n / 24) }));
const START = {
  week: { slots: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, hour: 21 })), multi: true, none: true, every: "week", day: 0, hour: 19 },
  own: { answers: [{ emoji: "", text: "" }, { emoji: "", text: "" }], multi: false, hours: 24, every: "once" },
};
/** "?" stays with the word before it. */
const tight = (s) => s.replace(/ (?=[?!:;»])/g, "\u00a0");
/** Its name for the player, or what it asks. */
const called = (p) => p.name || p.question || B(`polls.${p.kind}`);

/** A list with long words in it. */
const wide = (el) => (el.setAttribute("data-wide", ""), el);
/** What the members chose: each answer with its names; an hour of the week opens a scrim there. */
function results(page, p) {
  const most = Math.max(1, ...p.answers.map((a) => a.who.length));
  return h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, tight(p.question), rosterName(page, p.roster) ? h("small", { class: "muted" }, rosterName(page, p.roster)) : null), h("span", { class: ["dc-state", p.closed ? null : "on"] }, B(p.closed ? "polls.closed" : "polls.open"))),
    h("ul", { class: "dc-votes" }, p.answers.map((a) => {
      const soon = a.at && new Date(a.at) > new Date(), inside = [h("b", {}, a.text), h("i", {}, h("u", { style: { width: `${Math.round(a.who.length / most * 100)}%` } })), h("strong", {}, String(a.who.length)), a.who.length ? h("small", {}, a.who.map((x) => x.name).join(", ")) : null];
      return h("li", { class: p.best.includes(a.n) ? "best" : null }, soon ? h("button", { type: "button", onClick: () => (page.draft = { id: null, at: toField(a.at), format: "", vs: "", opp: "", note: "", weekly: false, roster: p.roster }, page.go("scrims")) }, inside) : h("div", {}, inside));
    })),
    h("p", { class: "muted set-help" }, [B(p.voters === 1 ? "polls.votersOne" : "polls.voters", { n: p.voters }), p.closed ? "" : dayHour(p.until), p.kind === "week" && !p.closed ? B("polls.click") : ""].filter(Boolean).join(" · ")),
    h("div", { class: "dc-foot" }, h("button", { type: "button", class: "btn-small", onClick: () => (page.result = p.id, page.act("/poll", { id: p.id, what: p.closed ? "forget" : "close" })) }, B(p.closed ? "remove" : "polls.close"))));
}

/** One at a time when several are open: each roster has its own. */
function answered(page, l) {
  // The same poll for each roster: its name would say nothing.
  const p = l.find((x) => x.id === page.result) ?? l.find((x) => !x.closed) ?? l[0], same = l.every((x) => x.plan === l[0].plan && rosterName(page, x.roster));
  const name = (x) => [same ? "" : called({ ...x, name: page.d.server.settings.polls.list.find((y) => y.id === x.plan)?.name ?? x.name, question: x.kind === "week" ? "" : x.question }).slice(0, 34), rosterName(page, x.roster)].filter(Boolean).join(" · ");
  return !p ? null : [l.length > 1 ? h("div", { class: "dc-chips" }, l.map((x) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(x === p), onClick: () => (page.result = x.id, page.draw()) }, name(x)))) : null, results(page, p)];
}

function choices(page, add) {
  const one = (kind, icon) => h("button", { type: "button", class: "dc-choice", onClick: () => add(kind) }, h("span", { class: "dc-ico" }, ico(icon, 24)), h("span", {}, h("strong", {}, B(`polls.${kind}`)), h("small", {}, B(`polls.${kind}Help`))));
  return h("div", { class: "dc-choices" }, one("week", "week"), one("own", "polls"));
}

/** The hours proposed, day by day: a click takes one off, the list adds one. */
function slots(p, set) {
  const n = p.slots.length + (p.none ? 1 : 0);
  return h("div", { class: "dc-set" }, h("strong", {}, B("polls.slots")), h("p", { class: "muted set-help" }, B("polls.slotsHelp", { n })),
    h("div", { class: "dc-slots" }, days().map((name, day) => {
      const mine = p.slots.filter((s) => s.day === day), add = pick(name, [["", "+"], ...hours().filter(([x]) => !mine.some((s) => s.hour === x))], "", (v) => v !== "" && set({ slots: [...p.slots, { day, hour: Number(v) }] }));
      add.disabled = n >= MOST;
      return h("div", {}, h("b", {}, name), h("div", { class: "dc-chips" }, mine.map((s) => h("button", { type: "button", class: "btn-small", "aria-pressed": "true", onClick: () => set({ slots: p.slots.filter((x) => x !== s) }) }, hourName(s.hour))), add));
    })));
}
function answers(p, set) {
  const put = (i, x) => set((y) => ({ answers: y.answers.map((a, k) => (k === i ? { ...a, ...x } : a)) }), true);
  return h("div", { class: "dc-set" }, h("strong", {}, B("polls.answers")), h("div", { class: "dc-items" }, p.answers.map((a, i) => h("div", { class: "dc-item dc-answer" },
    h("input", { class: "input", type: "text", value: a.emoji, placeholder: "🙂", maxlength: 40, "aria-label": "Emoji", onChange: (e) => put(i, { emoji: e.target.value }) }), h("input", { class: "input", type: "text", value: a.text, maxlength: 55, "aria-label": B("polls.answer", { n: i + 1 }), placeholder: B("polls.answer", { n: i + 1 }), onChange: (e) => put(i, { text: e.target.value }) }),
    h("button", { type: "button", class: "btn-small dc-x", "aria-label": B("remove"), title: B("remove"), disabled: p.answers.length < 3, onClick: () => set({ answers: p.answers.filter((_, k) => k !== i) }) }, ico("x", 16)))),
    p.answers.length < MOST ? h("button", { type: "button", class: "btn-small", onClick: () => set({ answers: [...p.answers, { emoji: "", text: "" }] }) }, B("polls.addAnswer")) : null));
}
/** The day and the hour, as the rhythm wants them. */
function moment(p, set) {
  const hour = pick(B("hour"), hours(), p.hour, (x) => set({ hour: Number(x) })), wide = (...x) => row(B("polls.when"), h("div", { class: "dc-when" }, x), p.kind === "week" ? B("polls.weekRule") : null);
  if (p.every === "once") return row(B("polls.when"), h("input", { class: "input", type: "datetime-local", value: p.at ? toField(p.at) : "", "aria-label": B("polls.when"), onChange: (e) => set({ at: e.target.value ? new Date(e.target.value).toISOString() : null }) }), p.kind === "week" ? B("polls.weekRule") : null);
  if (p.every === "day") return row(B("polls.when"), hour);
  if (p.every === "month") return wide(pick(B("polls.when"), Array.from({ length: 28 }, (_, i) => [i + 1, B("polls.nth", { n: i + 1 })]), p.date, (x) => set({ date: Number(x) })), hour);
  return wide(pick(B("polls.when"), dayNames().map((n, i) => [i, n]), p.day, (x) => set({ day: Number(x) })), hour);
}

export function polls(page) {
  const { server } = page.d, all = () => page.d.server.settings.polls.list, put = (l, quiet = false) => page.keep({ polls: { list: l } }, quiet), list = all(), add = (kind) => {
    const id = NEW(), like = list.at(-1);
    page.poll = id;
    page.pollNew = false;
    // The channel and the role of the one before: most often the same.
    put([...all(), { id, kind, name: "", question: "", rosters: like?.rosters ?? server.settings.rosters.list.map((r) => r.id), channel: like?.channel ?? server.settings.scrims.channel, role: like?.role ?? server.settings.scrims.role, need: 4, ...START[kind] }]);
  };
  const seen = server.polls.filter((p, i) => !p.closed || i < 2), p = list.find((x) => x.id === page.poll) ?? list[0];
  if (!p || page.pollNew) {
    return [h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, B(p ? "polls.add" : "m.polls")), p ? h("button", { type: "button", class: "btn-small", "aria-label": B("remove"), onClick: () => (page.pollNew = false, page.draw()) }, ico("x", 16)) : null), h("p", { class: "muted" }, B("h.polls")), choices(page, add)), p ? null : answered(page, seen)];
  }
  const view = previewCard(page, "polls", () => ({ id: p.id }), { test: false }), msg = h("span", { class: "muted", role: "status" }), info = server.plans[p.id] ?? {};
  // One change after the other, each on what the last one left: a field is often kept as the next one is being written.
  const set = (x, quiet = false) => (page.keeping = (page.keeping ?? Promise.resolve()).then(async () => {
    await put(all().map((y) => (y.id === p.id ? { ...y, ...(typeof x === "function" ? x(y) : x) } : y)), quiet);
    if (quiet) view.draw();
  }));
  // Where it goes: to its rosters, or in a channel of its own.
  const mine = rostersOf(page).filter((r) => p.rosters.includes(r.id)), placed = mine.length ? mine.some((r) => r.polls || r.channel) : !!p.channel, calls = mine.length ? mine.some((r) => r.role) : !!p.role;
  const open = server.polls.some((x) => x.plan === p.id && !x.closed), text = (k, max, more = {}) => h("input", { class: "input", type: "text", value: p[k], maxlength: max, onChange: (e) => set({ [k]: e.target.value }, true), ...more });
  const send = h("button", { type: "button", class: "btn-small primary", disabled: !placed, onClick: async () => {
    send.disabled = true;
    const ok = await page.act("/poll", { id: p.id, what: "send" }, (code) => mount(msg, B(code === "empty" ? "e.empty_poll" : code === "no_channel" ? "e.no_channel" : "e.failed")));
    send.disabled = false;
    // Those just sent.
    if (ok) page.result = null, page.draw(), page.top();
  } }, B("polls.publish"));
  return [h("div", { class: "dc-two" },
    h("div", { class: "dc-col" }, h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, called(p)), h("button", { type: "button", class: "btn-small", onClick: () => (page.pollNew = true, page.draw()) }, B("polls.add"))),
      list.length > 1 ? h("div", { class: "dc-chips" }, list.map((x) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(x.id === p.id), onClick: () => (page.poll = x.id, page.draw()) }, called(x).slice(0, 34)))) : null,
      rostersOf(page).length ? sentTo(page, mine.map((r) => r.id), (rosters) => set({ rosters })) : null, mine.length ? null : row(B("channel"), channelPick(page.d, p.channel, (channel) => set({ channel }))),
      placed ? trouble(info.trouble) : h("p", { class: "dc-bad" }, B("t.noChannel")), mine.length ? null : row(B("role"), rolePick(page.d, p.role, (role) => set({ role }))),
      field(B("polls.question"), text("question", 300, { placeholder: p.kind === "week" ? B("polls.auto") : null })), field(B("msg.name"), text("name", 60)),
      p.kind === "week" ? slots(p, set) : answers(p, set),
      p.kind === "week" ? row(B("polls.none"), toggle(B("polls.none"), p.none, (none) => set({ none }))) : null, row(B("polls.multi"), toggle(B("polls.multi"), p.multi, (multi) => set({ multi }))),
      row(B("polls.hours"), wide(pick(B("polls.hours"), [...(p.kind === "week" ? [[0, B("polls.until")]] : []), ...[6, 12, 24, 48, 72, 168, 336].map((n) => [n, lasts(n)])], p.hours, (x) => set({ hours: Number(x) })))),
      p.kind === "week" ? row(B("polls.need"), pick(B("polls.need"), [2, 3, 4, 5, 6, 8].map((n) => [n, n]), p.need, (need) => set({ need: Number(need) })), B("polls.needHelp")) : null,
      calls && page.d.members !== false ? row(B("polls.nudge"), pick(B("polls.nudge"), [[0, B("never")], ...[2, 6, 12, 24].map((n) => [n, B("polls.before", { n })])], p.nudge, (nudge) => set({ nudge: Number(nudge) })), B("polls.nudgeHelp")) : null,
      open ? h("p", { class: "muted set-help" }, B("polls.noEdit")) : null,
      h("div", { class: "dc-foot" }, send, h("button", { type: "button", class: "btn-small danger", onClick: () => (page.poll = null, put(all().filter((x) => x.id !== p.id))) }, B("remove")), msg))),
    h("div", { class: "dc-col" }, answered(page, seen),
      h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, B("polls.on")), toggle(B("polls.on"), p.on, (on) => set({ on }))), h("p", { class: "muted set-help" }, B("polls.onHelp")),
        row(B("polls.every"), pick(B("polls.every"), ["once", "day", "week", "two", "month"].map((x) => [x, B(`polls.e.${x}`)]), p.every, (every) => set({ every }))), moment(p, set),
        p.on && info.next ? h("p", { class: "dc-next-one" }, B("polls.next", { t: new Date(info.next) - Date.now() < 60_000 ? B("polls.soon") : dayHour(info.next) })) : null), view.el))];
}
