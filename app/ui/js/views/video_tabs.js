// The two ways to look at a match (1.9.5): in a recording, or as it plays on the screen.
import { h } from "../dom.js";
import { t } from "../i18n.js";

/** @param {"watch" | "live"} here */
export const videoTabs = (here) => h("nav", { class: "mx-tabs", "aria-label": t("watch.title") }, [["watch", "watch.tab"], ["live", "live.title"]].map(([v, key]) => h("a", { class: "mx-tab", href: `#/${v}`, "aria-current": v === here ? "page" : null }, t(key))));
