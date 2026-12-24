// What can be said to SPLATS and what it answers, in each language of the app.
import fr from "./lang/fr.json" with { type: "json" };
import en from "./lang/en.json" with { type: "json" };
import es from "./lang/es.json" with { type: "json" };
import de from "./lang/de.json" with { type: "json" };
import it from "./lang/it.json" with { type: "json" };
import nl from "./lang/nl.json" with { type: "json" };
import ru from "./lang/ru.json" with { type: "json" };
import ja from "./lang/ja.json" with { type: "json" };
import ko from "./lang/ko.json" with { type: "json" };
import zhCN from "./lang/zh-CN.json" with { type: "json" };
import zhTW from "./lang/zh-TW.json" with { type: "json" };
import english from "./lang/english.json" with { type: "json" };
import { dict, fill } from "splats/i18n_server.ts";
import { type AppLang, type UiLang, uiLang } from "splats/lang.ts";
import { list, type Named, type Speech, spoken, ways } from "./understand.ts";

export const SPEECH = { fr, en, es, de, it, nl, ru, ja, ko, "zh-CN": zhCN, "zh-TW": zhTW } as unknown as Record<UiLang, Speech>;
/** The pages by what the app writes on them: each one can be asked for by its own title, in every language. */
const TITLES: Record<string, string> = {
  home: "nav.home", rotations: "nav.rotations", sessions: "nav.sessions", "sessions#fatigue": "sessions.fatigue", xp: "nav.xp", "xp|mx.tabTop500": "mx.tabTop500", "xp|mx.tabMeta": "mx.tabMeta", "xp|mx.tabRanking": "mx.tabRanking", maps: "nav.maps",
  analysis: "nav.analysis", "analysis/retenir": "analysis.tabRetenir", "analysis/perf": "analysis.tabPerf", "analysis/matchups": "analysis.tabMatchups", "analysis/builds": "analysis.tabBuilds", "analysis/review": "analysis.tabReview",
  team: "nav.team", "team|team.tabRoster": "team.tabRoster", "team|team.tabComps": "team.tabComps", "team|team.tabOpponents": "team.tabOpponents", prep: "prep.title", history: "nav.history", profile: "profile.title", achievements: "ach.title",
  "achievements/season": "hub.season", "achievements/mastery": "hub.mastery", "achievements/badges": "hub.badges", "achievements/all": "hub.all", "achievements/records": "records.title", "week/day-0": "week.titleDay", "week/week-0": "week.title", "week/month-0": "week.titleMonth", "week/season-0": "week.titleSeason",
  series: "modes.anarchy_series", discord: "discord.title", settings: "settings.title", "settings/voice": "voice.title", "settings/share": "sets.share", "settings/phone": "sets.phone", "settings/backup": "sets.backup", "settings/rotations": "settings.rotationAlerts", "settings/updates": "sets.updates", "settings/patches": "settings.patches", studio: "studio.title",
};
/** So for what is turned on and off, and the backgrounds. */
const SWITCHES: Record<string, string> = { focus: "settings.focus", notify: "settings.notify", lossSound: "settings.lossSound", unlockSound: "settings.unlockSound", weekNotice: "settings.weekNotice", eventThemes: "settings.events", autostart: "settings.autostart", bestMapAlerts: "settings.bestMapAlerts", presence: "dstatus.title", voice: "voice.title", coach: "micro.coach", "stop.lossStreakOn": "settings.lossStreak", "stop.idealOn": "settings.ideal", "stop.formOn": "settings.formStreak" };
const RULES = Object.fromEntries(["zones", "tower", "rainmaker", "clams"].map((x) => [x, `rulesShort.${x}`])), RULES_WHOLE = Object.fromEntries(Object.keys(RULES).map((x) => [x, `rules.${x}`])), MODES = Object.fromEntries(["x", "anarchy_series", "anarchy_open", "turf", "private", "fest", "challenge"].map((x) => [x, `modes.${x}`]));
const THEMES = Object.fromEntries(["black", "purple", "oled", "night", "abyss", "wine"].map((x) => [x, `settings.theme_${x}`]));
const LANGS: AppLang[] = ["fr-FR", "en-US", "de-DE", "es-ES", "it-IT", "nl-NL", "ja-JP", "ko-KR", "ru-RU", "zh-CN"];

