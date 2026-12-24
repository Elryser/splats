// The Discord page's addresses (1.9.3), all under /api/bot, for this PC only: the phone has none of them. The token goes in and
// never comes out.
import type { App } from "../app.ts";
import { achPayload } from "../coach/achievements.ts";
import { buildRecords } from "../analyze/personal_records.ts";
import { dict } from "../i18n_server.ts";
import { imageKey } from "../images/cache.ts";
import { LOCALE_NAMES, LOCALES } from "../lang.ts";
import { opponentsNamed, setPayload } from "../team/team_api.ts";
import { buildSets } from "../team/sets.ts";
import { ASKED, type Can, isText, missing, roleTrouble, serverBits } from "./access.ts";
import { map, rotationNow, session, stats, weapon } from "./commands.ts";
import { COLOR, type Ctx, fit, type Message, ruleOf } from "./message.ts";
import { codeOf, feats, noFeats, recap, rotations, sessionsFor, setResult, week } from "./publish.ts";
import { clean, type ServerSettings, TIERS_FROM } from "./settings.ts";
import type { Scrim } from "./state.ts";
import { newId, scrimCard } from "./team.ts";
import { askNow, best, nextDue, pollMessage } from "./polls.ts";
import { hello, menuCard, own } from "./welcome.ts";
import { goesTo, rosterOf } from "./rosters.ts";

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const POSTING: Can[] = ["view", "send", "embeds", "files", "history"], ANSWERED: Can[] = [...POSTING, "reactions"], ASKING: Can[] = ["view", "send", "history", "polls"];

/** The replay codes of a scrim that was played, each with its map. */
function codesOf(app: App, c: Ctx | null, s: Scrim) {
  return !c || !s.set ? [] : s.set.keys.flatMap((k, i) => {
    const m = app.repo.getMatch(c.acc, k), x = m ? codeOf(c, m) : null;
    return m && x ? [{ n: i + 1, code: x.code, until: x.until, map: `${ruleOf(c, m.rule)}, ${c.loc.name("stage", m.stageId, m.stageName)}` }] : [];
  });
}

export function botPayload(app: App) {
  const { bot } = app, c = bot.config(), list = [...bot.places.values()], server = bot.places.get(c.server) ?? list[0] ?? null;
  const base = {
    state: bot.state, name: c.name, on: c.on, linked: !!c.token, status: c.status, app: c.app || null, invite: bot.invite(), members: bot.members, assistant: app.micro.level(),
    langs: LOCALES.map((l) => [l, LOCALE_NAMES[l]]), servers: list.map((p) => ({ id: p.id, name: p.name, members: p.members })), server: null as unknown,
  };
  if (!server) return base;
  const set = bot.settings(server.id), st = bot.saved(server.id), at = (ch: string, need: Can[] = POSTING) => bot.trouble(server.id, ch, need), name = (u: string) => bot.nameOf(server.id, u) ?? "?", people = (l: string[]) => l.map((id) => ({ id, name: name(id) })), now = bot.today();
  const c1 = bot.example(server.id, set), plan = (p: typeof set.polls.list[number]) => goesTo(set, p).map((x) => at(x.channel, ASKING)).find((x) => x) ?? null, order = (id: string | null) => server.channels.find((x) => x.id === id)?.position ?? -1;
  base.server = {
    id: server.id, name: server.name, members: server.members, settings: set, missing: missing(serverBits(server), ASKED),
    channels: server.channels.filter(isText).sort((a, b) => order(a.parent_id) - order(b.parent_id) || a.position - b.position).map((x) => ({ id: x.id, name: x.name, group: server.channels.find((g) => g.id === x.parent_id)?.name ?? null })),
    roles: server.roles.filter((r) => r.id !== server.id && !r.managed).sort((a, b) => b.position - a.position).map((r) => ({ id: r.id, name: r.name, color: r.color ? `#${r.color.toString(16).padStart(6, "0")}` : null, trouble: roleTrouble(server, r) })),
    trouble: {
      recap: at(set.recap.channel), rotations: at(set.rotations.channel), feats: at(set.feats.channel), week: at(set.week.channel), results: at(set.results.channel), scrims: at(set.scrims.channel, ANSWERED), sheet: at(set.scrims.sheet),
      polls: set.polls.list.map(plan).find((x) => x) ?? null, rosters: set.rosters.list.map((r) => at(r.channel, ANSWERED) ?? at(r.polls, ASKING)).find((x) => x) ?? null, welcome: at(set.welcome.channel), roles: set.roles.menus.map((m) => at(m.channel, ANSWERED)).find((x) => x) ?? null,
    },
    /** Each roster's channel, and the player's own teams: one can be tied to a roster. */
    rosters: Object.fromEntries(set.rosters.list.map((r) => [r.id, { scrims: at(r.channel, r.polls ? ANSWERED : [...ANSWERED, "polls"]), polls: at(r.polls, ASKING) }])), teams: app.accountId ? app.repo.teams(app.accountId).map((t) => ({ id: t.id, name: t.name })) : [],
    scrims: st.scrims.map((s) => ({ id: s.id, roster: s.roster ?? null, by: s.by ?? null, at: s.at, format: s.format, vs: s.vs, opp: s.opp, note: s.note, weekly: s.weekly, status: s.status, result: s.result, posted: !!s.message, maps: s.set?.keys.length ?? 0, codes: codesOf(app, c1, s), yes: people(s.yes), maybe: people(s.maybe), no: people(s.no) })).sort((a, b) => b.at.localeCompare(a.at)),
    /** The polls prepared: what is wrong with their channel, when each one leaves next. */
    plans: Object.fromEntries(set.polls.list.map((p) => [p.id, { trouble: plan(p), next: p.on ? nextDue(p, now, st.plans[p.id]?.sent ?? null, st.plans[p.id]?.armed ?? null)?.toISOString() ?? null : null }])),
    polls: st.polls.filter((p, i, l) => !p.closed || i >= l.length - 6).reverse().map((p) => ({ id: p.id, plan: p.plan, roster: p.roster ?? null, name: p.name, kind: p.kind, question: p.question, until: p.until, closed: p.closed, at: p.at, voters: new Set(Object.values(p.votes).flat()).size, best: p.kind === "week" ? best(p, now) : [], answers: p.answers.map((a) => ({ ...a, who: people(p.votes[a.n] ?? []) })) })),
    log: st.log.slice(-30).reverse().map((l) => ({ ...l, channel: server.channels.find((x) => x.id === l.channel)?.name ?? null })),
    done: Object.fromEntries(["recap", "rotations", "feats", "week", "results", "scrim", "poll", "welcome", "roles", "message"].map((k) => [k, st.log.findLast((l) => l.what === k && l.ok)?.at ?? null])),
  };
  return base;
}

