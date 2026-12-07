// Friend alerts (1.3): a notification when a friend the player chose comes online.
import type { RawFriend } from "../collect/records.ts";
import type { AppLang } from "../lang.ts";
import type { Alert } from "./stoploss.ts";
import { dict } from "../i18n_server.ts";
import { modeName, msg } from "./messages.ts";

/** Watched friends who were offline (or not on the list) at the last look and are on now; nothing on the first look. */
export function friendArrivals(prev: Map<string, RawFriend["state"]> | null, now: RawFriend[], watched: string[]): RawFriend[] {
  if (!prev) return [];
  const w = new Set(watched);
  return now.filter((f) => w.has(f.id) && f.state !== "offline" && (prev.get(f.id) ?? "offline") === "offline");
}

export function friendAlert(f: RawFriend, lang: AppLang, at: Date): Alert {
  const state = (dict(lang).friends as Record<string, string>)[f.state] ?? f.state;
  return {
    key: `friend:${f.id}:${at.toISOString().slice(0, 16)}`,
    title: msg(lang, "friendTitle", { name: f.name }),
    body: f.mode ? `${state} · ${modeName(lang, f.mode)}` : state,
  };
}
