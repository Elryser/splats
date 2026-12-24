// What SPLATS posts by itself (1.9.3): the session, followed live then summed up, the maps of the moment, the exploits, the
// week, a set of private battles. Each function only builds the message; when it leaves is decided in bot.ts.
import { buildSessions, type Session } from "../analyze/sessions.ts";
import { rotationAdvice } from "../analyze/rotation_advice.ts";
import { winRate } from "../analyze/stats.ts";
import { buildPeriod } from "../analyze/weekly.ts";
import type { RotationMode, RotationSlot } from "../schedules/schedules.ts";
import { setPayload } from "../team/team_api.ts";
import type { MatchRow, Rule } from "../types.ts";
import { fmtReplay, fmtTime } from "../ui/js/format.js";
import { replayStatus } from "../analyze/replay_status.ts";
import { fill } from "../i18n_server.ts";
import { type Card, colon, COLOR, type Ctx, type Field, type Message, modeOf, n1, pct, picture, plain, ruleOf, say, signed, stageOf, stamp, weaponOf } from "./message.ts";

/** Under this, a win % on a map says nothing. */
const ENOUGH = 8;
const STRIP = 24;

/** One square a match, in the colours chosen for a win and a loss. */
export function strip(c: Pick<Ctx, "app">, rows: MatchRow[]): string {
  const [win, loss] = c.app.settings().colors === "safe" ? ["🟦", "🟧"] : c.app.settings().colors === "mint" ? ["🟩", "🟪"] : ["🟩", "🟧"];
  const l = rows.slice(-STRIP).map((r) => (r.outcome === "win" ? win : r.outcome === "loss" ? loss : "⬛"));
  return `${rows.length > STRIP ? "… " : ""}${l.join("")}`;
}
const most = <T>(l: T[], key: (x: T) => string): { x: T; n: number } | null => {
  const m = new Map<string, { x: T; n: number }>();
  for (const x of l) m.set(key(x), { x, n: (m.get(key(x))?.n ?? 0) + 1 });
  return [...m.values()].sort((a, b) => b.n - a.n)[0] ?? null;
};
const hm = (c: Ctx, iso: string) => fmtTime(iso, c.lang);
const avg = (c: Ctx, rows: MatchRow[], f: (r: MatchRow) => number | null | undefined) => {
  const l = rows.map(f).filter((v): v is number => typeof v === "number");
  return l.length ? n1(c, l.reduce((a, b) => a + b, 0) / l.length) : null;
};

/** The sessions the recap is about: private battles have a message of their own. */
export function sessionsFor(c: Ctx): { sessions: Session[]; rows: MatchRow[] } {
  const rows = c.app.repo.allMatches({ accountId: c.acc }).filter((r) => c.set.recap.private || r.mode !== "private");
  return { rows, sessions: buildSessions(rows, c.app.settings().sessionGapMin, c.now) };
}

