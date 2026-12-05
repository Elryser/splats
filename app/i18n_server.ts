// The interface dictionaries, for texts the engine writes itself (notifications, CSV headers, Discord recaps).
import fr from "./ui/i18n/fr.json" with { type: "json" };
import en from "./ui/i18n/en.json" with { type: "json" };
import es from "./ui/i18n/es.json" with { type: "json" };
import de from "./ui/i18n/de.json" with { type: "json" };
import it from "./ui/i18n/it.json" with { type: "json" };
import nl from "./ui/i18n/nl.json" with { type: "json" };
import ru from "./ui/i18n/ru.json" with { type: "json" };
import ja from "./ui/i18n/ja.json" with { type: "json" };
import ko from "./ui/i18n/ko.json" with { type: "json" };
import zhCN from "./ui/i18n/zh-CN.json" with { type: "json" };
import zhTW from "./ui/i18n/zh-TW.json" with { type: "json" };
import { type AppLang, type UiLang, uiLang } from "./lang.ts";

export type Dict = typeof en;
const DICTS: Record<UiLang, Dict> = { fr, en, es, de, it, nl, ru, ja, ko, "zh-CN": zhCN, "zh-TW": zhTW } as Record<UiLang, Dict>;

export function dict(lang: AppLang): Dict {
  return DICTS[uiLang(lang)] ?? en;
}

export function fill(s: string, vars: Record<string, string | number> = {}): string {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
