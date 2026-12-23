// The voice (1.9.1): what the PC says between two matches, in the words of a teammate. Off until the player turns it on.
// This file only writes the sentences and picks the most useful ones; the launcher says them with the voices of Windows
// (launcher.c, sayEngineText), through a file in <data>/run.
import { join } from "node:path";
import type { MatchRow } from "../types.ts";
import type { Session } from "../analyze/sessions.ts";
import type { GoalProgress } from "../analyze/session_goal.ts";
import { setKind } from "../analyze/decisive.ts";
import { xSetList } from "../analyze/set_stakes.ts";
import { dict, fill } from "../i18n_server.ts";
import type { AppLang } from "../lang.ts";

export const TOPICS = ["result", "set", "play", "break", "goals", "forecast", "next", "end"] as const;
export type Topic = typeof TOPICS[number];
export type VoiceSettings = {
  on: boolean;
  /** One of the PC's voices; null: the first one of the app's language. */
  id: string | null;
  /** -5 (slow) to 5 (fast). */
  rate: number;
  /** 10 to 100. */
  volume: number;
  /** Sentences after a match, at most. */
  amount: 1 | 2 | 3;
  topics: Topic[];
  /** Silent from `from` to `to` (hours of the PC's clock). */
  quiet: boolean;
  from: number;
  to: number;
};
export const VOICE_DEFAULT: VoiceSettings = { on: false, id: null, rate: 0, volume: 80, amount: 1, topics: TOPICS.filter((t) => t !== "end"), quiet: false, from: 23, to: 8 };

const int = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : dflt);
export function cleanVoice(v: unknown, cur: VoiceSettings = VOICE_DEFAULT): VoiceSettings {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    on: typeof x.on === "boolean" ? x.on : cur.on,
    id: x.id === null ? null : typeof x.id === "string" && x.id.length <= 290 && !/["\r\n\t]/.test(x.id) ? x.id : cur.id,
    rate: int(x.rate, -5, 5, cur.rate), volume: int(x.volume, 10, 100, cur.volume), amount: int(x.amount, 1, 3, cur.amount) as 1 | 2 | 3,
    topics: Array.isArray(x.topics) ? TOPICS.filter((t) => (x.topics as unknown[]).includes(t)) : cur.topics,
    quiet: typeof x.quiet === "boolean" ? x.quiet : cur.quiet, from: int(x.from, 0, 23, cur.from), to: int(x.to, 0, 23, cur.to),
  };
}
export function quietNow(s: VoiceSettings, now: Date): boolean {
  const h = now.getHours();
  return s.quiet && s.from !== s.to && (s.from < s.to ? h >= s.from && h < s.to : h >= s.from || h < s.to);
}

/** Windows' language numbers, the closest first ("40C": French of France). */
export const VOICE_LANGS: Record<AppLang, string> = {
  "fr-FR": "40C;80C;C0C;100C", "fr-CA": "C0C;40C;80C;100C", "en-US": "409;809;C09;1009;4009", "en-GB": "809;409;C09;1009;4009", "es-ES": "C0A;40A;80A", "es-MX": "80A;C0A;40A;580A",
  "de-DE": "407;C07;807", "it-IT": "410", "nl-NL": "413;813", "ru-RU": "419", "ja-JP": "411", "ko-KR": "412", "zh-CN": "804", "zh-TW": "404;C04",
};

export type Line = { topic: Topic; /** The higher, the more it matters. */ rank: number; /** Its place when several are said. */ order: number; text: string };
export type MatchTalk = {
  /** Every match, oldest first; the last one has just ended. */
  rows: MatchRow[];
  session: Session;
  /** Defeats in a row that call for a break, and whether the ideal length has just been passed. */
  lossStreak: number;
  tooLong: boolean;
  /** Just done, in words. */
  done: { challenges: string[]; near: string[]; achievements: string[]; season: string[] };
  goals: GoalProgress[];
  /** The forecast of the session, at its first match; how it ended, at the tenth. */
  forecast: { call: number } | null;
  judged: { wins: number; call: number; n: number } | null;
  cue: string | null;
};
type Say = Record<string, string>;
const sayOf = (lang: AppLang) => {
  const d = dict(lang);
  return { d, w: (d as unknown as { say: Say }).say };
};
const real = (r: MatchRow) => r.durationSec >= 60 && r.kills != null && r.deaths != null && r.outcome !== "excluded";
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** Matches before this one that tell what is usual. */
const USUAL = 50, USUAL_MIN = 10;

