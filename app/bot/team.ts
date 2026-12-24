// The team's part (1.9.3): who is free this week, the scrims, who comes. Members answer with a reaction, which stays on the
// message while the PC is off: the bot reads them all again when it is back.
import { opponentSheet } from "../team/team_api.ts";
import { weekStart } from "../analyze/weekly.ts";
import { type Card, colon, COLOR, type Ctx, type Message, pct, plain, role, ruleOf, say, stageOf, stamp, weaponOf, who } from "./message.ts";
import { codesField, type SetData, setMaps } from "./publish.ts";
import type { Avail, Scrim } from "./state.ts";

export const ANSWERS = ["✅", "❔", "❌"] as const;
const LISTS = ["yes", "maybe", "no"] as const;
export const DAYS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣"] as const, NONE = "🚫";
/** Players of a team in Splatoon. */
export const TEAM = 4;
/** A set lasts about that long: when SPLATS stops waiting for it, and the end of the event on Discord. */
export const SCRIM_MS = 2 * 3600_000;
const names = (l: string[]) => (l.length ? l.map(who).join("\n") : "\u200b");
export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 10);

/** One answer each: the last one given. */
export function answer(s: Scrim, user: string, emoji: string, on: boolean): boolean {
  const i = ANSWERS.findIndex((x) => same(x, emoji));
  if (i < 0) return false;
  const k = LISTS[i], before = JSON.stringify([s.yes, s.maybe, s.no]);
  if (on) for (const x of LISTS) s[x] = x === k ? [...s[x].filter((u) => u !== user), user] : s[x].filter((u) => u !== user);
  else s[k] = s[k].filter((u) => u !== user);
  return JSON.stringify([s.yes, s.maybe, s.no]) !== before;
}
/** Discord does not always send the sign that asks for a coloured emoji. */
export const same = (a: string, b: string) => a.replace(/\uFE0F/g, "") === b.replace(/\uFE0F/g, "");
/** All the reactions of the message, read again: who is on two lists stays where they were, else the first one wins. */
export function answersOf(s: Scrim, found: string[][]): boolean {
  const before = JSON.stringify([s.yes, s.maybe, s.no]), out: Record<typeof LISTS[number], string[]> = { yes: [], maybe: [], no: [] };
  for (const u of new Set(found.flat())) {
    const on = LISTS.filter((_, i) => found[i]?.includes(u)), was = LISTS.find((k) => s[k].includes(u));
    out[was && on.includes(was) ? was : on[0]].push(u);
  }
  // Those already there keep their place.
  for (const k of LISTS) s[k] = [...s[k].filter((u) => out[k].includes(u)), ...out[k].filter((u) => !s[k].includes(u))];
  return JSON.stringify([s.yes, s.maybe, s.no]) !== before;
}

export const scrimName = (c: Pick<Ctx, "d">, s: Pick<Scrim, "vs">) => (s.vs ? say(c, "scrimVs", { team: plain(s.vs) }) : say(c, "scrim"));
/** `set`: the one it was, for its maps and their replay codes. */
export function scrimCard(c: Ctx, s: Scrim, call = false, set: SetData | null = null): Message {
  const left = TEAM - s.yes.length, over = s.status !== "planned";
  const head = [`${stamp(s.at, "F")}${over ? "" : `, ${stamp(s.at, "R")}`}${s.format ? `\n${plain(s.format)}` : ""}`, s.note ? plain(s.note) : ""].filter(Boolean).join("\n");
  const end = s.status === "cancelled" ? `**${say(c, "cancelled")}**` : s.result ? `**${say(c, s.result.a > s.result.b ? "setWonBare" : s.result.a < s.result.b ? "setLostBare" : "setEvenBare", { a: Math.max(s.result.a, s.result.b), b: Math.min(s.result.a, s.result.b) })}**` : over ? "" : left > 0 ? say(c, left > 1 ? "missingMany" : "missingOne", { n: left }) : say(c, "enough");
  const card: Card = {
    title: scrimName(c, s), color: s.status === "cancelled" ? COLOR.grey : s.result ? (s.result.a > s.result.b ? COLOR.lime : s.result.a < s.result.b ? COLOR.loss : COLOR.grey) : left > 0 ? COLOR.violet : COLOR.lime,
    description: [head, end, set ? setMaps(c, set) : ""].filter(Boolean).join("\n\n"),
    fields: [...LISTS.map((k) => ({ name: `${say(c, k)} (${s[k].length})`, value: names(s[k]), inline: true })), ...(set && c.set.results.codes ? codesField(c, set) : [])], footer: over ? undefined : { text: say(c, "react") },
  };
  const to = c.set.scrims.role;
  return { content: call && to ? role(to) : undefined, embeds: [card], ping: { roles: call && to ? [to] : [] } };
}
/** An hour before: those who said yes, and those who did not decide. */
export function scrimReminder(c: Ctx, s: Scrim): Message {
  const l = [`${s.yes.map(who).join(" ")} ${scrimName(c, s)} ${stamp(s.at, "R")}.`.trim()];
  if (s.maybe.length) l.push(`${s.maybe.map(who).join(" ")} ${say(c, "decide")}`);
  if (s.yes.length < TEAM) l.push(say(c, TEAM - s.yes.length > 1 ? "missingMany" : "missingOne", { n: TEAM - s.yes.length }));
  return { content: l.join("\n"), ping: { users: [...s.yes, ...s.maybe] } };
}
/** The day before, when they are not four. */
export function scrimShort(c: Ctx, s: Scrim): Message {
  const to = c.set.scrims.role, n = TEAM - s.yes.length;
  return { content: `${to ? `${role(to)} ` : ""}${scrimName(c, s)} ${stamp(s.at, "R")}. ${say(c, n > 1 ? "missingMany" : "missingOne", { n })}`, ping: { roles: to ? [to] : [] } };
}
/** What SPLATS knows of the opponent, for the captain's channel. */
export function sheet(c: Ctx, s: Scrim): Message | null {
  const o = s.opp ? opponentSheet(c.app.repo, c.acc, s.opp, c.loc) : null;
  if (!o) return null;
  const guns = o.weapons.slice(0, 6).map((w) => `${weaponOf(c, w.weaponId, w.weaponName)} (${w.n})`).join("\n");
  const maps = o.maps.filter((m) => m.wr.rate != null).slice(0, 6).map((m) => `${stageOf(c, m.stageId, m.stageName)}, ${ruleOf(c, m.rule)}${colon(c)}${pct(c, m.wr.rate!)} (${m.wr.n})`).join("\n");
  return {
    embeds: [{
      title: say(c, "sheet", { team: plain(s.vs || o.name || o.lead) }), color: COLOR.violet, description: `${stamp(s.at, "F")}`,
      fields: [{ name: say(c, "sheetGuns"), value: guns, inline: true }, { name: say(c, "sheetMaps"), value: maps, inline: true }],
    }],
  };
}
/** The event of the server: Discord shows it to everybody and reminds those who follow it. */
export const eventOf = (c: Ctx, s: Scrim) => ({
  name: scrimName(c, s).replace(/\\/g, "").slice(0, 100), privacy_level: 2, entity_type: 3, channel_id: null, scheduled_start_time: s.at, scheduled_end_time: new Date(Date.parse(s.at) + SCRIM_MS).toISOString(),
  entity_metadata: { location: say(c, "place").slice(0, 100) }, description: [s.format, s.note].filter(Boolean).join("\n").slice(0, 900),
});

