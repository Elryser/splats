// Session recap posted to a Discord channel through a webhook (spec §4 bis "Partage").
import type { Session } from "../analyze/sessions.ts";
import type { AppLang } from "../lang.ts";
import { ruleName } from "../coach/messages.ts";
import type { Rule } from "../types.ts";

const HOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
/** Sessions that ended longer ago than this are not posted (the app was off): no flood of old recaps. */
const MAX_AGE_H = 12;

/** The webhook address if it is a Discord one, "" to clear it, null if refused. */
export function cleanWebhook(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  return HOOK_RE.test(v) ? v : null;
}

export function dueRecaps(sessions: Session[], since: string, now: Date, posted: (id: string) => boolean): Session[] {
  const from = Date.parse(since);
  return sessions.filter((s) =>
    !s.current && Date.parse(s.start) >= from && now.getTime() - Date.parse(s.end) < MAX_AGE_H * 3600_000 && !posted(s.id)
  );
}

type Embed = {
  title: string;
  description: string;
  color: number;
  fields: { name: string; value: string; inline: boolean }[];
  author?: { name: string };
  footer: { text: string };
  timestamp: string;
};

export function recapMessage(
  s: Session,
  o: { lang: AppLang; player: string; hideName: boolean; topStage?: string | null; topWeapon?: string | null },
): { username: string; embeds: Embed[] } {
  const fr = o.lang === "fr";
  const n = s.wins + s.losses;
  const rate = n ? Math.round((s.wins / n) * 100) : 0;
  const num = (v: number) => {
    const t = (Math.round(Math.abs(v) * 10) / 10).toString();
    return fr ? t.replace(".", ",") : t;
  };
  const day = new Date(s.start).toLocaleDateString(fr ? "fr-FR" : "en-GB", { day: "numeric", month: "short" });
  const hm = (iso: string) => new Date(iso).toLocaleTimeString(fr ? "fr-FR" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  const fields = (Object.entries(s.xp) as [Rule, number][]).map(([rule, v]) => ({
    name: ruleName(o.lang, rule),
    value: `${v >= 0 ? "+" : "−"}${num(v)} XP`,
    inline: true,
  }));
  if (o.topStage) fields.push({ name: fr ? "Map la plus jouée" : "Most played map", value: o.topStage, inline: true });
  if (o.topWeapon) fields.push({ name: fr ? "Arme" : "Weapon", value: o.topWeapon, inline: true });
  if (s.streak) {
    fields.push({
      name: fr ? "Fin de session" : "Session end",
      value: s.streak > 0 ? (fr ? `${s.streak} victoires de suite` : `${s.streak} wins in a row`) : (fr ? `${-s.streak} défaites de suite` : `${-s.streak} losses in a row`),
      inline: true,
    });
  }
  return {
    username: "SPLATS",
    embeds: [{
      title: `${fr ? "Session du" : "Session of"} ${day} · ${hm(s.start)} – ${hm(s.end)}`,
      description: fr ? `${n} matchs · ${s.wins} V – ${s.losses} D · ${rate} %` : `${n} matches · ${s.wins} W – ${s.losses} L · ${rate}%`,
      color: s.wins > s.losses ? 0x4ade80 : s.wins < s.losses ? 0xf87171 : 0xa1a1aa,
      fields,
      ...(o.hideName || !o.player ? {} : { author: { name: o.player } }),
      footer: { text: "SPLATS" },
      timestamp: s.end,
    }],
  };
}

export async function postDiscord(url: string, body: unknown, fetchFn: typeof fetch = fetch): Promise<void> {
  const res = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  await res.body?.cancel();
  if (!res.ok) throw new Error(`Discord HTTP ${res.status}`);
}
