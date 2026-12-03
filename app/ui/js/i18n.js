let dict = {};
let lang = "fr";

export function getLang() {
  return lang;
}

export async function setLang(l) {
  lang = l === "en" ? "en" : "fr";
  dict = await (await fetch(`i18n/${lang}.json`)).json();
  document.documentElement.lang = lang;
}

export function defaultLang() {
  return (navigator.language || "fr").toLowerCase().startsWith("fr") ? "fr" : "en";
}

/** t(key, vars) → string; falls back to the key so a missing string is visible, not blank. */
export function t(key, vars) {
  let s = key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), dict);
  if (typeof s !== "string") return key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
