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
import { type AppLang, type UiLang, uiLang } from "../lang.ts";
import type { Speech } from "./understand.ts";

export const SPEECH: Record<UiLang, Speech> = { fr, en, es, de, it, nl, ru, ja, ko, "zh-CN": zhCN, "zh-TW": zhTW };
export const speechOf = (lang: AppLang): Speech => SPEECH[uiLang(lang)];
