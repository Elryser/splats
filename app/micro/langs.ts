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
import { fill } from "../i18n_server.ts";
import { type AppLang, type UiLang, uiLang } from "../lang.ts";
import type { Speech } from "./understand.ts";

export const SPEECH: Record<UiLang, Speech> = { fr, en, es, de, it, nl, ru, ja, ko, "zh-CN": zhCN, "zh-TW": zhTW };
export const speechOf = (lang: AppLang): Speech => SPEECH[uiLang(lang)];

/** An answer with its figures. "{n} {n#match|matches}": one, or several; Russian has three forms (one, a few, many). */
export function tell(lang: AppLang, text: string, vars: Record<string, unknown> = {}): string {
  const rule = new Intl.PluralRules(lang);
  const one = text.replace(/\{(\w+)#([^}]*)\}/g, (_, k: string, forms: string) => {
    const f = forms.split("|"), x = rule.select(Number(vars[k]));
    return x === "one" ? f[0] : x === "few" && f.length > 2 ? f[1] : f[f.length - 1];
  });
  return fill(one, vars as Record<string, string>);
}
