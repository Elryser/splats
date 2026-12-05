// CSV export of the matches: French Excel wants ";" and decimal commas, English "," and dots.
import { type AppLang, decimalComma } from "../lang.ts";
import { dict } from "../i18n_server.ts";
import type { MatchRow } from "../types.ts";

const HEAD = [
  "date", "mode", "rule", "map", "result", "ko", "myScore", "theirScore", "length", "weapon", "splats", "assists", "deaths",
  "specials", "paint", "xpBefore", "xpAfter", "anarchyRank", "replay",
] as const;

export function matchesCsv(rows: MatchRow[], lang: AppLang): string {
  const s = dict(lang);
  const comma = decimalComma(lang);
  const sep = comma ? ";" : ",";
  const cell = (v: unknown) => {
    if (v == null) return "";
    const str = typeof v === "number" ? (comma ? String(v).replace(".", ",") : String(v)) : String(v);
    return str.includes(sep) || /["\r\n]/.test(str) ? `"${str.replaceAll('"', '""')}"` : str;
  };
  const label = (group: Record<string, string>, k: string | null) => (k == null ? null : group[k] ?? k);
  // Local time, "2026-12-04 21:46:48": what Excel reads as a date.
  const local = (iso: string) => {
    const d = new Date(iso), p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  const lines = [HEAD.map((k) => s.server.csv[k]).join(sep)];
  for (const m of rows) {
    lines.push([
      local(m.playedAt), label(s.modes, m.mode), label(s.rules, m.rule), m.stageName, label(s.outcome, `${m.outcome}Long`),
      m.knockout ? (m.knockout === "win" ? label(s.outcome, "winLong") : label(s.outcome, "lossLong")) : null,
      m.myScore, m.theirScore, m.durationSec, m.weaponName, m.kills, m.assists, m.deaths, m.specials, m.paint,
      m.xpBefore, m.xpAfter, m.anarchyRank, m.replayCode,
    ].map(cell).join(sep));
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}
