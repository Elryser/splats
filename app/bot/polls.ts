// The polls (1.9.3): Discord's own, asked by the bot. The week's: SPLATS writes the dates, reads the votes, tells the evening
// that brings enough players together. Or any question, with the player's own answers. Discord counts, and nobody can change
// a poll once it is posted: what SPLATS adds goes in a message of its own.
import { fmtTime } from "../ui/js/format.js";
import { weekStart } from "../analyze/weekly.ts";
import { colon, COLOR, type Ctx, type Message, plain, role, say, stamp, who } from "./message.ts";
import type { PollPlan } from "./settings.ts";
import type { Poll } from "./state.ts";
import { lastWeekly } from "./when.ts";

/** Discord's limits: ten answers of 55 signs, open for 32 days at most. */
export const MOST_ANSWERS = 10, MOST_HOURS = 768;
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/** The week a poll posted now is about: the one that begins, or the next one from Thursday on. */
export function pollWeek(now: Date): Date {
  return weekStart(now, (now.getDay() + 6) % 7 >= 3 ? -1 : 0);
}
export type Asked = { question: string; answers: { text: string; emoji: string; at: string | null }[]; hours: number };
/** What it would ask now; null: nothing to choose from. An hour that has passed is not proposed any more. */
export function askNow(c: Pick<Ctx, "d" | "lang" | "now">, p: PollPlan): Asked | null {
  if (p.kind === "own") {
    const answers = p.answers.filter((a) => a.text.trim()).slice(0, MOST_ANSWERS).map((a) => ({ text: a.text.trim(), emoji: a.emoji, at: null }));
    return p.question.trim() && answers.length > 1 ? { question: p.question.trim(), answers, hours: p.hours || 24 } : null;
  }
  const monday = pollWeek(c.now), at = (d: number, h: number) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + d, h);
  const slots = p.slots.map((s) => at(s.day, s.hour)).filter((d) => d.getTime() - c.now.getTime() > HOUR).sort((a, b) => a.getTime() - b.getTime()).slice(0, MOST_ANSWERS - (p.none ? 1 : 0));
  if (!slots.length) return null;
  const across = slots.some((d) => d.getMonth() !== slots[0].getMonth());
  const answers = slots.map((d) => ({ text: `${d.toLocaleDateString(c.lang, { weekday: "long", day: "numeric", ...(across ? { month: "short" } : {}) })}${/^(ja|zh)/.test(c.lang) ? " " : ", "}${fmtTime(d.toISOString(), c.lang)}`, emoji: "", at: d.toISOString() }));
  return {
    question: p.question.trim() || say(c, "pollWeek", { d: monday.toLocaleDateString(c.lang, { day: "numeric", month: "long" }) }),
    answers: [...answers, ...(p.none ? [{ text: say(c, "pollNobody"), emoji: "🚫", at: null }] : [])],
    hours: Math.min(MOST_HOURS, Math.max(1, p.hours || Math.ceil((slots.at(-1)!.getTime() - c.now.getTime()) / HOUR))),
  };
}
export function pollMessage(p: PollPlan, a: Asked): Message {
  return { content: p.role ? role(p.role) : undefined, ping: { roles: p.role ? [p.role] : [] }, poll: { question: a.question, answers: a.answers.map(({ text, emoji }) => ({ text, emoji })), multi: p.multi, hours: a.hours } };
}

/** How long after its hour it may still leave: the PC was off. */
export const lateOf = (p: Pick<PollPlan, "every">) => (p.every === "day" ? 6 * HOUR : DAY);
/** The last time it was to be sent; null: never yet. `sent`: when it really was, to count every other week. */
export function due(p: PollPlan, now: Date, sent: string | null): Date | null {
  if (p.every === "once") return p.at && Date.parse(p.at) <= now.getTime() ? new Date(p.at) : null;
  if (p.every === "day") {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), p.hour);
    return d <= now ? d : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, p.hour);
  }
  if (p.every === "month") {
    const d = new Date(now.getFullYear(), now.getMonth(), p.date, p.hour);
    return d <= now ? d : new Date(now.getFullYear(), now.getMonth() - 1, p.date, p.hour);
  }
  const d = lastWeekly(now, p.day, p.hour);
  return p.every === "two" && sent && d.getTime() - Date.parse(sent) < 10 * DAY ? null : d;
}
/** When it leaves next, for the page. `armed`: since when it is on. */
export function nextDue(p: PollPlan, now: Date, sent: string | null, armed: string | null): Date | null {
  if (p.every === "once") return p.at && Date.parse(p.at) > now.getTime() ? new Date(p.at) : null;
  const waits = due(p, now, sent);
  // It should have left while the PC was off: it does in a moment.
  if (waits && armed && waits.toISOString() >= armed && now.getTime() - waits.getTime() < lateOf(p) && (!sent || sent < waits.toISOString())) return now;
  if (p.every === "month") {
    const d = new Date(now.getFullYear(), now.getMonth(), p.date, p.hour);
    return d > now ? d : new Date(now.getFullYear(), now.getMonth() + 1, p.date, p.hour);
  }
  const step = p.every === "day" ? 1 : 7, d = p.every === "day" ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), p.hour) : lastWeekly(now, p.day, p.hour);
  while (d <= now || (p.every === "two" && sent && d.getTime() - Date.parse(sent) < 10 * DAY)) d.setDate(d.getDate() + step);
  return d;
}