/** Everything that could be said after a match. */
export function matchLines(t: MatchTalk, lang: AppLang): Line[] {
  const { d, w } = sayOf(lang), r = t.rows[t.rows.length - 1], out: Line[] = [], won = r.outcome === "win";
  const n0 = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 0 }), n1 = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 1 });
  const add = (topic: Topic, rank: number, order: number, text: string) => out.push({ topic, rank, order, text });
  const ended = !!r.set && (r.set.wins >= r.set.maxWins || r.set.losses >= r.set.maxLosses), first = t.session.keys.length === 1;

  if (r.outcome === "win" || r.outcome === "loss") {
    const head = won ? w.won : w.lost;
    if (r.set && !r.set.placement && ended) {
      const x = r.mode === "x" ? xSetList(t.rows.filter((y) => y.rule === r.rule).slice(-12)).pop() : null, xp = x?.xp == null ? 0 : Math.round(x.xp);
      const over = fill(r.set.wins >= r.set.maxWins ? w.setWon : w.setLost, { a: r.set.wins, b: r.set.losses });
      add("set", 90, 1, xp > 1 ? `${over} ${fill(w.xpUp, { n: xp })}` : xp < -1 ? `${over} ${fill(w.xpDown, { n: -xp })}` : over);
    } else if (r.set && !r.set.placement && r.set.wins === r.set.maxWins - 1 && r.set.losses === r.set.maxLosses - 1) {
      const last = t.rows.filter((y) => y.mode === r.mode && setKind(y) === "final"), wins = last.filter((y) => y.outcome === "win").length;
      add("set", 85, 1, `${fill(w.score, { a: r.set.wins, b: r.set.losses })} ${w.decisive}${last.length >= 5 ? ` ${fill(w.decisiveRate, { w: wins, n: last.length })}` : ""}`);
    } else if (r.set && !r.set.placement) add("result", 30, 1, `${head} ${fill(w.score, { a: r.set.wins, b: r.set.losses })}`);
    else add("result", 30, 1, first ? head : `${head} ${fill(w.session, { w: t.session.wins, l: t.session.losses })}`);
  }

  const before = t.rows.slice(0, -1).filter((y) => real(y) && y.mode !== "private").slice(-USUAL);
  if (real(r) && before.length >= USUAL_MIN) {
    const avg = (f: (y: MatchRow) => number) => mean(before.map(f)), deaths = avg((y) => y.deaths!), kills = avg((y) => y.kills!), sp = avg((y) => y.specials ?? 0), paint = avg((y) => y.paint);
    const more = Math.round(r.deaths! - deaths);
    if (more >= 3 && r.deaths! >= deaths * 1.4) add("play", 60, 2, fill(w.deathsHigh, { n: r.deaths!, d: more }));
    else if (!r.deaths && r.durationSec >= 120) add("play", 62, 2, w.noDeath);
    if ((r.specials ?? 0) >= sp + 1.5 && (r.specials ?? 0) >= 3) add("play", 56, 3, fill(w.specials, { n: r.specials! }));
    if (r.kills! >= kills * 1.6 && r.kills! >= kills + 4) add("play", 57, 3, fill(w.kills, { n: r.kills!, m: n1(kills) }));
    else if (r.deaths && r.deaths <= deaths * 0.5 && deaths >= 4 && r.durationSec >= 180) add("play", 54, 2, fill(w.deathsLow, { n: r.deaths }));
    if (r.paint >= paint * 1.4 && r.paint >= 900) add("play", 50, 4, fill(w.paint, { n: n0(r.paint) }));
  }

  const streak = t.session.streak;
  if (streak < 0 && -streak >= t.lossStreak) add("break", 100, 5, fill(w.streakLoss, { n: -streak }));
  else if (t.tooLong) add("break", 72, 5, w.ideal);
  if (streak >= 3) add("result", 45, 1, fill(w.streakWin, { n: streak }));

  for (const x of t.done.challenges) add("goals", 80, 6, fill(w.defi, { name: x }));
  for (const x of t.done.achievements.slice(0, 1)) add("goals", 76, 6, fill(w.ach, { name: x }));
  for (const x of t.done.season.slice(0, 1)) add("goals", 74, 6, fill(w.season, { name: x }));
  for (const x of t.done.near.slice(0, 1)) add("goals", 52, 6, fill(w.defiNear, { name: x }));
  // Every third match, so that it stays worth listening to.
  const g = t.session.keys.length % 3 === 0 ? t.goals.find((x) => x.value != null) : null;
  if (g) add("goals", 48, 6, fill(g.met ? w.goalMet : w.goal, { stat: d.goal.stat[g.stat], v: n1(g.value!), t: n1(g.target) }));

  if (t.forecast) add("forecast", 70, 7, fill(w.forecast, { n: t.forecast.call }));
  if (t.judged) add("forecast", 71, 7, fill(t.judged.wins > t.judged.call ? w.forecastWon : w.forecastEnd, { a: t.judged.wins, b: t.judged.call, n: t.judged.n }));
  if (t.cue && first) add("goals", 78, 8, fill(w.cue, { text: t.cue }));
  return out;
}

