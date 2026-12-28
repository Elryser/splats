// The ways to look at a match (1.9.5): in a recording, as OBS shows it, or in the window of a stream; and whoever was watched there.
import { h } from "../dom.js";
import { t } from "../i18n.js";

/** @param {"watch" | "live" | "stream" | "pro"} here */
export const videoTabs = (here) => h("nav", { class: "mx-tabs", "aria-label": t("watch.title") }, [["watch", "watch.tab"], ["stream", "stream.tab"], ["live", "live.title"], ["pro", "pro.tab"]].map(([v, key]) => h("a", { class: "mx-tab", href: `#/${v}`, "aria-current": v === here ? "page" : null }, t(key))));
