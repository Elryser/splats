// The voice (1.9.1): what the PC says between two matches, like a friend sitting next to the player. Off until turned on.
// This file only writes the sentences and picks the most useful ones; the launcher says them with the voices of Windows
// (launcher.c, sayEngineText), through a file in <data>/run, or an open window with a natural one (voice_live.ts).
// Each thing has several ways of being said (say.* in the dictionaries, separated by " // "), and a mood for its tone.
import { join } from "node:path";
import type { MatchRow } from "../types.ts";
import type { Session } from "../analyze/sessions.ts";
import type { GoalProgress } from "../analyze/session_goal.ts";
import { setKind } from "../analyze/decisive.ts";
import { xSetList } from "../analyze/set_stakes.ts";
import { CLOSE_GAP } from "../analyze/loss_profile.ts";
import { dict, fill } from "../i18n_server.ts";
import type { AppLang } from "../lang.ts";

export const TOPICS = ["result", "set", "play", "break", "goals", "forecast", "next", "end"] as const;
export type Topic = typeof TOPICS[number];
export type VoiceSettings = {
  on: boolean;
  /** One of the PC's voices, or "web:" and the name of a natural one; null: the first one of the app's language. */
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

/** The tone: cheerful, gentle, or neither. */
export type Mood = "up" | "soft" | "even";
export type Part = { text: string; mood: Mood };
export type Line = Part & { topic: Topic; /** The higher, the more it matters. */ rank: number; /** Its place when several are said. */ order: number };
/** Which way of saying it, out of n. */
export type Pick = (key: string, n: number) => number;
const FIRST: Pick = () => 0;
/** Any way of saying it, but never the same one twice running. */
export function varied(random = Math.random): Pick {
  const said = new Map<string, number>();
  return (key, n) => {
    const before = said.get(key), i = n < 2 ? 0 : before == null ? Math.floor(random() * n) : (before + 1 + Math.floor(random() * (n - 1))) % n;
    said.set(key, i);
    return i;
  };
}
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
type Say = Record<string, string> & { stat: Record<string, string> };
export const WAYS = " // ";
/** Says one thing in the app's language. */
function teller(lang: AppLang, pick: Pick) {
  const w = (dict(lang) as unknown as { say: Say }).say;
  const say = (key: string, vars: Record<string, unknown> = {}) => {
    const ways = w[key].split(WAYS), s = fill(ways[Math.min(ways.length - 1, pick(key, ways.length))], vars as Record<string, string>);
    return s.charAt(0).toLocaleUpperCase(lang) + s.slice(1);
  };
  return { w, say };
}
const real = (r: MatchRow) => r.durationSec >= 60 && r.kills != null && r.deaths != null && r.outcome !== "excluded";
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** Ranked scores are out of 100, Turf War's are shares of the map. */
const close = (r: MatchRow) => !r.knockout && r.myScore != null && r.theirScore != null && Math.abs(r.myScore - r.theirScore) <= (r.rule === "turf" || r.rule === "tricolor" ? 2 : CLOSE_GAP / 2);
/** Matches before this one that tell what is usual. */
const USUAL = 50, USUAL_MIN = 10;

/** Everything that could be said after a match. */
export function matchLines(t: MatchTalk, lang: AppLang, pick: Pick = FIRST): Line[] {
  const { w, say } = teller(lang, pick), r = t.rows[t.rows.length - 1], out: Line[] = [], won = r.outcome === "win";
  const n0 = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 0 }), n1 = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 1 });
  const add = (topic: Topic, rank: number, order: number, mood: Mood, text: string) => out.push({ topic, rank, order, mood, text });
  const first = t.session.keys.length === 1, streak = t.session.streak;

  if (won || r.outcome === "loss") {
    // How the session was going just before: a win after two defeats is worth another word than a win.
    const keys = new Set(t.session.keys), before = t.rows.slice(0, -1).filter((y) => keys.has(y.key) && y.mode !== "private" && (y.outcome === "win" || y.outcome === "loss")).reverse();
    const end = before.findIndex((y) => y.outcome === r.outcome), was = end < 0 ? before.length : end;
    const head = first ? (won ? "helloWon" : "helloLost") : won ? (r.knockout === "win" ? "koWon" : was >= 2 ? "back" : close(r) ? "closeWon" : "won") : was >= 3 ? "ended" : close(r) ? "closeLost" : "lost";
    const hello = say(head, { n: was }), mood: Mood = won ? "up" : "soft", a = r.set?.wins ?? 0, b = r.set?.losses ?? 0;
    if (r.set && !r.set.placement && (a >= r.set.maxWins || b >= r.set.maxLosses)) {
      const x = r.mode === "x" ? xSetList(t.rows.filter((y) => y.rule === r.rule).slice(-12)).pop() : null, xp = x?.xp == null ? 0 : Math.round(x.xp), mine = a >= r.set.maxWins;
      const over = say(mine ? (b ? "setWon" : "setSweep") : "setLost", { a, b });
      add("set", 90, 1, mine ? "up" : "soft", xp > 1 ? `${over} ${say("xpUp", { n: xp })}` : xp < -1 ? `${over} ${say("xpDown", { n: -xp })}` : over);
    } else if (r.set && !r.set.placement) {
      const goal = a === r.set.maxWins - 1, edge = b === r.set.maxLosses - 1;
      if (goal && edge) {
        const last = t.rows.filter((y) => y.mode === r.mode && setKind(y) === "final"), wins = last.filter((y) => y.outcome === "win").length;
        add("set", 85, 1, "even", `${say(a === b ? "decisive" : "decisiveAt", { a, b })}${last.length >= 5 ? ` ${say("decisiveRate", { w: wins, n: last.length })}` : ""}`);
      } else if (goal || edge) add("set", 65, 1, goal ? "up" : "even", say(goal ? "point" : "edge", { a, b }));
      else add("result", 30, 1, mood, `${hello} ${say(a > b ? "up" : a < b ? "down" : "even", { a, b })}`);
    } else {
      // The count of the session now and then: nobody says it after each match.
      const n = t.session.wins + t.session.losses;
      add("result", 30, 1, mood, n >= 4 && n % 4 === 0 && (head === "won" || head === "lost") ? `${hello} ${say("session", { w: t.session.wins, n })}` : hello);
    }
  }

  const before = t.rows.slice(0, -1).filter((y) => real(y) && y.mode !== "private").slice(-USUAL);
  if (real(r) && before.length >= USUAL_MIN) {
    const avg = (f: (y: MatchRow) => number) => mean(before.map(f)), deaths = avg((y) => y.deaths!), kills = avg((y) => y.kills!), sp = avg((y) => y.specials ?? 0), paint = avg((y) => y.paint);
    const more = Math.round(r.deaths! - deaths), glad: Mood = won ? "up" : "even";
    if (more >= 3 && r.deaths! >= deaths * 1.4) add("play", 60, 2, "soft", say("deathsHigh", { n: r.deaths!, d: more }));
    else if (!r.deaths && r.durationSec >= 120) add("play", 62, 2, "up", say("noDeath"));
    if ((r.specials ?? 0) >= sp + 1.5 && (r.specials ?? 0) >= 3) add("play", 56, 3, glad, say("specials", { n: r.specials! }));
    if (!won && r.outcome === "loss" && r.kills! >= kills * 1.3 && r.kills! >= kills + 3) add("play", 58, 3, "even", say("killsLost", { n: r.kills! }));
    else if (r.kills! >= kills * 1.6 && r.kills! >= kills + 4) add("play", 57, 3, glad, say("kills", { n: r.kills!, m: n1(kills) }));
    else if (r.deaths && r.deaths <= deaths * 0.5 && deaths >= 4 && r.durationSec >= 180) add("play", 54, 2, glad, say("deathsLow"));
    if (r.paint >= paint * 1.4 && r.paint >= 900) add("play", 50, 4, glad, say("paint", { n: n0(r.paint) }));
  }

  if (streak < 0 && -streak >= t.lossStreak) add("break", 100, 5, "soft", say("streakLoss", { n: -streak }));
  else if (t.tooLong) add("break", 72, 5, "even", say("ideal"));
  if (streak >= 3) add("result", 45, 1, "up", say("streakWin", { n: streak }));

  for (const x of t.done.challenges) add("goals", 80, 6, "up", say("defi", { name: x }));
  for (const x of t.done.achievements.slice(0, 1)) add("goals", 76, 6, "up", say("ach", { name: x }));
  for (const x of t.done.season.slice(0, 1)) add("goals", 74, 6, "up", say("season", { name: x }));
  for (const x of t.done.near.slice(0, 1)) add("goals", 52, 6, "up", say("defiNear", { name: x }));
  // Every third match, so that it stays worth listening to.
  const g = t.session.keys.length % 3 === 0 ? t.goals.find((x) => x.value != null) : null;
  if (g) add("goals", 48, 6, g.met ? "up" : "even", say(g.met ? "goalMet" : "goal", { stat: w.stat[g.stat], v: n1(g.value!), t: n1(g.target) }));

  if (t.forecast) add("forecast", 70, 7, "even", say("forecast", { n: t.forecast.call }));
  if (t.judged) {
    const { wins: a, call: b, n } = t.judged;
    add("forecast", 71, 7, a > b ? "up" : "even", say(a > b ? "forecastWon" : a === b ? "forecastEven" : "forecastLost", { a, b, n }));
  }
  if (t.cue && first) add("goals", 78, 8, "even", say("cue", { text: t.cue }));
  return out;
}

