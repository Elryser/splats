// The Discord page (1.9.3): the player's own bot, as a dashboard. Each part has its page: what it posts, where, and the message
// as the server will see it. Everything is kept as soon as it is changed, and the page follows the bot live.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { copyText, L, tintPage } from "./common.js";
import { fmtTime } from "../format.js";
import { B, dayHour, ico, pick, row, toggle } from "./discord_parts.js";
import * as posts from "./discord_posts.js";
import * as team from "./discord_team.js";
import * as own from "./discord_server.js";
import { polls } from "./discord_polls.js";
import { rosterName, rosters } from "./discord_rosters.js";
import { segment } from "./studio_parts.js";

const GROUPS = [["posts", ["recap", "rotations", "feats", "week"]], ["team", ["scrims", "polls", "results", "rosters"]], ["ask", ["commands"]], ["server", ["welcome", "roles", "messages"]]];
const PARTS = GROUPS.flatMap(([, l]) => l), TEAM = GROUPS[1][1];
/** Alone, the team's parts are not shown; with a team, they come first. */
const groupsOf = (d) => {
  const p = d.server.settings.profile;
  return p === "solo" ? GROUPS.filter(([g]) => g !== "team") : p === "team" ? [GROUPS[1], GROUPS[0], ...GROUPS.slice(2)] : GROUPS;
};
const DRAW = { ...posts, ...team, ...own, polls, rosters };
const isOn = (d, k) => {
  const s = d.server.settings;
  return k === "messages" ? s.messages.list.some((m) => m.message || m.at) : k === "roles" ? s.roles.menus.some((m) => m.message) : k === "polls" ? s.polls.list.some((p) => p.on) || d.server.polls.some((p) => !p.closed) : k === "rosters" ? s.rosters.list.length > 0 : k === "scrims" ? (!!s.scrims.channel || s.rosters.list.length > 0) && d.server.scrims.some((x) => x.status === "planned") : s[k].on;
};
const TINTS = { on: "ok", connecting: "", off: "", unreachable: "bad", bad_token: "bad", none: "", members_off: "" };

export async function render(root, ctx, arg) {
  tintPage("private");
  if (ctx.status?.readOnly) return mount(root, h("section", { class: "card" }, h("p", {}, B("pcOnly"))));
  const page = { ctx, d: await ctx.api.get("/api/bot"), seen: {}, part: PARTS.includes(arg) ? arg : "home", draft: null, open: null, write: null, opponents: null };
  const head = h("div", { class: "page-head st-head" }), body = h("div", { class: "dc" }), msg = h("p", { class: "st-msg", role: "status" });
  const say = (text, bad = false) => (mount(msg, text), msg.classList.toggle("bad", bad));

  page.go = (part) => {
    page.part = part;
    // The address follows, without the page being made again: what was being written stays.
    history.replaceState(null, "", `#/discord${part === "home" ? "" : `/${part}`}`);
    page.draw();
    page.top();
  };
  page.top = () => window.scrollTo({ top: 0, behavior: "smooth" });
  page.keep = async (patch, quiet = false) => {
    try {
      page.d = await ctx.api.post("/api/bot/server", { server: page.d.server.id, settings: patch });
      say("");
    } catch (e) {
      say(t("common.error", { msg: e.message }), true);
    }
    if (!quiet) page.draw();
  };
  page.act = async (path, b = {}, refused = null) => {
    try {
      page.d = await ctx.api.post(`/api/bot${path}`, { server: page.d.server?.id, ...b });
      say("");
      page.draw();
      return true;
    } catch (e) {
      if (refused) refused(e.code);
      else say(B("e.failed"), true);
      return false;
    }
  };
  /** Draws everything again; the one who goes with the keyboard stays where they were. */
  page.draw = () => {
    if (page.d.server?.settings.profile === "solo" && TEAM.includes(page.part)) {
      page.part = "home";
      history.replaceState(null, "", "#/discord");
      page.top();
    }
    const was = body.contains(document.activeElement) ? [...body.querySelectorAll("button, input, select, textarea")].indexOf(document.activeElement) : -1;
    drawHead();
    mount(body, !page.d.linked || page.d.state === "bad_token" ? setup(page) : !page.d.server ? invite(page) : [nav(page), h("div", { class: "dc-page" }, page.part === "home" ? home(page) : DRAW[page.part](page))]);
    if (was >= 0) body.querySelectorAll("button, input, select, textarea")[was]?.focus({ preventScroll: true });
  };
  const drawHead = () => {
    const { linked, state, on } = page.d;
    mount(head, h("div", { class: "st-title" }, h("h1", { class: "page-title" }, t("discord.title")), linked ? h("div", { class: "st-pills" }, h("span", { class: ["st-pill", TINTS[state]] }, h("i"), B(`s.${state}`))) : null),
      linked && state !== "bad_token" ? h("div", { class: "head-side" }, h("button", { type: "button", class: ["btn-small", on ? null : "primary"], onClick: () => page.act("", { on: !on }) }, B(on ? "pause" : "resume"))) : null);
  };
  mount(root, head, msg, body);
  page.draw();

  // The answers of the members, the messages that leave: followed as they happen.
  const live = new EventSource("/api/bot/live");
  let n = null, timer = 0;
  live.onmessage = (e) => {
    if (!root.isConnected || !root.contains(body)) return live.close();
    if (n !== null && n !== e.data) {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const next = await ctx.api.get("/api/bot").catch(() => null);
        if (!next || !root.contains(body)) return;
        const typing = body.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName) && document.activeElement.type !== "checkbox", same = JSON.stringify(next) === JSON.stringify(page.d);
        page.d = next;
        // Never under the fingers of someone who writes.
        if (same) return;
        if (typing) drawHead();
        else page.draw();
      }, 400);
    }
    n = e.data;
  };
}

