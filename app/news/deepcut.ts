// Deep Cut (Shiver, Frye, Big Man) in the ticker. Their newscast lines come from the game text of the app
// language (Leanny/splat3, fetched with the item names): only the event newscasts exist there (a Challenge,
// a season starting or ending). The game text does not say who speaks: SPEAKERS is read from their personalities.
import { seasonOf } from "../analyze/seasons.ts";

export type Speaker = "shiver" | "frye" | "bigman";
export const NEWS_SECTIONS = {
  challenge: "EventFlowMsg/News_LeagueBeingHeld",
  seasonStart: "EventFlowMsg/News_SeasonLoop",
  seasonEnd: "EventFlowMsg/News_SeasonEndBonus",
} as const;
export type NewsKind = keyof typeof NEWS_SECTIONS;
export type NewsText = Partial<Record<NewsKind, Record<string, string>>>;
export type Talk = { kind: NewsKind; lines: { who: Speaker; text: string }[] };

const SPEAKERS: Record<NewsKind, Record<string, Speaker>> = {
  challenge: { "000": "shiver", "001": "frye" },
  seasonStart: { "000": "shiver", "001": "frye", "002": "bigman", "003": "shiver", "004": "frye", "005": "bigman" },
  seasonEnd: { "000": "frye", "001": "bigman", "002": "shiver", "003": "frye" },
};
const SEASON_START_DAYS = 3, SEASON_END_DAYS = 7;
const DAY = 86400_000;

/** One line as shown: ruby readings dropped, control tags removed, on one line. */
export function cleanLine(raw: string): string {
  return raw
    .replace(/\[ruby="[^"]*"\]([^[]*)\[\/ruby\]/g, "$1")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** The newscast sections SPLATS uses, from one language file of the game text. */
export function newsText(text: Record<string, Record<string, string>>): NewsText {
  const out: NewsText = {};
  for (const [kind, section] of Object.entries(NEWS_SECTIONS) as [NewsKind, string][]) {
    const s = text[section];
    if (s && typeof s === "object") {
      out[kind] = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, cleanLine(String(v))]).filter(([, v]) => v));
    }
  }
  return out;
}

/** What Deep Cut have to say right now: a Challenge on, the first days or the last week of a season. */
export function deepCutTalks(news: NewsText | null, now: Date, opts: { challengeOn: boolean }): Talk[] {
  if (!news) return [];
  const season = seasonOf(now);
  const want: NewsKind[] = [];
  if (now.getTime() - season.start.getTime() < SEASON_START_DAYS * DAY) want.push("seasonStart");
  if (season.end.getTime() - now.getTime() < SEASON_END_DAYS * DAY) want.push("seasonEnd");
  if (opts.challengeOn) want.push("challenge");
  const talks: Talk[] = [];
  for (const kind of want) {
    const lines = Object.entries(news[kind] ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, text], i) => ({ who: SPEAKERS[kind][k] ?? (i % 2 ? "frye" : "shiver"), text }));
    if (lines.length) talks.push({ kind, lines });
  }
  return talks;
}