/** What only some languages need, the grammar of a kind of weapon ("with a roller"): never taken from the English. */
const OWN = /\.(class|with)$/;

const whole = new Map<UiLang, Speech>();
/** One language's file, with the names the app itself gives to its pages and settings; a sentence it lacks is said in English. */
export function speechOf(lang: AppLang): Speech {
  const id = uiLang(lang), l = SPEECH[id], d = dict(lang) as unknown as Record<string, unknown>, known = whole.get(id);
  if (known) return known;
  const title = (key: string) => {
    const v = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], d);
    return typeof v === "string" ? v : "";
  };
  // "Maps & modes" can be asked for as "maps" too; the file's own ways come first.
  const named = (own: Record<string, string> | undefined, keys: Record<string, string>) => Object.fromEntries([...new Set([...Object.keys(own ?? {}), ...Object.keys(keys)])].map((k) => {
    const t = title(keys[k] ?? ""), ways = [own?.[k], spoken(t), /[&·]/.test(t) ? spoken(t.split(/[&·]/)[0]) : ""].filter(Boolean);
    return [k, [...new Set(ways)].join(" / ")];
  }).filter(([, v]) => v));
  const names = new Intl.DisplayNames(lang, { type: "language" });
  const full: Speech = {
    ...l, say: { ...Object.fromEntries(Object.entries(SPEECH.en.say).filter(([k]) => !OWN.test(k))), ...l.say }, rules: named(named(l.rules as Record<string, string>, RULES), RULES_WHOLE), modes: named(l.modes, MODES), pages: named(l.pages, TITLES), settings: named(l.settings, SWITCHES), themes: named(l.themes, THEMES),
    langs: l.langs ?? Object.fromEntries(LANGS.map((x) => [x, spoken(names.of(x.slice(0, 2)) ?? "")])),
  };
  whole.set(id, full);
  return full;
}

/** An answer with its figures. "{n} {n#match|matches}": one, or several; Russian has three forms (one, a few, many). */
export function tell(lang: AppLang, text: string, vars: Record<string, unknown> = {}): string {
  const rule = new Intl.PluralRules(lang);
  const one = text.replace(/\{(\w+)#([^}]*)\}/g, (_, k: string, forms: string) => {
    const f = forms.split("|"), x = rule.select(Number(vars[k]));
    // In Russian a figure with decimals goes with the second form ("6,2 сплэта"): the only one that is "other".
    return x === "one" ? f[0] : f.length > 2 && (x === "few" || x === "other") ? f[1] : f[f.length - 1];
  });
  const said = fill(lang === "ko-KR" ? particles(one, vars) : one, vars as Record<string, string>);
  return lang.startsWith("fr") ? said.replace(ELIDED, "$1'") : said;
}
/** "Méfie-toi de Encreur" is "d'Encreur": the names come as they are. */
const ELIDED = /\b([Dd]|[Qq]u)e (?=[aeiouâàéèêëîïôûœæ])/giu;