function nav(page) {
  const { d } = page, item = (k) => h("button", { type: "button", "aria-current": page.part === k ? "page" : null, onClick: () => page.go(k) }, ico(k), h("span", {}, B(`m.${k}`)), k === "home" ? null : h("i", { class: isOn(d, k) ? "on" : null, title: isOn(d, k) ? t("settings.on") : null }));
  const face = h("b", { class: "dc-crest" }, d.server.name.slice(0, 1).toUpperCase());
  return h("nav", { class: "card dc-nav", "aria-label": t("discord.title") }, h("div", { class: "dc-server" }, face, d.servers.length > 1
    ? pick(B("server"), d.servers.map((s) => [s.id, s.name]), d.server.id, (server) => (page.seen = {}, page.draft = null, page.act("", { server })))
    : h("span", {}, d.server.name, h("small", {}, B("membersN", { n: d.server.members })))),
    segment(B("p.label"), [["solo", B("p.solo")], ["team", B("p.team")]], d.server.settings.profile, (profile) => page.keep({ profile })),
    item("home"), groupsOf(d).map(([g, l]) => [h("h3", {}, B(`g.${g}`)), l.map(item)]));
}

function home(page) {
  const { d } = page, { server } = d, name = (id) => server.channels.find((c) => c.id === id)?.name;
  const solo = server.settings.profile === "solo", kept = solo && (server.settings.scrims.channel || server.settings.polls.list.length || server.settings.rosters.list.length || server.settings.results.on);
  const card = (k) => {
    const on = isOn(d, k), s = server.settings[k], direct = !["scrims", "polls", "rosters", "messages", "roles"].includes(k), bad = server.trouble[k] && (on || !direct) ? B(server.trouble[k].code === "gone" ? "t.gone" : "t.short") : null;
    const where = k === "commands" ? (s.on ? B("cmds.n", { n: s.list.filter((c) => !solo || !own.TEAM_ONLY.includes(c)).length }) : "") : k === "messages" || k === "polls" || k === "rosters" ? (s.list.length ? String(s.list.length) : "") : k === "roles" ? "" : name(s.channel) ? `#${name(s.channel)}` : "";
    return h("section", { class: ["card dc-part", on ? "on" : null] }, h("header", {}, h("span", { class: "dc-ico" }, ico(k)), h("h2", {}, h("button", { type: "button", onClick: () => page.go(k) }, B(`m.${k}`))),
      direct ? toggle(B(`m.${k}`), s.on, async (v) => {
        await page.keep({ [k]: { on: v } });
        // It has nowhere to post yet: its page asks where.
        if (v && k !== "commands" && !page.d.server.settings[k].channel) page.go(k);
      }) : null), h("p", {}, B(`d.${k}`)), h("footer", { class: bad ? "bad" : null }, bad ?? where));
  };
  const log = server.log.slice(0, 7), at = (iso) => {
    return new Date(iso).toDateString() === new Date().toDateString() ? fmtTime(iso, L()) : dayHour(iso, { weekday: "short" });
  };
  const next = solo ? null : server.scrims.filter((s) => s.status === "planned").at(-1), auto = h("div");
  page.ctx.api.get("/api/settings").then((s) => mount(auto, row(t("settings.autostart"), toggle(t("settings.autostart"), s.autostart, (autostart) => page.ctx.api.post("/api/settings", { autostart }))))).catch(() => {});
  // Asked once for each server; the switch is then always there, under its name.
  const ask = (p) => h("button", { type: "button", class: "dc-choice", onClick: () => page.keep({ profile: p }) }, h("span", { class: "dc-ico" }, ico(p, 24)), h("span", {}, h("strong", {}, B(`p.${p}`)), h("small", {}, B(`p.${p}Help`))));
  return [
    server.settings.profile ? null : h("section", { class: "card" }, h("h2", {}, B("p.ask")), h("div", { class: "dc-choices" }, ask("solo"), ask("team")), h("p", { class: "muted set-help" }, B("p.askHelp"))),
    server.missing.length ? h("section", { class: "card dc-warn" }, h("p", {}, B("missing", { list: server.missing.map((k) => B(`r.${k}`)).join(", ") })), h("button", { type: "button", class: "btn-small", onClick: (e) => copy(e.target, d.invite) }, B("copyInvite"))) : null,
    next ? h("section", { class: "card dc-next" }, h("div", {}, h("strong", {}, next.vs ? B("say.scrimVs", { team: next.vs }) : B("say.scrim")), h("span", { class: "muted" }, [rosterName(page, next.roster), dayHour(next.at)].filter(Boolean).join(" · "))),
      h("div", { class: "dc-count" }, ["yes", "maybe", "no"].map((k) => h("span", { class: k }, h("b", {}, String(next[k].length)), B(`say.${k}`)))), h("button", { type: "button", class: "btn-small", onClick: () => page.go("scrims") }, B("see"))) : null,
    h("div", { class: "dc-parts" }, groupsOf(d).flatMap(([, l]) => l).map(card)), kept ? h("p", { class: "muted dc-kept" }, B("p.paused")) : null,
    h("div", { class: "dc-two" }, h("section", { class: "card" }, h("h2", {}, B("log")), log.length
      ? h("ul", { class: "dc-log" }, log.map((l) => h("li", { class: l.ok ? null : "bad" }, h("time", {}, at(l.at)), h("span", {}, B(`l.${l.what}`), l.ok ? null : h("small", {}, B(`w.${l.why ?? "refused"}`))), h("span", { class: "muted" }, l.channel ? `#${l.channel}` : ""))))
      : h("p", { class: "muted" }, B("logNone"))),
    h("div", { class: "dc-col" }, h("section", { class: "card" }, h("h2", {}, B("asleep")), h("p", { class: "muted set-help" }, B("asleepHelp")), auto),
      h("section", { class: "card" }, h("h2", {}, B("bot")), row(B("status"), pick(B("status"), [["rotation", B("st.rotation")], ["session", B("st.session")], ["", B("none")]], d.status, (status) => page.act("", { status })), B("statusHelp")),
        row(B("lang"), pick(B("lang"), [["", B("langSame")], ...d.langs], server.settings.lang ?? "", (lang) => page.keep({ lang: lang || null }))),
        h("div", { class: "dc-foot" }, h("button", { type: "button", class: "btn-small", onClick: (e) => copy(e.target, d.invite) }, B("copyInvite")), forget(page))))),
  ];
}
async function copy(button, text) {
  const was = button.textContent;
  mount(button, B(await copyText(text) === false ? "e.failed" : "copied"));
  setTimeout(() => mount(button, was), 2500);
}
/** Asked twice: the settings of the servers go with it. */
function forget(page) {
  const b = h("button", { type: "button", class: "btn-small danger", onClick: () => (b.dataset.sure ? page.act("/forget").then(page.top) : (b.dataset.sure = "1", mount(b, B("forgetSure")))) }, B("forget"));
  return b;
}

