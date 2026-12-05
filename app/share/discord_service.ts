// Discord settings (stored in meta "discord") and the posting of finished sessions.
import type { Repo } from "../db/repo.ts";
import type { AppLang } from "../lang.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { buildSessions, type Session } from "../analyze/sessions.ts";
import { cleanWebhook, dueRecaps, postDiscord, recapMessage } from "./discord.ts";

export type DiscordSettings = { webhook: string; recap: boolean; hideName: boolean; since: string | null };
const KEY = "discord";
const EMPTY: DiscordSettings = { webhook: "", recap: true, hideName: false, since: null };

export function readDiscord(repo: Repo): DiscordSettings {
  try {
    return { ...EMPTY, ...JSON.parse(repo.getMeta(KEY) ?? "{}") };
  } catch {
    return EMPTY;
  }
}

/** null when the webhook is not a Discord address. */
export function saveDiscord(repo: Repo, raw: Record<string, unknown>, now = new Date()): DiscordSettings | null {
  const cur = readDiscord(repo);
  const webhook = raw.webhook === undefined ? cur.webhook : cleanWebhook(String(raw.webhook));
  if (webhook === null) return null;
  const next: DiscordSettings = {
    webhook,
    recap: raw.recap === undefined ? cur.recap : !!raw.recap,
    hideName: raw.hideName === undefined ? cur.hideName : !!raw.hideName,
    // Only sessions started after the webhook was set are posted.
    since: webhook && webhook !== cur.webhook ? now.toISOString() : webhook ? cur.since : null,
  };
  repo.setMeta(KEY, JSON.stringify(next));
  return next;
}

/** What the settings page shows: the address is kept on this PC, the page only needs to know it is set. */
export const publicDiscord = (d: DiscordSettings) => ({ configured: !!d.webhook, recap: d.recap, hideName: d.hideName, hint: d.webhook ? `…${d.webhook.slice(-6)}` : null });

function message(repo: Repo, accountId: string, s: Session, lang: AppLang, loc: Localizer, d: DiscordSettings) {
  const keys = new Set(s.keys);
  const rows = repo.allMatches({ accountId }).filter((m) => keys.has(m.key));
  const top = (f: (m: typeof rows[number]) => string) => {
    const c = new Map<string, number>();
    for (const m of rows) c.set(f(m), (c.get(f(m)) ?? 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  const stageId = top((m) => m.stageId), weaponId = top((m) => m.weaponId);
  const stage = rows.find((m) => m.stageId === stageId), weapon = rows.find((m) => m.weaponId === weaponId);
  return recapMessage(s, {
    lang,
    player: repo.getAccount(accountId)?.name ?? "",
    hideName: d.hideName,
    topStage: stage ? loc.name("stage", stage.stageId, stage.stageName) : null,
    topWeapon: weapon ? loc.name("weapon", weapon.weaponId, weapon.weaponName) : null,
  });
}

/** Posts every finished session not posted yet. Called once a minute. */
export async function postDueRecaps(repo: Repo, accountId: string, gapMin: number, lang: AppLang, loc: Localizer, fetchFn: typeof fetch = fetch, now = new Date()) {
  const d = readDiscord(repo);
  if (!d.webhook || !d.recap || !d.since) return 0;
  const sessions = buildSessions(repo.allMatches({ accountId }), gapMin, now);
  let n = 0;
  for (const s of dueRecaps(sessions, d.since, now, (id) => repo.alertSent(accountId, `discord:${id}`))) {
    await postDiscord(d.webhook, message(repo, accountId, s, lang, loc, d), fetchFn);
    repo.markAlert(accountId, `discord:${s.id}`, now.toISOString(), "discord", s.id);
    n++;
  }
  return n;
}

/** "Send a test": the last session, finished or not. */
export async function postTest(repo: Repo, accountId: string, gapMin: number, lang: AppLang, loc: Localizer, fetchFn: typeof fetch = fetch) {
  const d = readDiscord(repo);
  if (!d.webhook) return "no_webhook";
  const [last] = buildSessions(repo.allMatches({ accountId }), gapMin, new Date());
  if (!last) return "no_session";
  await postDiscord(d.webhook, message(repo, accountId, last, lang, loc, d), fetchFn);
  return "ok";
}