export function recap(c: Ctx, s: Session, all: MatchRow[], live: boolean): Message {
  const keys = new Set(s.keys), rows = all.filter((r) => keys.has(r.key)).sort((a, b) => a.playedAt.localeCompare(b.playedAt)), t = c.d.server.discord, n = s.wins + s.losses;
  const fields: Field[] = [], last = rows[rows.length - 1], gun = most(rows, (r) => r.weaponId), modes = [...new Set(rows.map((r) => r.mode))];
  for (const [rule, v] of Object.entries(s.xp) as [Rule, number][]) {
    const now = rows.findLast((r) => r.rule === rule && r.xpAfter != null)?.xpAfter;
    fields.push({ name: ruleOf(c, rule), value: `**${signed(c, v)} XP**${now != null ? `\n${n1(c, now)}` : ""}`, inline: true });
  }
  if (s.anarchyPoints) fields.push({ name: modeOf(c, "anarchy"), value: `**${signed(c, s.anarchyPoints.net, 0)} p**`, inline: true });
  const kills = avg(c, rows, (r) => r.kills), deaths = avg(c, rows, (r) => r.deaths), specials = avg(c, rows, (r) => r.specials);
  if (kills && deaths && rows.length > 1) fields.push({ name: say(c, "perMatch"), value: say(c, "kds", { k: kills, d: deaths, s: specials ?? "0" }), inline: true });
  if (gun) fields.push({ name: t.weapon, value: weaponOf(c, gun.x.weaponId, gun.x.weaponName), inline: true });
  if (c.set.recap.maps && !live) {
    const by = [...Map.groupBy(rows.filter((r) => r.outcome === "win" || r.outcome === "loss"), (r) => `${r.stageId}|${r.rule}`).values()].map((g) => ({ r: g[0], w: g.filter((x) => x.outcome === "win").length, n: g.length }));
    const best = by.filter((x) => x.n > 1 && x.w * 2 > x.n).sort((a, b) => b.w - (b.n - b.w) - (a.w - (a.n - a.w)))[0];
    if (best) fields.push({ name: say(c, "bestMap"), value: `${stageOf(c, best.r.stageId, best.r.stageName)}\n${ruleOf(c, best.r.rule)}, ${say(c, "wonOf", { a: best.w, b: best.n })}`, inline: true });
  }
  if (live && last) {
    fields.push({ name: say(c, "lastMatch"), value: `${say(c, last.outcome === "win" ? "won" : last.outcome === "loss" ? "lost" : "even")}, ${ruleOf(c, last.rule)}\n${stageOf(c, last.stageId, last.stageName)}`, inline: true });
  }
  if (Math.abs(s.streak) > 1) fields.push({ name: live ? say(c, "streak") : t.sessionEnd, value: fill(s.streak > 0 ? t.winsInRow : t.lossesInRow, { n: Math.abs(s.streak) }), inline: true });
  const day = new Date(s.start).toLocaleDateString(c.lang, { day: "numeric", month: "short" }), pic = gun ? picture(c, "weapon", gun.x.weaponId, "weapon") : { pics: [], url: undefined };
  const card: Card = {
    title: live ? say(c, "live", { mode: modes.length === 1 ? modeOf(c, modes[0]) : say(c, "session") }) : fill(t.sessionOf, { day, from: hm(c, s.start), to: hm(c, s.end) }),
    description: `${fill(t.summary, { n: s.keys.length, w: `**${s.wins}**`, l: `**${s.losses}**`, rate: n ? pct(c, s.wins / n) : "0 %" })}\n${strip(c, rows)}`,
    color: s.wins === s.losses ? COLOR.grey : s.wins > s.losses ? COLOR.lime : COLOR.loss,
    fields, thumbnail: pic.url, footer: { text: live ? say(c, "liveFoot") : "SPLATS" },
  };
  if (!c.set.recap.hideName && c.player) card.author = { name: c.player };
  return { embeds: [card], pics: pic.pics };
}

// ---------------------------------------------------------------- the maps of the moment

const MODE_COLOR: Record<string, number> = { x: COLOR.x, anarchy_series: COLOR.anarchy, anarchy_open: COLOR.anarchy, challenge: COLOR.violet, turf: COLOR.turf, fest: COLOR.violet };
export type Rates = Map<string, { w: number; l: number }>;
const ruleRate = (rates: Rates, rule: string) => [...rates].filter(([k]) => k.endsWith(`|${rule}`)).reduce((a, [, r]) => ({ w: a.w + r.w, l: a.l + r.l }), { w: 0, l: 0 });
const mapLine = (c: Ctx, s: RotationSlot, x: RotationSlot["stages"][number], rates: Rates | null) => {
  const r = rates?.get(`${x.id}|${s.rule}`), n = r ? r.w + r.l : 0, name = stageOf(c, x.id, x.name);
  return r && n >= ENOUGH ? `${name}, **${pct(c, r.w / n)}**` : name;
};
const slotWords = (c: Ctx, s: RotationSlot) => `${stamp(s.start)} ${ruleOf(c, s.rule)}${colon(c)}${s.stages.map((x) => stageOf(c, x.id, x.name)).join(", ")}`;

/** One card for each mode: what is on, your win % there, and what comes next. */
export function rotations(c: Ctx, slots: RotationSlot[], o: { modes: RotationMode[]; next: number; mine: boolean }): Message {
  const now = c.now.toISOString(), rates = o.mine ? c.app.repo.stageRuleRecords(c.acc) : null, embeds: Card[] = [];
  for (const mode of o.modes) {
    const mine = slots.filter((s) => s.mode === mode && s.end > now), on = mine.find((s) => s.start <= now), next = mine.filter((s) => s.start > now).slice(0, on ? o.next : Math.max(1, o.next));
    if (!on && !next.length) continue;
    const s = on ?? next[0], name = `${mode === "challenge" && s.event?.name ? plain(s.event.name) : modeOf(c, mode)} · ${ruleOf(c, s.rule)}`;
    const rr = rates ? ruleRate(rates, s.rule) : null, adv = rates && rr ? rotationAdvice(s.stages.map((x) => rates.get(`${x.id}|${s.rule}`) ?? { w: 0, l: 0 }), rr).verdict : null;
    embeds.push({
      title: name, color: MODE_COLOR[mode] ?? COLOR.lime,
      description: [
        on ? say(c, "rotUntil", { t: stamp(on.end), in: stamp(on.end, "R") }) : say(c, "rotFrom", { t: stamp(s.start), in: stamp(s.start, "R") }),
        ...s.stages.map((x) => mapLine(c, s, x, rates)), adv === "good" ? `_${say(c, "rotGood", { name: plain(c.player) })}_` : adv === "hard" ? `_${say(c, "rotHard", { name: plain(c.player) })}_` : "",
      ].filter(Boolean).join("\n"),
      fields: (on ? next : next.slice(1)).length ? [{ name: say(c, "rotNext"), value: (on ? next : next.slice(1)).map((x) => slotWords(c, x)).join("\n") }] : undefined,
      thumbnail: s.stages[0]?.img && /^https:/.test(s.stages[0].img) ? { url: s.stages[0].img } : undefined,
    });
  }
  if (rates && embeds.some((e) => /\*\*/.test(e.description ?? ""))) embeds[embeds.length - 1].footer = { text: say(c, "rotMine", { name: c.player }) };
  return { embeds };
}