/** What to say, the most useful first, in the order it is said; empty when there is nothing. */
export function choose(lines: Line[], s: VoiceSettings): Part[] {
  const best = lines.filter((l) => s.topics.includes(l.topic)).sort((a, b) => b.rank - a.rank);
  // The result is said once: "3 in a row!" already tells that the match was won.
  const kept = best.filter((l, i) => l.order !== 1 || best.findIndex((x) => x.order === 1) === i).slice(0, s.amount);
  return kept.sort((a, b) => a.order - b.order).map(({ text, mood }) => ({ text, mood }));
}
export const inWords = (parts: Part[]) => parts.map((p) => p.text).join(" ");

/** Ten minutes before the maps change. */
export const nextLine = (lang: AppLang, min: number, rule: string, maps: string[], pick: Pick = FIRST): Part[] => [{ text: teller(lang, pick).say("next", { n: min, rule, a: maps[0] ?? "", b: maps[1] ?? maps[0] ?? "" }), mood: "even" }];
/** Once a session is over. */
export function endLine(lang: AppLang, s: Session, pick: Pick = FIRST): Part[] {
  const { say } = teller(lang, pick), xp = Math.round(Object.values(s.xp).reduce((a, v) => a + (v ?? 0), 0)), n = s.wins + s.losses, share = n ? s.wins / n : 0.5;
  const key = share >= 0.55 ? "endGood" : share <= 0.45 ? "endBad" : "endEven", mood: Mood = key === "endGood" ? "up" : key === "endBad" ? "soft" : "even";
  return [...(xp > 1 ? [{ text: say("xpUp", { n: xp }), mood: "up" as Mood }] : xp < -1 ? [{ text: say("xpDown", { n: -xp }), mood: "soft" as Mood }] : []), { text: say(key, { w: s.wins, n }), mood }];
}
/** For the "Listen" button: each time another one (the third is about a defeat, in every language). */
export function sampleLine(lang: AppLang, pick: Pick = FIRST): Part[] {
  let i = 0;
  const text = teller(lang, (k, n) => (i = pick(k, n))).say("sample");
  return [{ text, mood: i === 2 ? "soft" : "up" }];
}