/** Its week is behind, or a week has passed since the player's own question ended: SPLATS forgets it, Discord keeps it. */
export function isPast(p: Pick<Poll, "kind" | "closed" | "until" | "answers">, now: Date): boolean {
  const last = p.answers.reduce((x, a) => (a.at && a.at > x ? a.at : x), "");
  return p.closed && (p.kind === "week" && last ? now >= weekStart(new Date(last), -1) : now.getTime() - Date.parse(p.until) >= 7 * DAY);
}

// ---------------------------------------------------------------- the votes

const votesOf = (p: Poll, n: number) => p.votes[n] ?? [];
export const voters = (p: Poll) => [...new Set(Object.values(p.votes).flat())];
/** The hours with the most players, when they are enough; those that have passed do not count. */
export function best(p: Poll, now: Date): number[] {
  const l = p.answers.filter((a) => a.at && Date.parse(a.at) > now.getTime()).map((a) => ({ n: a.n, v: votesOf(p, a.n).length })).filter((x) => x.v >= p.need), top = Math.max(0, ...l.map((x) => x.v));
  return l.filter((x) => x.v === top).map((x) => x.n);
}
/** The word that follows the week's poll: who is there on the best evenings. Null: nothing to say yet. */
export function pollNews(c: Ctx, p: Poll): Message | null {
  if (p.kind !== "week") return null;
  const top = best(p, c.now), text = (n: number) => p.answers.find((a) => a.n === n)!.text;
  if (!top.length && !p.closed) return null;
  const l = p.answers.filter((a) => a.at && votesOf(p, a.n).length).map((a) => ({ a, u: votesOf(p, a.n) })).sort((x, y) => y.u.length - x.u.length || x.a.at!.localeCompare(y.a.at!)).slice(0, 4);
  return {
    embeds: [{
      title: top.length ? say(c, "pollBest", { d: top.map(text).join(" / ") }) : say(c, "pollNever", { n: p.need }), color: top.length ? COLOR.lime : COLOR.grey,
      description: l.map(({ a, u }) => `**${plain(a.text)}** (${u.length})${colon(c)}${u.map(who).join(" ")}`).join("\n"),
    }],
  };
}
/** For the command: where the poll stands. */
export function pollNow(c: Ctx, l: Poll[]): Message {
  const p = l.findLast((x) => !x.closed);
  if (!p) return { embeds: [{ description: say(c, "pollNo"), color: COLOR.grey }] };
  const most = Math.max(1, ...p.answers.map((a) => votesOf(p, a.n).length)), top = best(p, c.now);
  return {
    embeds: [{
      title: plain(p.question), color: top.length ? COLOR.lime : COLOR.violet,
      description: p.answers.map((a) => {
        const u = votesOf(p, a.n), bar = "▰".repeat(Math.round(u.length / most * 5)) + "▱".repeat(5 - Math.round(u.length / most * 5));
        return `${bar} **${plain(a.text)}** (${u.length})${u.length ? ` ${u.map(who).join(" ")}` : ""}${top.includes(a.n) ? " ⭐" : ""}`;
      }).join("\n"), footer: undefined, fields: [{ name: "\u200b", value: say(c, "pollEnds", { r: stamp(p.until, "R") }) }],
    }],
  };
}
/** Those of the role who have not voted, a while before the end. */
export const nudge = (c: Ctx, p: Poll, users: string[]): Message => ({ content: `${users.map(who).join(" ")} ${say(c, "pollNudge", { r: stamp(p.until, "R") })}`, ping: { users }, reply: p.message });
