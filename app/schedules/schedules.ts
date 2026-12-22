import type { AppLang } from "../lang.ts";
// Rotations from splatoon3.ink (public mirror of SplatNet schedules), with localized stage names.
import { join } from "node:path";
import type { Rule } from "../types.ts";
import { USER_AGENT } from "../config.ts";
import { stagePictures } from "../lexicon/stages.ts";

export type RotationMode = "x" | "anarchy_open" | "anarchy_series" | "turf" | "challenge" | "fest";
export type RotationSlot = {
  mode: RotationMode;
  rule: Rule;
  start: string;
  end: string;
  /** img is the source image URL (splatoon3.ink mirror), or null. */
  stages: { id: string; name: string; img: string | null }[];
  /** Challenge events have a name and a description. */
  event: { name: string; desc: string } | null;
  /** Splatfest: open, pro or tricolor battles. */
  variant: "open" | "pro" | "tricolor" | null;
};

const RULE: Record<string, Rule> = { TURF_WAR: "turf", AREA: "zones", LOFT: "tower", GOAL: "rainmaker", CLAM: "clams", TRI_COLOR: "tricolor" };
type Stage = { id: string; name: string; image?: { url?: string } };
type Setting = { vsStages?: Stage[]; vsRule?: { rule: string }; bankaraMode?: string; festMode?: string } | null;
type Node = { startTime: string; endTime: string } & Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Json = any;