/** What a part would post, as things are now: the real figures, and an example where nothing has happened yet. */
export function example(app: App, c: Ctx, part: string, b: Record<string, unknown>): Message | null {
  const { repo } = app, { set } = c;
  if (part === "recap" || part === "live") {
    const { sessions, rows } = sessionsFor(c), s = sessions.find((x) => x.keys.length >= set.recap.min) ?? sessions[0];
    return s ? recap(c, s, rows, part === "live") : null;
  }
  if (part === "rotations") {
    const m = rotations(c, app.schedules.all(c.now), set.rotations);
    return m.embeds?.length ? m : null;
  }
  if (part === "feats") {
    const tiers: string = TIERS_FROM[set.feats.tier], d = dict(c.lang), r = buildRecords(repo.allMatches({ accountId: c.acc }), app.settings().sessionGapMin).find((x) => x.id === "kills");
    const done = achPayload(repo, c.acc, c.loc, app.settings().sessionGapMin, c.lang, c.now).items.filter((a) => a.done && a.name && tiers.includes(a.tier)).slice(0, 2);
    return feats(c, { ...noFeats(), records: set.feats.records && r ? [{ what: d.records.kills, value: String(r.value), old: String(r.value - 1) }] : [], done: done.map((a) => ({ name: a.name!, desc: a.desc ?? "", tier: a.tier })), streak: set.feats.streak });
  }
  if (part === "week") return week(c, c.now, 0) ?? week(c, c.now, 1);
  if (part === "results") {
    const s = buildSets(repo.teamRows({ accountId: c.acc, modes: ["private"] })).filter((x) => x.matches.length >= 2).at(-1), it = s ? setPayload(repo, c.acc, s.id, c.loc) : null;
    return it ? setResult(c, it, it.opponent.name) : null;
  }
  if (part === "scrims") {
    const at = Date.parse(String(b.at ?? "")), s = app.bot.saved(String(b.server)).scrims.filter((x) => x.status === "planned").sort((x, y) => x.at.localeCompare(y.at)).find((x) => !b.id || x.id === b.id), word = (k: string, n: number, d = "") => (typeof b[k] === "string" ? (b[k] as string).slice(0, n) : d);
    const base: Scrim = !b.fresh && s ? s : { id: newId(), roster: rosterOf(set, typeof b.roster === "string" ? b.roster : null)?.id ?? null, at: new Date(c.now.getTime() + 2 * 86_400_000).toISOString(), format: "", vs: "", opp: null, note: "", weekly: false, channel: "", message: null, event: null, yes: [], maybe: [], no: [], told: [], status: "planned", result: null };
    return scrimCard(c, { ...base, at: Number.isFinite(at) ? new Date(at).toISOString() : base.at, format: word("format", 30, base.format), vs: word("vs", 60, base.vs), note: word("note", 300, base.note) }, true);
  }
  if (part === "polls") {
    const p = set.polls.list.find((x) => x.id === b.id), a = p ? askNow(c, p) : null;
    return p && a ? pollMessage({ ...p, role: goesTo(set, p)[0].role }, a) : null;
  }
  if (part === "commands") {
    const gun = [...repo.weaponCounts(c.acc)].sort((x, y) => y.n - x.n)[0]?.weaponId ?? "", last = repo.allMatches({ accountId: c.acc }).at(-1);
    switch (b.command) {
      case "stats": return stats(c, { mode: "x" });
      case "weapon": return weapon(c, gun);
      case "map": return map(c, last?.stageId ?? "");
      case "session": return session(c);
      default: return rotationNow(c);
    }
  }
  if (part === "welcome") return hello(c, ["1"], { name: app.bot.places.get(String(b.server))?.name ?? "", members: app.bot.places.get(String(b.server))?.members ?? 1 });
  if (part === "roles") {
    const m = set.roles.menus.find((x) => x.id === b.id);
    return m ? menuCard(c, m) : null;
  }
  if (part === "messages") {
    const m = set.messages.list.find((x) => x.id === b.id);
    return m ? own(m) : null;
  }
  return null;
}