/** Korean: the small word after a name follows its last sound ("타워는", but "에어리어랑 판은"). */
const PAIRS = [["이었어요", "였어요"], ["이에요", "예요"], ["이네요", "네요"], ["이라", "라"], ["이고", "고"], ["으로", "로"], ["은", "는"], ["이", "가"], ["을", "를"], ["과", "와"]];
function particles(text: string, vars: Record<string, unknown>): string {
  return text.replace(new RegExp(`\\{(\\w+)\\}([”"』」)]?)(${PAIRS.flat().join("|")})(?![\\uac00-\\ud7a3])`, "g"), (all, k: string, quote: string, p: string) => {
    if (vars[k] == null) return all;
    const [closed, open] = PAIRS.find((x) => x.includes(p))!, end = lastSound(String(vars[k]));
    return `{${k}}${quote}${end === "none" || (closed === "으로" && end === "l") ? open : closed}`;
  });
}
/** Whether a name ends with a consonant, as it is read: "타워" no, "판" yes, "45" (오) no, "56" (육) yes. */
function lastSound(s: string): "none" | "l" | "other" {
  const c = s.replace(/[^\p{L}\p{N}]+$/u, "").at(-1) ?? "", at = c.charCodeAt(0) - 0xac00;
  if (at >= 0 && at < 11172) return at % 28 === 0 ? "none" : at % 28 === 8 ? "l" : "other";
  if (/\d/.test(c)) return "178".includes(c) ? "l" : "036".includes(c) ? "other" : "none";
  return /[lr]/i.test(c) ? "l" : /[mn]/i.test(c) ? "other" : "none";
}

/** The number of a map or a weapon in the game: the first kit of a weapon ends in 0. A very high one when it has none. */
export const numberOf = (id: string): number => {
  try {
    return Number(/^(?:Weapon|VsStage)-(\d+)$/.exec(atob(id))?.[1] ?? 1e9);
  } catch {
    return 1e9;
  }
};
/** A figure as it is said in this language, where it is one that is said to SPLATS; nothing for the zero of "2.0". */
export function figureOf(l: Speech, figure: string): string {
  const n = String(Number(figure));
  if (n === "0") return "";
  return l.figures?.[n] ?? (l.numbers[n] ? list(l.numbers[n])[0] : l.big?.[n]) ?? n;
}
/**
 * The English names, which players write in every language (".52 Gal", "Tower Control", "roller"), each with the name to read
 * in its place, longest first. Pure.
 */
/** A map or a weapon as the game names it in English. */
export const englishName = (kind: "stage" | "weapon", id: string): string => (english as Record<string, Record<string, string>>)[kind]?.[numberOf(id)] ?? "";
export function fromEnglish(lang: AppLang, l: Speech, maps: Named[], weapons: Named[]): [way: string, own: string][] {
  const out = new Map<string, string>(), names = english as { weapon: Record<string, string>; stage: Record<string, string>; nick: Record<string, string> }, seen = new Set<number>();
  const said = (s: string) => s.toLowerCase().normalize("NFC").replace(/\d+/g, (n) => ` ${figureOf(l, n)} `).replace(/[^\p{L}\p{M}\p{N}' ー-]+/gu, " ").replace(/ '|' /g, " ").replace(/\s+/g, " ").trim(), put = (way: string, own?: string) => {
    if (own && said(way) && !out.has(said(way))) out.set(said(way), said(own));
  };
  for (const m of maps) put(names.stage[numberOf(m.id)] ?? "", m.name);
  for (const w of weapons) put(names.weapon[numberOf(w.id)] ?? "", w.name);
  // "The Splattershot", "a .52": the first of its kits, the one the player has most.
  for (const w of weapons) {
    const kit = Math.floor(numberOf(w.id) / 10) * 10, name = names.weapon[kit];
    if (!name || seen.has(kit)) continue;
    seen.add(kit);
    for (const x of [name, .../^\.\d+/.exec(name) ?? [], ...list(names.nick[name] ?? "")]) put(x, w.name);
  }
  const short = dict(lang).rulesShort as Record<string, string>;
  for (const [r, s] of Object.entries(SPEECH.en.rules)) for (const x of list(s!)) put(x, short[r]);
  for (const [c, s] of Object.entries(SPEECH.en.classes ?? {})) for (const x of list(s).flatMap(ways)) put(x, ways(list(l.classes?.[c] ?? "")[0] ?? "")[0]);
  return [...out].filter(([way, own]) => way !== own).sort((a, b) => b[0].length - a[0].length);
}