/** Ten minutes before a rotation somebody waits for. */
export function rotationCall(c: Ctx, s: RotationSlot): Message {
  const to = c.set.rotations.role;
  return { content: `${to ? `<@&${to}> ` : ""}**${ruleOf(c, s.rule)}**, ${modeOf(c, s.mode)}, ${stamp(s.start, "R")}${colon(c)}${s.stages.map((x) => stageOf(c, x.id, x.name)).join(", ")}`, ping: { roles: to ? [to] : [] } };
}

// ---------------------------------------------------------------- the exploits

export type Feats = { records: { what: string; value: string; old: string }[]; done: { name: string; desc: string; tier: string }[]; badges: string[]; /** Wins in a row, and how many there were before these matches. */ streak: number; from: number };
export const noFeats = (): Feats => ({ records: [], done: [], badges: [], streak: 0, from: 0 });
const MARK: Record<string, string> = { d: "💎", o: "🥇", a: "🥈", b: "🥉" };
/** Everything one match brought, in one message. */
export function feats(c: Ctx, f: Feats): Message | null {
  const lines = [
    ...f.records.map((r) => `📈 **${plain(r.what)}**${colon(c)}${r.value} (${say(c, "before", { n: r.old })})`),
    ...(f.streak ? [`🔥 **${fill(c.d.server.discord.winsInRow, { n: f.streak })}**`] : []),
    ...f.done.map((a) => `${MARK[a.tier] ?? "🏅"} **${plain(a.name)}**${colon(c)}${plain(a.desc)}`),
    ...f.badges.map((b) => `🎖️ ${say(c, "badge", { b: `**${plain(b)}**` })}`),
  ];
  if (!lines.length) return null;
  const name = c.player || "SPLATS";
  return { embeds: [{ title: lines.length === 1 ? say(c, "featOne", { name: plain(name) }) : say(c, "featMany", { name: plain(name), n: lines.length }), description: lines.slice(0, 15).join("\n"), color: COLOR.gold }] };
}

// ---------------------------------------------------------------- the week

/** `back`: how many weeks before the one of `due`. */
export function week(c: Ctx, due: Date, back = (due.getDay() + 6) % 7 < 3 ? 1 : 0): Message | null {
  const rows = c.app.repo.allMatches({ accountId: c.acc }), w = buildPeriod(rows, c.app.settings().sessionGapMin, due, "week", back, new Map());
  if (w.wr.n < 3) return null;
  const map = (m: typeof w.maps.best[number]) => `${stageOf(c, m.stageId, m.stageName)}, ${ruleOf(c, m.rule)} : **${pct(c, m.wr.rate ?? 0)}** (${m.wr.n})`, gun = w.weapons[0], pic = gun ? picture(c, "weapon", gun.weaponId, "weapon") : { pics: [], url: undefined };
  const h = Math.floor(w.minutes / 60), before = w.prev.wr.n >= ENOUGH && w.prev.wr.rate != null && w.wr.rate != null ? Math.round((w.wr.rate - w.prev.wr.rate) * 100) : null;
  const fields: Field[] = w.xp.map((x) => ({ name: ruleOf(c, x.rule), value: `**${signed(c, x.delta)} XP**\n${n1(c, x.now)}`, inline: true }));
  if (w.maps.best.length) fields.push({ name: say(c, "bestMaps"), value: w.maps.best.map(map).join("\n") });
  if (w.maps.worst.length) fields.push({ name: say(c, "worstMaps"), value: w.maps.worst.map(map).join("\n") });
  if (w.weapons.length) fields.push({ name: say(c, "weapons"), value: w.weapons.slice(0, 3).map((x) => `${weaponOf(c, x.weaponId, x.weaponName)} (${x.n})`).join(", ") });
  return {
    embeds: [{
      author: c.player ? { name: c.player } : undefined, title: c.d.sunday.title, color: COLOR.violet, thumbnail: pic.url, fields,
      description: [
        fill(c.d.server.discord.summary, { n: w.wr.n, w: `**${w.wr.wins}**`, l: `**${w.wr.losses}**`, rate: pct(c, w.wr.rate ?? 0) }), before ? say(c, before > 0 ? "weekUp" : "weekDown", { n: Math.abs(before) }) : "",
        say(c, "weekTime", { h, n: w.sessions, d: w.days }),
      ].filter(Boolean).join("\n"),
    }], pics: pic.pics,
  };
}