export async function botRoute(app: App, req: Request, url: URL, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const p = url.pathname.slice("/api/bot".length), { bot } = app;
  if (req.method === "GET") {
    if (p === "") return json(botPayload(app));
    if (p === "/live") return bot.stream();
    if (p === "/opponents") return json({ list: app.accountId ? opponentsNamed(app.repo, app.accountId).list.map((o) => ({ id: o.id, name: o.name, lead: o.lead })) : [] });
    return null;
  }
  if (req.method !== "POST") return null;
  const b = await body(), server = String(b.server ?? ""), now = () => json(botPayload(app));
  if (p === "/connect") {
    const r = await bot.connect(typeof b.token === "string" ? b.token : "");
    return r.ok ? now() : json({ code: `token_${r.code}` }, 400);
  }
  if (p === "/forget") return bot.forget(), now();
  if (p === "") return bot.saveBot(b), now();
  if (!bot.places.has(server)) return json({ code: "no_server" }, 404);
  if (p === "/server") return bot.save(server, b.settings), now();
  if (p === "/preview") {
    if (b.part === "rotations" || b.part === "commands") await bot.maps();
    // What is on the page may not be saved yet.
    const set: ServerSettings = clean(b.settings ?? {}, bot.settings(server)), c = bot.example(server, set), m = c ? example(app, c, String(b.part ?? ""), b) : null;
    if (!m) return json({ message: null });
    const f = fit(m), pic = (u?: { url: string }) => {
      // Pictures of this PC, and those Discord takes on the web when this PC has them too: the page asks nothing of anybody.
      const key = !u ? null : u.url.startsWith("attachment://") ? f.pics?.find((x) => u.url.endsWith(`/${x.name}`))?.key : imageKey(u.url);
      return key && app.images.has(key) ? { url: `/img/${key}` } : undefined;
    };
    return json({ message: { content: f.content, poll: f.poll, embeds: f.embeds?.map((e) => ({ ...e, color: `#${(e.color ?? COLOR.lime).toString(16).padStart(6, "0")}`, thumbnail: pic(e.thumbnail), image: pic(e.image) })) } });
  }
  const done = (r: string) => (r === "ok" ? now() : json({ code: r }, r === "not_found" ? 404 : 409));
  if (p === "/scrim") return done(await bot.scrim(server, b));
  if (p === "/poll") return done(await bot.poll(server, String(b.id ?? ""), b.what === "close" ? "close" : b.what === "forget" ? "forget" : "send"));
  if (p === "/menu") return done(await bot.menu(server, String(b.id ?? "")));
  if (p === "/message") return done(await bot.message(server, String(b.id ?? ""), b.what === "delete" ? "delete" : "send"));
  if (p === "/test") {
    const set = bot.settings(server), c = bot.example(server, set), part = String(b.part ?? ""), m = c ? example(app, c, part, { server }) : null;
    return done(!m || !c ? "nothing" : await bot.trial(server, part, m));
  }
  return null;
}