export function parseSchedules(json: Json, locale: Json): RotationSlot[] {
  const stageOf = (s: Stage) => ({
    id: s.id,
    name: locale?.stages?.[s.id]?.name ?? s.name,
    img: typeof s.image?.url === "string" && s.image.url ? s.image.url : null,
  });
  const out: RotationSlot[] = [];
  const push = (
    mode: RotationMode,
    n: { startTime: string; endTime: string },
    st: Setting,
    extra: Partial<Pick<RotationSlot, "event" | "variant">> = {},
  ) => {
    const rule = st?.vsRule?.rule ? RULE[st.vsRule.rule] : undefined;
    if (!st || !rule) return;
    out.push({
      mode, rule, start: n.startTime, end: n.endTime, stages: (st.vsStages ?? []).map(stageOf),
      event: extra.event ?? null, variant: extra.variant ?? null,
    });
  };
  const d = json?.data ?? {};
  for (const n of (d.xSchedules?.nodes ?? []) as Node[]) push("x", n, n.xMatchSetting as Setting);
  for (const n of (d.regularSchedules?.nodes ?? []) as Node[]) push("turf", n, n.regularMatchSetting as Setting);
  for (const n of (d.bankaraSchedules?.nodes ?? []) as Node[]) {
    for (const st of ((n.bankaraMatchSettings ?? []) as Setting[])) {
      push(st?.bankaraMode === "CHALLENGE" ? "anarchy_series" : "anarchy_open", n, st);
    }
  }
  for (const n of (d.eventSchedules?.nodes ?? []) as Json[]) {
    const st = n.leagueMatchSetting as Setting & { leagueMatchEvent?: { name?: string; desc?: string } };
    const ev = st?.leagueMatchEvent;
    for (const tp of (n.timePeriods ?? []) as { startTime: string; endTime: string }[]) {
      push("challenge", tp, st, { event: ev ? { name: ev.name ?? "", desc: ev.desc ?? "" } : null });
    }
  }
  for (const n of (d.festSchedules?.nodes ?? []) as Node[]) {
    const list = (n.festMatchSettings ?? (n.festMatchSetting ? [n.festMatchSetting] : [])) as Setting[];
    for (const st of list) push("fest", n, st, { variant: st?.festMode === "CHALLENGE" ? "pro" : "open" });
  }
  const fest = d.currentFest;
  if (fest && fest.midtermTime && fest.endTime && fest.state !== "CLOSED") {
    const stages = (fest.tricolorStages ?? (fest.tricolorStage ? [fest.tricolorStage] : [])) as Stage[];
    if (stages.length) {
      push("fest", { startTime: fest.midtermTime, endTime: fest.endTime }, { vsStages: stages, vsRule: { rule: "TRI_COLOR" } }, {
        variant: "tricolor",
      });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export type FestInfo = {
  id: string;
  title: string;
  start: string;
  end: string;
  status: "upcoming" | "active";
  img: string | null;
  teams: { name: string; color: string; img: string | null }[];
};

/** Splatfests start being shown this long before they begin. */
const FEST_AHEAD_MS = 7 * 86400_000;

const hex = (c: { r?: number; g?: number; b?: number } | null | undefined) =>
  "#" + [c?.r, c?.g, c?.b].map((v) => Math.round(Math.max(0, Math.min(1, v ?? 0)) * 255).toString(16).padStart(2, "0")).join("");

/** The Splatfest in progress, or starting within a week (Europe's, else America's), titles in the app language. */
export function parseFest(festivals: Json, locale: Json, now: Date): FestInfo | null {
  const t = now.getTime();
  for (const region of ["EU", "US"]) {
    const nodes = (festivals?.[region]?.data?.festRecords?.nodes ?? []) as Json[];
    const f = nodes.find((n) => Date.parse(n.startTime) <= t && t < Date.parse(n.endTime)) ??
      nodes.find((n) => Date.parse(n.startTime) > t && Date.parse(n.startTime) - t <= FEST_AHEAD_MS);
    if (!f) continue;
    const tr = locale?.festivals?.[f.__splatoon3ink_id];
    return {
      id: String(f.__splatoon3ink_id ?? f.id),
      title: tr?.title ?? f.title,
      start: f.startTime,
      end: f.endTime,
      status: Date.parse(f.startTime) <= t ? "active" : "upcoming",
      img: f.image?.url ?? null,
      teams: ((f.teams ?? []) as Json[]).map((tm, i) => ({
        name: tr?.teams?.[i]?.teamName ?? tm.teamName ?? "?",
        color: hex(tm.color),
        img: tm.image?.url ?? null,
      })),
    };
  }
  return null;
}

const REFRESH_MS = 30 * 60 * 1000;
const FEST_REFRESH_MS = 6 * 3600 * 1000;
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
  private festivals: Json = null;
  private festAt = 0;
  private lastAttemptAt = Number.NEGATIVE_INFINITY;
  private file: string;

  constructor(
    private cacheDir: string,
    private fetchJson: (url: string) => Promise<unknown> = fetchJsonWithUA,
    private lang: AppLang = "fr-FR",
    private onData?: (lang: AppLang, slots: RotationSlot[], locale: Json, pictures: { id: string; url: string }[]) => void,
  ) {
    this.file = this.fileFor(lang);
    try {
      const c = JSON.parse(Deno.readTextFileSync(this.file));
      this.slots = c.slots ?? [];
      this.fetchedAt = c.at ?? 0;
      this.festivals = c.festivals ?? null;
      this.festAt = c.festAt ?? 0;
      this.locale = c.locale ?? null;
      this.pictures = c.pictures === true;
    } catch { /* no cache yet */ }
  }

  private fileFor(lang: string) {
    return join(this.cacheDir, `schedules-v2-${lang}.json`);
  }

  setLang(lang: AppLang) {
    if (lang === this.lang) return;
    this.lang = lang;
    this.file = this.fileFor(lang);
    this.fetchedAt = 0;
    this.lastAttemptAt = Number.NEGATIVE_INFINITY;
    this.locale = null;
  }

  private locale: Json = null;
  /** The pictures of the maps were given with these rotations (1.7): an older copy asks for them at once. */
  private pictures = false;

  /** The Splatfest in progress or starting within a week, or null. */
  fest(now = new Date()): FestInfo | null {
    return parseFest(this.festivals, this.locale, now);
  }

  hasData(): boolean {
    return this.slots.length > 0;
  }

  async refresh(now = Date.now()): Promise<void> {
    if (now - this.fetchedAt < REFRESH_MS && this.slots.length && this.pictures) return;
    if (now - this.lastAttemptAt < RETRY_MS) return; // offline: don't hammer (and don't make every page wait)
    this.lastAttemptAt = now;
    try {
      const [json, locale] = await Promise.all([
        this.fetchJson(`${BASE}/schedules.json`),
        this.fetchJson(`${BASE}/locale/${this.lang}.json`),
      ]);
      this.slots = parseSchedules(json, locale);
      this.fetchedAt = now;
      this.locale = locale;
      if (now - this.festAt > FEST_REFRESH_MS) {
        try {
          // Only what is needed: the festivals of the last month and the coming ones.
          const all = await this.fetchJson(`${BASE}/festivals.json`) as Json;
          const keep = (r: string) => ({
            data: { festRecords: { nodes: (all?.[r]?.data?.festRecords?.nodes ?? []).filter((n: Json) => Date.parse(n.endTime) > now - 30 * 86400_000) } },
          });
          this.festivals = { EU: keep("EU"), US: keep("US") };
          this.festAt = now;
        } catch { /* keep the last copy */ }
      }
      this.pictures = true;
      try {
        this.onData?.(this.lang, this.slots, locale, stagePictures(json));
      } catch { /* a listener failure must not lose the rotations */ }
      await Deno.mkdir(join(this.file, ".."), { recursive: true });
      await Deno.writeTextFile(this.file, JSON.stringify({ at: now, slots: this.slots, festivals: this.festivals, festAt: this.festAt, pictures: true, locale: { festivals: this.locale?.festivals ?? {} } }));
    } catch {
      // keep the last good copy
    }
  }

  current(now = new Date()): RotationSlot[] {
    const t = now.toISOString();
    return this.slots.filter((s) => s.start <= t && t < s.end);
  }

  /** Every slot not finished yet, all modes, in start order. */
  all(now = new Date()): RotationSlot[] {
    const t = now.toISOString();
    return this.slots.filter((s) => s.end > t);
  }

  upcoming(now: Date, mode: RotationMode, count: number): RotationSlot[] {
    const t = now.toISOString();
    return this.slots.filter((s) => s.mode === mode && s.start > t).slice(0, count);
  }
}
