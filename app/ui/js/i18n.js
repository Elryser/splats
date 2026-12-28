// Interface texts. The language is a game locale ("fr-FR", "ja-JP"…); locales of one language share a dictionary.
let dict = {};
let lang = "fr-FR";

export const LOCALES = [
  ["fr-FR", "Français (France)"], ["fr-CA", "Français (Canada)"], ["en-US", "English (US)"], ["en-GB", "English (UK)"],
  ["es-ES", "Español (España)"], ["es-MX", "Español (México)"], ["de-DE", "Deutsch"], ["it-IT", "Italiano"],
  ["nl-NL", "Nederlands"], ["ru-RU", "Русский"], ["ja-JP", "日本語"], ["ko-KR", "한국어"], ["zh-CN", "简体中文"], ["zh-TW", "繁體中文"],
];
const CODES = LOCALES.map(([c]) => c);

/** Same rules as the engine (app/lang.ts): old "fr"/"en", browser languages, Chinese by script. */
export function normLang(s) {
  if (typeof s !== "string" || !s) return "en-US";
  const exact = CODES.find((c) => c.toLowerCase() === s.toLowerCase());
  if (exact) return exact;
  const low = s.toLowerCase();
  if (low.startsWith("zh")) return /hant|tw|hk|mo/.test(low) ? "zh-TW" : "zh-CN";
  if (low.startsWith("fr")) return low.includes("ca") ? "fr-CA" : "fr-FR";
  if (low.startsWith("es")) return /-(es|ea|ic)$/.test(low) || low === "es" ? "es-ES" : "es-MX";
  if (low.startsWith("en")) return /-(us|ca|ph)$/.test(low) || low === "en" ? "en-US" : "en-GB";
  const byBase = { de: "de-DE", it: "it-IT", nl: "nl-NL", ru: "ru-RU", ja: "ja-JP", ko: "ko-KR" };
  return byBase[low.slice(0, 2)] ?? "en-US";
}

export const dictOf = (l) => (l === "zh-CN" || l === "zh-TW" ? l : l.slice(0, 2));

export function getLang() {
  return lang;
}

export async function setLang(l) {
  lang = normLang(l);
  dict = await (await fetch(`i18n/${dictOf(lang)}.json`, { cache: "no-cache" })).json();
  document.documentElement.lang = lang;
  nameNewRule();
}

/** A rule the game got after this version goes by the name the game gives it (1.9.4). */
let newRule = null;
export function nameNewRule(name = newRule) {
  newRule = name;
  if (name && dict.rules) dict.rules.other = dict.rulesShort.other = name;
}

export function defaultLang() {
  return normLang(navigator.language || "fr-FR");
}

/** A key's string in a dictionary; with vars.n === 1, its "One" variant when it has one ("1 match", 1.3.25). */
export function lookup(d, key, vars) {
  const get = (k) => k.split(".").reduce((o, p) => (o && typeof o === "object" ? o[p] : undefined), d);
  const one = vars && vars.n === 1 ? get(`${key}One`) : undefined;
  return typeof one === "string" ? one : get(key);
}

/** The spaces a line must not break at: a number keeps its sign, and French its double punctuation (1.9.5). @param {string} s @param {string} l the language */
export const tied = (s, l) => {
  s = s.replace(/(\d) %/g, "$1\u00a0%");
  return l.startsWith("fr") ? s.replace(/ ([:;?!»])/g, "\u00a0$1").replace(/« /g, "«\u00a0") : s;
};

/** t(key, vars) → string; falls back to the key so a missing string is visible, not blank. */
export function t(key, vars) {
  let s = lookup(dict, key, vars);
  if (typeof s !== "string") return key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return tied(s, lang);
}

/** The language picker used by Settings and the welcome screen. */
export function langSelect(h, current, onPick) {
  const sel = h("select", { class: "input small", "aria-label": "Language" },
    LOCALES.map(([code, name]) => h("option", { value: code, selected: code === current }, name)));
  sel.addEventListener("change", () => onPick(sel.value));
  return sel;
}

/** A duration in minutes: "45 min" under an hour, then "2h50" (each language's own way). */
export function fmtMinutes(min) {
  const n = Math.max(0, Math.round(Number(min) || 0));
  if (n < 60) return t("sessions.minutes", { n });
  const h = Math.floor(n / 60), m = n % 60;
  return m ? t("time.hm", { h, m: String(m).padStart(2, "0") }) : t("time.h", { h });
}
