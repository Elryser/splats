// The languages of Splatoon 3. The app language is a game locale: it picks the names SplatNet sends
// (Accept-Language), the game text used for item names and titles, the splatoon3.ink locale and the
// interface dictionary (one per language: the two French, English and Spanish locales share theirs).
export const LOCALES = [
  "fr-FR", "fr-CA", "en-US", "en-GB", "es-ES", "es-MX", "de-DE", "it-IT", "nl-NL", "ru-RU", "ja-JP", "ko-KR", "zh-CN", "zh-TW",
] as const;
export type AppLang = (typeof LOCALES)[number];
export type SplatnetLang = AppLang;
export type UiLang = "fr" | "en" | "es" | "de" | "it" | "nl" | "ru" | "ja" | "ko" | "zh-CN" | "zh-TW";
export const UI_LANGS: UiLang[] = ["fr", "en", "es", "de", "it", "nl", "ru", "ja", "ko", "zh-CN", "zh-TW"];

/** Native names, for the language picker. */
export const LOCALE_NAMES: Record<AppLang, string> = {
  "fr-FR": "Français (France)",
  "fr-CA": "Français (Canada)",
  "en-US": "English (US)",
  "en-GB": "English (UK)",
  "es-ES": "Español (España)",
  "es-MX": "Español (México)",
  "de-DE": "Deutsch",
  "it-IT": "Italiano",
  "nl-NL": "Nederlands",
  "ru-RU": "Русский",
  "ja-JP": "日本語",
  "ko-KR": "한국어",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
};

/** File of the game text (Leanny/splat3 data/language) for each locale. */
export const DATAMINE_FILES: Record<AppLang, string> = {
  "fr-FR": "EUfr", "fr-CA": "USfr", "en-US": "USen", "en-GB": "EUen", "es-ES": "EUes", "es-MX": "USes", "de-DE": "EUde",
  "it-IT": "EUit", "nl-NL": "EUnl", "ru-RU": "EUru", "ja-JP": "JPja", "ko-KR": "KRko", "zh-CN": "CNzh", "zh-TW": "TWzh",
};

export function isAppLang(s: unknown): s is AppLang {
  return typeof s === "string" && (LOCALES as readonly string[]).includes(s);
}

export function splatnetLang(l: AppLang): SplatnetLang {
  return l;
}

export function uiLang(l: AppLang): UiLang {
  if (l === "zh-CN" || l === "zh-TW") return l;
  return l.slice(0, 2) as UiLang;
}

/**
 * The app language for a stored value or a browser language: "fr"/"en" (SPLATS before 0.8) and bare
 * languages map to their main locale, Chinese by script or region, anything else to English (US).
 */
export function appLangOf(s: string | null | undefined): AppLang {
  if (typeof s !== "string" || !s) return "en-US";
  const exact = LOCALES.find((l) => l.toLowerCase() === s.toLowerCase());
  if (exact) return exact;
  const low = s.toLowerCase();
  if (low.startsWith("zh")) return /hant|tw|hk|mo/.test(low) ? "zh-TW" : "zh-CN";
  if (low.startsWith("fr")) return low.includes("ca") ? "fr-CA" : "fr-FR";
  if (low.startsWith("es")) return /-(es|ea|ic)$/.test(low) || low === "es" ? "es-ES" : "es-MX";
  if (low.startsWith("en")) return /-(us|ca|ph)$/.test(low) || low === "en" ? "en-US" : "en-GB";
  const byBase: Record<string, AppLang> = { de: "de-DE", it: "it-IT", nl: "nl-NL", ru: "ru-RU", ja: "ja-JP", ko: "ko-KR" };
  return byBase[low.slice(0, 2)] ?? "en-US";
}

/** true where numbers are written 1,5 (then Excel wants ";" between CSV cells). */
export function decimalComma(l: AppLang): boolean {
  return new Intl.NumberFormat(l).format(1.5).includes(",");
}
