// A patch, for this player (1.9.4): what touches the weapons they play (and their sub and special), then what the opponents who beat
// them carry. The rest is only counted.
import { type Change, type Line, pointsLine, readLine } from "../coach/patch_notes.ts";
import type { TeamRow } from "./performance.ts";

export type Keyed = Change & { keys: { kind: "weapon" | "sub" | "special"; key: string }[] };
export type KeyedNotes = { version: string; date: string; changes: Keyed[] };
export type Kits = Map<string, { subId: string | null; specialId: string | null }>;
/** `of`: the weapon of mine it comes with. `lost`: my recent defeats with it in front of me. */
export type Touch = { kind: "weapon" | "sub" | "special"; key: string; name: string; lines: Line[]; of?: string; lost?: number };
export type PatchForMe = { version: string; date: string; total: number; mine: Touch[]; theirs: Touch[]; losses: number; helps: number; hurts: number };

const RECENT = 200, OFTEN = 0.15, MINE = 3, SHOWN = 4, MET = 0.1;
const linesOf = (c: Change): Line[] => [...c.lines.map(readLine), ...(c.points ? [pointsLine(c.points)] : [])];

export function forMe(notes: KeyedNotes, team: TeamRow[], kits: Kits): PatchForMe | null {
  const keys = [...new Set(team.filter((r) => r.isSelf).map((r) => r.key))].slice(-RECENT), recent = new Set(keys), rows = team.filter((r) => recent.has(r.key));
  if (!keys.length) return null;
  const played = new Map<string, number>();
  for (const r of rows) if (r.isSelf) played.set(r.weaponId, (played.get(r.weaponId) ?? 0) + 1);
  const mineIds = [...played].filter(([, n]) => n >= keys.length * OFTEN).sort((a, b) => b[1] - a[1]).slice(0, MINE).map(([id]) => id);
  const kitOf = (r: TeamRow) => ({ weapon: r.weaponId, sub: kits.get(r.weaponId)?.subId ?? null, special: r.specialId ?? kits.get(r.weaponId)?.specialId ?? null });
  const defeats = new Set(rows.filter((r) => r.isSelf && r.outcome === "loss").map((r) => r.key)), front = rows.filter((r) => r.team !== "mine" && defeats.has(r.key)).map((r) => ({ key: r.key, kit: kitOf(r) }));
  const mine: Touch[] = [], theirs: Touch[] = [];
  let total = 0;
  for (const c of notes.changes) {
    const lines = linesOf(c);
    total += lines.length;
    if (!lines.length) continue;
    const own = c.keys.flatMap((k) => mineIds.filter((id) => (k.kind === "weapon" ? id : k.kind === "sub" ? kits.get(id)?.subId : kits.get(id)?.specialId) === k.key).map((of) => ({ ...k, of })));
    if (own.length) mine.push({ kind: own[0].kind, key: own[0].key, name: c.names[0], lines, of: own[0].of });
    const best = c.keys.map((k) => ({ k, lost: new Set(front.filter((f) => f.kit[k.kind] === k.key).map((f) => f.key)).size })).sort((a, b) => b.lost - a.lost);
    const lost = new Set(front.filter((f) => c.keys.some((k) => f.kit[k.kind] === k.key)).map((f) => f.key)).size;
    if (!own.length && best[0] && lost > defeats.size * MET) theirs.push({ kind: best[0].k.kind, key: best[0].k.key, name: c.names[0], lines: lines.map((l) => ({ ...l, good: l.good === null ? null : !l.good })), lost });
  }
  mine.sort((a, b) => mineIds.indexOf(a.of!) - mineIds.indexOf(b.of!));
  theirs.sort((a, b) => b.lost! - a.lost!);
  const shown = theirs.slice(0, SHOWN), all = [...mine, ...shown].flatMap((x) => x.lines);
  return { version: notes.version, date: notes.date, total, mine, theirs: shown, losses: defeats.size, helps: all.filter((l) => l.good === true).length, hurts: all.filter((l) => l.good === false).length };
}
