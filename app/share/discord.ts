// Session recap posted to a Discord channel through a webhook (spec §4 bis "Partage").
import type { Session } from "../analyze/sessions.ts";
import { dict, fill } from "../i18n_server.ts";
import type { AppLang } from "../lang.ts";
import { ruleName } from "../coach/messages.ts";
import type { Rule } from "../types.ts";
import { fmtTime } from "../ui/js/format.js";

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
  const tx = dict(o.lang).server.discord;
  const n = s.wins + s.losses;
  const rate = new Intl.NumberFormat(o.lang, { style: "percent", maximumFractionDigits: 0 }).format(n ? s.wins / n : 0);
  const num = (v: number) => new Intl.NumberFormat(o.lang, { maximumFractionDigits: 1 }).format(Math.round(Math.abs(v) * 10) / 10);
  const day = new Date(s.start).toLocaleDateString(o.lang, { day: "numeric", month: "short" });
  // The hours as the app writes them (1.3.29): "21 h – 22 h 30" in French, "9:00 PM" in the US.
  const hm = (iso: string) => fmtTime(iso, o.lang);
  const fields = (Object.entries(s.xp) as [Rule, number][]).map(([rule, v]) => ({
    name: ruleName(o.lang, rule),
    value: `${v >= 0 ? "+" : "−"}${num(v)} XP`,
    inline: true,
  }));
  if (o.topStage) fields.push({ name: tx.mostPlayed, value: o.topStage, inline: true });
  if (o.topWeapon) fields.push({ name: tx.weapon, value: o.topWeapon, inline: true });
  if (s.streak) {
    fields.push({
      name: tx.sessionEnd,
      value: s.streak > 0 ? fill(tx.winsInRow, { n: s.streak }) : fill(tx.lossesInRow, { n: -s.streak }),
      inline: true,
    });
  }
  return {
    username: "SPLATS",
    embeds: [{
      title: fill(tx.sessionOf, { day, from: hm(s.start), to: hm(s.end) }),
      description: fill(tx.summary, { n, w: s.wins, l: s.losses, rate }),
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