const PORTAL = "discord.com/developers/applications";
function steps(list) {
  return h("ol", { class: "st-steps" }, list.map(([title, ...x]) => h("li", {}, h("strong", {}, title), x)));
}
/** First time, or a token Discord refuses: how to make a bot, then its token. */
function setup(page) {
  const refused = page.d.state === "bad_token", token = h("input", { class: "input", type: "password", autocomplete: "off", spellcheck: "false", placeholder: B("setup.token"), "aria-label": B("setup.token") }), msg = h("p", { class: "dc-bad", role: "status" }), send = h("button", { type: "submit", class: "btn-small primary" }, B("setup.link"));
  const form = h("form", { class: "dc-token", onSubmit: async (e) => {
    e.preventDefault();
    send.disabled = true;
    mount(msg);
    const ok = await page.act("/connect", { token: token.value }, (code) => mount(msg, B(["token_shape", "token_token", "token_net"].includes(code) ? `e.${code}` : "e.failed")));
    token.value = "";
    send.disabled = false;
    if (ok) page.draw();
  } }, token, send);
  return h("div", { class: "dc-setup" },
    h("section", { class: "card" }, h("h2", {}, B(refused ? "setup.again" : "setup.title")), h("p", { class: "muted" }, B(refused ? "setup.againHelp" : "setup.help")),
      steps([
        [B("setup.s1"), h("p", {}, B("setup.s1Help")), h("button", { type: "button", class: "btn-small", onClick: (e) => copy(e.target, `https://${PORTAL}`) }, B("setup.copy")), h("small", { class: "muted" }, PORTAL)],
        [B("setup.s2"), h("p", {}, B("setup.s2Help"))],
        [B("setup.s3"), h("p", {}, B("setup.s3Help")), form, msg],
      ]), h("p", { class: "muted set-help" }, B("setup.safe")), refused ? h("div", { class: "dc-foot" }, forget(page)) : null),
    [["both", PARTS.filter((k) => !TEAM.includes(k))], ["more", TEAM]].map(([g, l]) => h("div", { class: "dc-group" }, h("h2", {}, B(`p.${g}`)),
      h("div", { class: "dc-parts" }, l.map((k) => h("section", { class: "card dc-part" }, h("header", {}, h("span", { class: "dc-ico" }, ico(k)), h("h3", {}, B(`m.${k}`))), h("p", {}, B(`d.${k}`))))))));
}
/** Linked, but in no server yet. */
function invite(page) {
  const { d } = page;
  return h("div", { class: "dc-setup" }, h("section", { class: "card" }, h("h2", {}, B(d.on ? "inv.title" : "s.off")), d.on
    ? [h("p", { class: "muted" }, B("inv.help")), h("div", { class: "dc-foot" }, h("button", { type: "button", class: "btn-small primary", onClick: (e) => copy(e.target, d.invite) }, B("copyInvite")), forget(page)), h("p", { class: "muted set-help" }, B(d.state === "on" ? "inv.wait" : `s.${d.state}`))]
    : h("div", { class: "dc-foot" }, h("button", { type: "button", class: "btn-small primary", onClick: () => page.act("", { on: true }) }, B("resume")), forget(page))));
}
