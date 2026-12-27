// What SPLATS may show when it is opened (1.9.4): "You're back" after some days off, or what a new patch changes for this player.
// Never before the first sync (the matches played meanwhile may not be in yet), and each of them once.
import { away, bestStart, settling, since } from "../analyze/comeback.ts";
import { forMe } from "../analyze/patch_for_me.ts";
import type { MetaState, Snapshot } from "../analyze/top500.ts";
import { risingWeapons } from "../analyze/rising.ts";
import { winRate } from "../analyze/stats.ts";
import type { Patch } from "../analyze/patches.ts";
import type { RankedRule } from "../collect/records.ts";
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { RotationSlot } from "../schedules/schedules.ts";
import type { Rule } from "../types.ts";
import { storedNotes } from "./patch_read.ts";
import { reminders } from "./reminders.ts";

export type Deps = { repo: Repo; accountId: string; loc: Localizer; slots: RotationSlot[]; patches: Patch[]; region: string; now: Date };
const DAY = 86400_000, FRESH_DAYS = 21, X_MIN = 10;
const RULES: RankedRule[] = ["zones", "tower", "rainmaker", "clams"];
const read = <T>(raw: string | null): T | null => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

/** The last patch for this player, with their weapon's win % before it and since. */
export function patchCard(d: Deps) {
  const notes = storedNotes(d.repo), team = notes ? d.repo.teamRows({ accountId: d.accountId }) : [];
  const f = notes ? forMe(notes, team, d.repo.kits(d.accountId)) : null;
  if (!f) return null;
  const named = <T extends { kind: "weapon" | "sub" | "special"; key: string; name: string; of?: string }>(x: T) => ({
    ...x, name: d.loc.name(x.kind, x.key, x.name), img: d.loc.img(x.kind, x.key), ...(x.of ? { ofName: d.loc.name("weapon", x.of, "") } : {}),
  });
  const mine = f.mine.map(named), id = mine[0]?.of ?? null, me = id ? d.repo.allMatches({ accountId: d.accountId, weaponId: id, modes: ["x", "anarchy_series", "anarchy_open"] }) : [], day = `${f.date}T00:00:00Z`;
  return {
    ...f, mine, theirs: f.theirs.map(named),
    record: id && me.length ? { name: d.loc.name("weapon", id, ""), before: winRate(me.filter((m) => m.playedAt < day)), since: winRate(me.filter((m) => m.playedAt >= day)) } : null,
  };
}

function backCard(d: Deps) {
  const rows = d.repo.allMatches({ accountId: d.accountId }), a = away(rows, d.now);
  if (!a) return null;
  const x = new Map<Rule, number>();
  for (const m of rows.slice(-200)) if (m.mode === "x") x.set(m.rule, (x.get(m.rule) ?? 0) + 1);
  const best = [...x].sort((p, q) => q[1] - p[1])[0], rule = best && best[1] >= X_MIN ? best[0] : null;
  const snaps = rule ? read<{ snaps?: Snapshot[] }>(d.repo.getMeta(`top500:${d.region}:${rule}`))?.snaps : null;
  const rising = rule ? risingWeapons(RULES.map((r) => ({ rule: r, state: read<MetaState>(d.repo.getMeta(`top500meta:${d.region}:${r}`)) })), [], null) : null;
  // Only a comparison that spans the break: what rose before it is not news.
  const weapons = rising?.since && rising.since >= new Date(Date.parse(a.lastAt) - 8 * DAY).toISOString() ? rising.list.slice(0, 3) : [];
  const start = bestStart(rows, d.slots, d.now), set = new Set(reminders(d.repo).map((r) => `${r.mode}:${r.rule}:${r.start}`));
  return {
    ...a,
    since: since(a.lastAt, d.now, { patches: d.patches, top500: rule && snaps ? { rule, snaps } : null, rising: weapons.map((w) => d.loc.name("weapon", w.weaponId, w.weaponName)) }),
    settling: settling(rows),
    start: start ? { ...start, stages: start.stages.map((s) => ({ ...s, name: d.loc.name("stage", s.id, s.name) })), now: Date.parse(start.start) <= d.now.getTime(), set: set.has(`${start.mode}:${start.rule}:${start.start}`) } : null,
  };
}

export function openersPayload(d: Deps) {
  const back = backCard(d), p = patchCard(d), fresh = p && d.now.getTime() - Date.parse(p.date) < FRESH_DAYS * DAY && (p.mine.length || p.theirs.length);
  return {
    ...(back && d.repo.getMeta(`backSeen:${d.accountId}`) !== back.lastAt ? { back } : {}),
    ...(p && fresh && d.repo.getMeta(`patchSeen:${d.accountId}`) !== p.version ? { patch: p } : {}),
  };
}

export function markOpened(repo: Repo, accountId: string, b: { back?: unknown; patch?: unknown }) {
  if (typeof b.back === "string") repo.setMeta(`backSeen:${accountId}`, b.back.slice(0, 40));
  if (typeof b.patch === "string") repo.setMeta(`patchSeen:${accountId}`, b.patch.slice(0, 12));
}
