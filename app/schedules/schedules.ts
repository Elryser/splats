// Rotations from splatoon3.ink (public mirror of SplatNet schedules), with localized stage names.
import { join } from "node:path";
import type { Rule } from "../types.ts";
import { USER_AGENT } from "../config.ts";

export type RotationMode = "x" | "anarchy_open" | "anarchy_series" | "turf";
export type RotationSlot = { mode: RotationMode; rule: Rule; start: string; end: string; stages: { id: string; name: string }[] };

const RULE: Record<string, Rule> = { TURF_WAR: "turf", AREA: "zones", LOFT: "tower", GOAL: "rainmaker", CLAM: "clams", TRI_COLOR: "tricolor" };
type Setting = { vsStages?: { id: string; name: string }[]; vsRule?: { rule: string }; bankaraMode?: string } | null;
type Node = { startTime: string; endTime: string } & Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Json = any;

export function parseSchedules(json: Json, locale: Json): RotationSlot[] {
  const name = (s: { id: string; name: string }) => locale?.stages?.[s.id]?.name ?? s.name;
  const out: RotationSlot[] = [];
  const push = (mode: RotationMode, n: Node, st: Setting) => {
    const rule = st?.vsRule?.rule ? RULE[st.vsRule.rule] : undefined;
    if (!st || !rule) return;
    out.push({ mode, rule, start: n.startTime, end: n.endTime, stages: (st.vsStages ?? []).map((s) => ({ id: s.id, name: name(s) })) });
  };
  const d = json?.data ?? {};
  for (const n of (d.xSchedules?.nodes ?? []) as Node[]) push("x", n, n.xMatchSetting as Setting);
  for (const n of (d.regularSchedules?.nodes ?? []) as Node[]) push("turf", n, n.regularMatchSetting as Setting);
  for (const n of (d.bankaraSchedules?.nodes ?? []) as Node[]) {
    for (const st of ((n.bankaraMatchSettings ?? []) as Setting[])) {
      push(st?.bankaraMode === "CHALLENGE" ? "anarchy_series" : "anarchy_open", n, st);
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

const REFRESH_MS = 30 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const BASE = "https://splatoon3.ink/data";

export async function fetchJsonWithUA(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return await r.json();
}

export class Schedules {
  private slots: RotationSlot[] = [];
  private fetchedAt = 0;
  private lastAttemptAt = Number.NEGATIVE_INFINITY;
  private file: string;

  constructor(cacheDir: string, private fetchJson: (url: string) => Promise<unknown> = fetchJsonWithUA, private lang: "fr" | "en" = "fr") {
    this.file = join(cacheDir, `schedules-${lang}.json`);
    try {
      const c = JSON.parse(Deno.readTextFileSync(this.file));
      this.slots = c.slots ?? [];
      this.fetchedAt = c.at ?? 0;
    } catch { /* no cache yet */ }
  }

  setLang(lang: "fr" | "en") {
    if (lang === this.lang) return;
    this.lang = lang;
    this.fetchedAt = 0;
    this.lastAttemptAt = Number.NEGATIVE_INFINITY;
  }

  hasData(): boolean {
    return this.slots.length > 0;
  }

  async refresh(now = Date.now()): Promise<void> {
    if (now - this.fetchedAt < REFRESH_MS && this.slots.length) return;
    if (now - this.lastAttemptAt < RETRY_MS) return; // offline: don't hammer (and don't make every page wait)
    this.lastAttemptAt = now;
    try {
      const [json, locale] = await Promise.all([
        this.fetchJson(`${BASE}/schedules.json`),
        this.fetchJson(`${BASE}/locale/${this.lang === "fr" ? "fr-FR" : "en-US"}.json`),
      ]);
      this.slots = parseSchedules(json, locale);
      this.fetchedAt = now;
      await Deno.mkdir(join(this.file, ".."), { recursive: true });
      await Deno.writeTextFile(this.file, JSON.stringify({ at: now, slots: this.slots }));
    } catch {
      // keep the last good copy
    }
  }

  current(now = new Date()): RotationSlot[] {
    const t = now.toISOString();
    return this.slots.filter((s) => s.start <= t && t < s.end);
  }

  upcoming(now: Date, mode: RotationMode, count: number): RotationSlot[] {
    const t = now.toISOString();
    return this.slots.filter((s) => s.mode === mode && s.start > t).slice(0, count);
  }
}