/** The sentences to say, the most useful ones, in the order they are said; "" when there is nothing. */
export function choose(lines: Line[], s: VoiceSettings): string {
  const best = lines.filter((l) => s.topics.includes(l.topic)).sort((a, b) => b.rank - a.rank).slice(0, s.amount);
  return best.sort((a, b) => a.order - b.order).map((l) => l.text).join(" ");
}

/** Ten minutes before the maps change. */
export const nextLine = (lang: AppLang, min: number, rule: string, maps: string[]) => fill(sayOf(lang).w.next, { n: min, rule, a: maps[0] ?? "", b: maps[1] ?? maps[0] ?? "" });
/** Once a session is over. */
export function endLine(lang: AppLang, s: Session): string {
  const { w } = sayOf(lang), xp = Math.round(Object.values(s.xp).reduce((a, v) => a + (v ?? 0), 0));
  return `${fill(w.end, { w: s.wins, l: s.losses })}${xp > 1 ? ` ${fill(w.xpUp, { n: xp })}` : xp < -1 ? ` ${fill(w.xpDown, { n: -xp })}` : ""}`;
}
export const sampleLine = (lang: AppLang) => sayOf(lang).w.sample;

// ---------------------------------------------------------------- with the launcher
export type PcVoice = { id: string; langs: string[]; name: string };
const write = async (run: string, payload: Record<string, string>) => {
  await Deno.mkdir(run, { recursive: true });
  await Deno.writeTextFile(join(run, "say.tmp"), JSON.stringify(payload));
  await Deno.rename(join(run, "say.tmp"), join(run, "say.json"));
};
/** Says a text on the PC, in place of what was being said. */
export const speak = (run: string, text: string, s: VoiceSettings, lang: AppLang) =>
  write(run, { text: text.slice(0, 1100), voice: s.id ?? "", langs: VOICE_LANGS[lang], rate: String(s.rate), volume: String(s.volume) });
/** Asks the launcher which voices the PC has. */
export const askVoices = (run: string) => write(run, { list: "1" });

const read = (run: string, name: string) => Deno.readTextFile(join(run, name)).catch(() => null);
export async function voiceState(run: string): Promise<{ voices: PcVoice[] | null; said: "ok" | "none" | "error" | null; code: string | null }> {
  const [list, said] = await Promise.all([read(run, "voices.txt"), read(run, "voice")]);
  const voices = list == null ? null : list.split("\n").map((l) => l.split("\t")).filter((x) => x.length === 3 && x[0])
    .map(([id, langs, name]) => ({ id, langs: langs.split(";").filter(Boolean), name: name.trim() }));
  // "error 8004503A": Windows' own number, shown to the player so that it can be told.
  const [s, code] = said?.trim().split(" ") ?? [];
  return { voices, said: s === "ok" || s === "none" || s === "error" ? s : null, code: /^[0-9A-F]{8}$/.test(code ?? "") ? code : null };
}
/** Whether a voice speaks this language, whatever the country. */
export function speaks(v: PcVoice, lang: AppLang): boolean {
  // The low ten bits say the language, the others the country.
  const base = (x: string) => Number.parseInt(x, 16) & 0x3ff, want = base(VOICE_LANGS[lang].split(";")[0]);
  return v.langs.some((l) => base(l) === want);
}