// ---------------------------------------------------------------- a set of private battles

export type SetData = NonNullable<ReturnType<typeof setPayload>>;
export const setTitle = (c: Ctx, s: Pick<SetData, "wins" | "losses">, name: string | null) => {
  const k = s.wins > s.losses ? "setWon" : s.wins < s.losses ? "setLost" : "setEven", v = { a: Math.max(s.wins, s.losses), b: Math.min(s.wins, s.losses) };
  return name ? say(c, k, { ...v, team: plain(name) }) : say(c, `${k}Bare` as "setWonBare", v);
};
/** Its maps, one a line, the colour of the result first. */
export function setMaps(c: Ctx, s: SetData): string {
  const [win, loss] = strip(c, [{ outcome: "win" }, { outcome: "loss" }] as MatchRow[]).match(/\p{Extended_Pictographic}/gu) ?? ["🟩", "🟧"];
  return s.matches.map((m, i) => `${m.outcome === "win" ? win : m.outcome === "loss" ? loss : "⬛"} ${i + 1}. ${ruleOf(c, m.rule)}, ${stageOf(c, m.stageId, m.stageName)}`).join("\n");
}
/** A match's replay code while it still works. */
export function codeOf(c: Ctx, m: { playedAt: string; replayCode: string | null; replayAt?: string | null }): { code: string; until: string } | null {
  const code = fmtReplay(m.replayCode), r = code ? replayStatus({ playedAt: m.playedAt, replayAt: m.replayAt ?? null }, c.app.settings().patches, c.now) : null;
  return code && r?.state === "ok" ? { code, until: r.until } : null;
}
/** The codes of a set, each with the number of its map, and until when; none: no field. */
export function codesField(c: Ctx, s: Pick<SetData, "matches">): Field[] {
  const l = s.matches.flatMap((m, i) => {
    const x = codeOf(c, m);
    return x ? [{ ...x, n: i + 1 }] : [];
  });
  return l.length ? [{ name: say(c, "codes"), value: `${l.map((x) => `${x.n}. \`${x.code}\``).join("\n")}\n${say(c, "codesUntil", { d: stamp(l.map((x) => x.until).sort()[0], "D") })}` }] : [];
}
/** The last private set, for the command: its maps and its codes. */
export function lastCodes(c: Ctx, s: SetData, name: string | null): Message {
  const codes = codesField(c, s);
  return { embeds: [{ title: setTitle(c, s, name), color: s.wins > s.losses ? COLOR.lime : s.wins < s.losses ? COLOR.loss : COLOR.grey, description: codes.length ? setMaps(c, s) : `${setMaps(c, s)}\n\n${say(c, "noCodes")}`, fields: codes }] };
}
/** `roster`: whose it is, when the server has several. */
export function setResult(c: Ctx, s: SetData, name: string | null, roster = ""): Message {
  const fields: Field[] = [];
  if (c.set.results.comps) {
    for (const team of ["mine", "theirs"] as const) {
      const l = s.players.filter((p) => p.team === team && p.matches * 2 >= s.matches.length).slice(0, 5);
      if (!l.length) continue;
      const guns = (p: typeof l[number]) => p.weapons.slice(0, 2).map((w) => plain(w.weaponName)).join(" / ");
      fields.push({
        name: team === "mine" ? say(c, "ourTeam") : name ? plain(name) : say(c, "theirTeam"), inline: true,
        value: l.map((p) => (team === "mine" || c.set.results.names ? `**${plain(p.name)}** ${guns(p)}\n${p.kills}/${p.deaths}/${p.specials}` : guns(p))).join("\n"),
      });
    }
  }
  if (c.set.results.codes) fields.push(...codesField(c, s));
  return {
    embeds: [{
      author: roster ? { name: roster } : undefined, title: setTitle(c, s, name), color: s.wins > s.losses ? COLOR.lime : s.wins < s.losses ? COLOR.loss : COLOR.grey, fields,
      description: setMaps(c, s),
      footer: c.set.results.comps ? { text: say(c, "kdsFoot") } : undefined,
    }],
  };
}

/** What a rate is worth, in words for a command: "62 % sur 45 matchs". */
export const rated = (c: Ctx, rows: MatchRow[]) => {
  const w = winRate(rows);
  return w.rate == null ? null : say(c, "rateOf", { p: `**${pct(c, w.rate)}**`, n: w.n });
};
