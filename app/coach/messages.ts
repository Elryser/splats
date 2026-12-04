// Notification texts, in the app language. Rule names come from the UI dictionaries.
import fr from "../ui/i18n/fr.json" with { type: "json" };
import en from "../ui/i18n/en.json" with { type: "json" };
import type { AppLang } from "../lang.ts";

const TEXT = {
  fr: {
    streakTitle: "Stop-loss : {n} défaites d'affilée",
    xpTitle: "Stop-loss : −{n} XP en {rule}",
    body: "Session : {w} V – {l} D. Une pause de 10 minutes ?",
    rotationTitle: "Rotation : {mode} · {rule}",
    rotationBody: "{stages}",
  },
  en: {
    streakTitle: "Stop-loss: {n} losses in a row",
    xpTitle: "Stop-loss: −{n} XP in {rule}",
    body: "Session: {w} W – {l} L. Take a 10-minute break?",
    rotationTitle: "Rotation: {mode} · {rule}",
    rotationBody: "{stages}",
  },
};

export function msg(lang: AppLang, key: keyof typeof TEXT.fr, vars: Record<string, string | number> = {}): string {
  return TEXT[lang][key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

export function ruleName(lang: AppLang, rule: string): string {
  return ((lang === "fr" ? fr : en).rules as Record<string, string>)[rule] ?? rule;
}

export function modeName(lang: AppLang, mode: string): string {
  return ((lang === "fr" ? fr : en).modes as Record<string, string>)[mode] ?? mode;
}