// ---------------------------------------------------------------- who is free

/** The week a poll posted now is about: the one that begins, or the next one from Thursday on. */
export function pollWeek(now: Date): Date {
  return weekStart(now, (now.getDay() + 6) % 7 >= 3 ? -1 : 0);
}
const dayOf = (p: Avail, i: number, from = p.from) => {
  const [y, m, d] = p.monday.split("-").map(Number);
  return new Date(y, m - 1, d + i, from);
};
export const pollDay = dayOf;
/** The days with the most people, when they are enough. */
export function bestDays(p: Avail, need: number, now: Date): number[] {
  const l = p.days.map((u, i) => ({ i, n: u.length })).filter((x) => x.n >= need && dayOf(p, x.i) > now), top = Math.max(0, ...l.map((x) => x.n));
  return l.filter((x) => x.n === top).map((x) => x.i);
}
export function pollCard(c: Ctx, p: Avail, call = false): Message {
  const best = bestDays(p, c.set.avail.need, c.now), date = (i: number) => dayOf(p, i).toLocaleDateString(c.lang, { weekday: "long", day: "numeric", month: "short" });
  const line = (i: number) => {
    const past = dayOf(p, i, 23) < c.now, u = p.days[i], t = `${DAYS[i]} **${date(i)}**${u.length ? `${colon(c)}${u.map(who).join(" ")}` : ""}`;
    return past ? `${DAYS[i]} ~~${date(i)}~~` : best.includes(i) ? `${t} ⭐` : t;
  };
  const to = c.set.avail.role;
  return {
    content: call && to ? role(to) : undefined, ping: { roles: call && to ? [to] : [] },
    embeds: [{
      title: say(c, "poll", { d: dayOf(p, 0).toLocaleDateString(c.lang, { day: "numeric", month: "long" }) }), color: best.length ? COLOR.lime : COLOR.violet,
      description: [say(c, "pollHow", { h: stamp(dayOf(p, 0)) }), "", ...DAYS.map((_, i) => line(i)), ...(p.none.length ? [`${NONE} ${p.none.map(who).join(" ")}`] : [])].join("\n"),
      footer: { text: best.length ? say(c, "pollBest", { d: best.map(date).join(", ") }) : say(c, "pollNone", { n: c.set.avail.need }) },
    }],
  };
}
export function pollAnswer(p: Avail, user: string, emoji: string, on: boolean): boolean {
  const i = DAYS.findIndex((x) => same(x, emoji)), before = JSON.stringify([p.days, p.none]), put = (l: string[]) => (on ? [...l.filter((u) => u !== user), user] : l.filter((u) => u !== user));
  if (i >= 0) p.days[i] = p.days[i].includes(user) && on ? p.days[i] : put(p.days[i]);
  else if (emoji === NONE) p.none = put(p.none);
  return JSON.stringify([p.days, p.none]) !== before;
}
