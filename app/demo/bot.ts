// The demo's Discord bot (1.9.3): linked to a pretend server, with a scrim and a poll that members have answered.
import type { App } from "../app.ts";
import { Bot, BOT_META } from "../bot/bot.ts";
import { clean } from "../bot/settings.ts";
import { emptyState, saveRaw, saveState } from "../bot/state.ts";
import { buildSets } from "../team/sets.ts";
import { askNow, pollMessage } from "../bot/polls.ts";
import { wire } from "../bot/message.ts";
import { dict } from "../i18n_server.ts";
import { DEMO_TOKEN, FakeDiscord, fakeLine } from "./discord.ts";

/** Once the demo's matches are there: a scrim that was played, two of its replays online. */
class DemoBot extends Bot {
  override onMatches(acc: string): void {
    const { repo } = this.demo, server = this.config().server, st = this.saved(server), set = buildSets(repo.teamRows({ accountId: acc, modes: ["private"] })).filter((s) => s.matches.length >= 3).at(-1);
    if (set && st.scrims.some((s) => s.id === "demo1") && !st.scrims.some((s) => s.id === "demo0")) {
      const keys = set.matches.map((m) => m.key), at = new Date(set.end);
      for (const [i, code] of ["RH4V9K2TXW7M3QPC", "R8YFN6JD5ZB2L1GS"].entries()) repo.setReplay(acc, keys[i + 1], code);
      saveState(repo, server, { ...st, scrims: [...st.scrims, { ...st.scrims[0], id: "demo0", at: set.start, format: `BO${keys.length % 2 ? keys.length : keys.length + 1}`, vs: "Coral Crew", message: null, maybe: [], status: "done", result: { a: set.wins, b: set.losses }, set: { id: set.id, keys, codes: "", at: at.toISOString() } }] });
    }
    super.onMatches(acc);
  }
  constructor(private demo: App, net: ConstructorParameters<typeof Bot>[1], clock: () => Date) {
    super(demo, net, clock);
  }
}

export function demoBot(app: App, d = new FakeDiscord(), clock: () => Date = () => new Date()): Bot {
  const { repo } = app, now = clock(), ch = (n: string) => d.channels.find((c) => c.name === n)!.id, ro = (n: string) => d.roles.find((r) => r.name === n)!.id, who = (n: string) => d.members.find((m) => m.user.global_name === n)!.user.id;
  if (repo.getMeta(BOT_META) === null) {
    repo.setMeta(BOT_META, JSON.stringify({ token: DEMO_TOKEN, on: true, app: d.app, user: d.me, name: "SPLATS", status: "rotation", server: d.server }));
    const team = { role: ro("Team") }, plan = { id: "demoplan", kind: "week", channel: ch("scrims"), ...team, on: true, every: "week", day: 0, hour: 19, need: 4, slots: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, hour: 21 })), nudge: 12 };
    saveRaw(repo, d.server, clean({
      profile: "team",
      recap: { on: true, channel: ch("results") }, rotations: { on: true, channel: ch("rotations"), role: ro("Team"), alerts: ["x:zones"] }, feats: { on: true, channel: ch("results") },
      scrims: { on: true, channel: ch("scrims"), ...team, event: true }, polls: { list: [plan, { id: "demoplan2", kind: "own", name: "Prochain scrim", channel: ch("general"), question: "On refait un scrim quand ?", answers: [{ emoji: "👍", text: "Dès demain" }, { emoji: "🗓️", text: "Ce week-end" }], every: "once" }] }, commands: { on: true },
      roles: { menus: [{ id: "roles1", channel: ch("general"), items: [{ emoji: "🛡️", role: ro("Support"), label: "" }, { emoji: "⚔️", role: ro("Slayer"), label: "" }] }] },
    }));
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 21), post = (channel: string, emojis: Record<string, string[]>) => {
      const m = d.handle("POST", `/channels/${channel}/messages`, { content: "…" }).data as { id: string };
      for (const [e, l] of Object.entries(emojis)) d.messages.get(m.id)!.reactions.set(e, new Set([d.me, ...l.map(who)]));
      return m.id;
    };
    // The week's poll, already answered: Thursday has everybody.
    const votes = () => {
      const { lang } = app.settings(), p = clean({ polls: { list: [plan] } }).polls.list[0], a = askNow({ d: dict(lang), lang, now }, p);
      if (!a) return {};
      const id = (d.handle("POST", `/channels/${p.channel}/messages`, wire(pollMessage(p, a)) as Record<string, unknown>).data as { id: string }).id, times = a.answers.filter((x) => x.at).length, l: string[][] = [["Kaito", "Yuzu"], ["Kaito", "Mira", "Yuzu", "Nox"], ["Mira", "Nox", "Pip"], ["Kaito", "Mira"]];
      const chosen = Object.fromEntries(l.slice(-times).map((names, i) => [Math.max(1, times - l.length + 1) + i, names.map(who)]));
      for (const [n, u] of Object.entries(chosen)) d.messages.get(id)!.votes.set(Number(n), new Set(u));
      return { polls: [{ id: "demo2", plan: "demoplan", name: "", kind: "week" as const, question: a.question, answers: a.answers.map((x, i) => ({ n: i + 1, text: x.text, at: x.at })), multi: true, channel: p.channel, message: id, role: p.role, need: 4, nudge: 0, at: ago(130), until: new Date(now.getTime() + a.hours * 3600_000).toISOString(), votes: chosen, closed: false, nudged: true, news: null, said: "" }], plans: { demoplan: { armed: now.toISOString(), sent: ago(130) } } };
    };
    const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
    saveState(repo, d.server, {
      ...emptyState(), since: { recap: now.toISOString() }, people: Object.fromEntries(d.members.map((m) => [m.user.id, m.user.global_name])),
      scrims: [{
        id: "demo1", at: at.toISOString(), format: "BO7", vs: "Kraken Club", opp: null, note: "", weekly: false, channel: ch("scrims"), message: post(ch("scrims"), { "✅": ["Kaito", "Mira", "Yuzu"], "❔": ["Nox"], "❌": [] }), event: null,
        yes: ["Kaito", "Mira", "Yuzu"].map(who), maybe: [who("Nox")], no: [], told: [], status: "planned", result: null,
      }],
      ...votes(),
      log: [
        { at: ago(1510), what: "remind", channel: ch("scrims"), ok: true }, { at: ago(905), what: "recap", channel: ch("results"), ok: true }, { at: ago(870), what: "feats", channel: ch("results"), ok: true }, { at: ago(130), what: "poll", channel: ch("scrims"), ok: true },
      ],
    });
  }
  return new DemoBot(app, { send: d.send, line: fakeLine(d) }, clock);
}
