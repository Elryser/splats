// App languages (UI) and the language SplatNet is asked to answer in.
export type AppLang = "fr" | "en";
export type SplatnetLang = "fr-FR" | "en-US";

export function splatnetLang(l: AppLang): SplatnetLang {
  return l === "fr" ? "fr-FR" : "en-US";
}

export function appLangOf(s: string | null | undefined): AppLang {
  return typeof s === "string" && s.toLowerCase().startsWith("fr") ? "fr" : "en";
}