// ---------------------------------------------------------------- with the launcher
export type PcVoice = { id: string; langs: string[]; name: string };
/** One after the other: "stop" and the answer that follows it go through the same file. */
let before: Promise<void> = Promise.resolve();
const write = (run: string, payload: Record<string, string>): Promise<void> => {
  const mine = before.then(async () => {
    await Deno.mkdir(run, { recursive: true });
    await Deno.writeTextFile(join(run, "say.tmp"), JSON.stringify(payload));
    await Deno.rename(join(run, "say.tmp"), join(run, "say.json"));
  });
  before = mine.catch(() => {});
  return mine;
};
/** The tone for the voices of Windows: a little higher and quicker, or lower and slower; a breath between two things. */
const TONE: Record<Mood, [pitch: number, rate: number]> = { up: [3, 1], soft: [-2, -1], even: [0, 0] };
// deno-lint-ignore no-control-regex
const plain = (s: string) => s.replace(/[\u0000-\u001f\ufffe\uffff]+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function toned(parts: Part[]): string {
  let out = "";
  for (const { text, mood } of parts) {
    const [pitch, rate] = TONE[mood], one = `<pitch middle='${pitch}'><rate speed='${rate}'>${plain(text.slice(0, 400))}</rate></pitch>`;
    if (out.length + one.length > 1100) break; // the launcher reads 1,200 characters
    out += (out ? "<silence msec='250'/>" : "") + one;
  }
  return out;
}
export const WEB = "web:";
/** Says something on the PC, in place of what was being said. */
export const speak = (run: string, parts: Part[], s: VoiceSettings, lang: AppLang) =>
  write(run, { text: toned(parts), xml: "1", voice: s.id?.startsWith(WEB) ? "" : s.id ?? "", langs: VOICE_LANGS[lang], rate: String(s.rate), volume: String(s.volume) });
/** Cuts it short. */
export const hush = (run: string) => write(run, { hush: "1" });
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
