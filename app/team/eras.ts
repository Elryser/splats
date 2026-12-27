// The teams one has played with, and their new starts (1.9.4), read from the scrims alone: who plays beside you, how they are named, and
// when. Two teams can live side by side; a team starts again when its tag changes, or when enough of it is new at once. Nothing is
// decided here: era_api.ts proposes, the player says.
import { playerId, type SetSummary } from "./sets.ts";

export type Mate = { id: string; name: string; nameId: string | null; sets: number };
/** What separates a start from what came before it: the tag then and now (null: it is the same), who came, who left, the days without a set. */
export type Why = { tag: [string | null, string | null] | null; came: Mate[]; gone: Mate[]; gapDays: number };
export type Era = { id: string; from: string; to: string; sets: string[]; wins: number; losses: number; maps: { wins: number; losses: number }; tag: string | null; players: Mate[]; /** Those of the last sets. */ lately: Mate[]; why: Why | null };
export type FoundTeam = { eras: Era[]; last: string };

const DAY = 86400_000;

type Seen = { tag: string; n: number; apart: boolean };
/** Small words two pseudos can share by chance. */
const SMALL = new Set(["the", "of", "and", "le", "la", "les", "de", "du", "des", "el", "los", "las", "il", "lo", "der", "die", "das", "mr", "ms", "dr", "xx", "no", "san", "chan", "kun"]);
/**
 * The word a team shares in its pseudos: apart from the name for two players ("BH Rin", "Tao★BH"), or stuck to it, at one end, for
 * three ("BHRin"): two first names can start alike.
 */
export function teamTag(names: string[]): string | null {
  const clean = names.map((n) => n.normalize("NFKC").trim()), found = new Map<string, Seen & { shown: Map<string, number> }>();
  const note = (raw: string, apart: boolean, who: Set<string>, i: number) => {
    const k = `${apart ? "w" : "s"}:${raw.toLowerCase()}`;
    if (raw.length < 2 || raw.length > 8 || /^\d+$/.test(raw) || SMALL.has(raw.toLowerCase()) || who.has(k)) return;
    who.add(k);
    const e = found.get(k) ?? { tag: raw, n: 0, apart, shown: new Map() };
    e.n++;
    e.shown.set(raw, (e.shown.get(raw) ?? 0) + 1);
    found.set(k, e);
    return i;
  };
  clean.forEach((n, i) => {
    const who = new Set<string>(), words = n.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (words.length > 1) for (const w of words) note(w, true, who, i);
    for (let l = 2; l <= Math.min(6, n.length - 1); l++) for (const x of [n.slice(0, l), n.slice(-l)]) if (/^[\p{L}\p{N}]+$/u.test(x)) note(x, false, who, i);
  });
  const best = [...found.values()].filter((e) => e.n >= (e.apart ? 2 : 3)).sort((a, b) => b.n - a.n || Number(b.apart) - Number(a.apart) || b.tag.length - a.tag.length)[0];
  return best ? [...best.shown].sort((a, b) => b[1] - a[1])[0][0] : null;
}

type S = SetSummary & { allies: Mate[]; tag: string | null };
/** Those who were there for half of the set at least, me left out. */
function lite(s: SetSummary): S {
  const mine = s.rows.filter((r) => r.team === "mine"), n = s.matches.length, by = new Map<string, { m: Mate; n: number }>();
  for (const r of mine) {
    if (r.isSelf) continue;
    const id = playerId(r), e = by.get(id) ?? { m: { id, name: r.name, nameId: r.nameId, sets: 1 }, n: 0 };
    e.n++;
    e.m.name = r.name;
    by.set(id, e);
  }
  const allies = [...by.values()].filter((e) => e.n * 2 >= n).map((e) => e.m), me = mine.findLast((r) => r.isSelf)?.name;
  return { ...s, allies, tag: teamTag([...(me ? [me] : []), ...allies.map((a) => a.name)]) };
}
const sameTag = (a: string | null, b: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
/** Each player of these sets and how many they played, the most present first. */
function present(sets: S[]): Mate[] {
  const m = new Map<string, Mate>();
  for (const s of sets) for (const a of s.allies) m.set(a.id, { ...a, sets: (m.get(a.id)?.sets ?? 0) + 1 });
  return [...m.values()].sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name));
}
/** The tag most of these sets carry; null when most carry none. */
function mostTag(sets: S[]): string | null {
  const m = new Map<string, { tag: string; n: number }>();
  for (const s of sets) if (s.tag) m.set(s.tag.toLowerCase(), { tag: s.tag, n: (m.get(s.tag.toLowerCase())?.n ?? 0) + 1 });
  const top = [...m.values()].sort((a, b) => b.n - a.n)[0];
  return top && top.n * 2 > sets.length ? top.tag : null;
}

const RECENT = 15, BEFORE = 8, AFTER = 6, AFTER_MIN = 2, START = 3, YOUNG = 5;
/** Each set to the team it continues: two of its recent players, or its tag. Teams of one evening are left out. */
function threads(sets: S[]): S[][] {
  const out: S[][] = [];
  for (const s of sets) {
    if (s.allies.length < 2) continue;
    let best: { t: S[]; n: number } | null = null;
    for (const t of out) {
      const recent = t.slice(-RECENT), known = new Set(present(recent).filter((p) => p.sets > 1 || recent.length < 3).map((p) => p.id));
      const n = s.allies.filter((a) => known.has(a.id)).length + (sameTag(s.tag, mostTag(recent)) ? 1.5 : 0);
      if (n >= 1.5 && (n >= 2 || sameTag(s.tag, mostTag(recent))) && (!best || n > best.n || (n === best.n && t.length >= best.t.length))) best = { t, n };
    }
    if (best) best.t.push(s);
    else out.push([s]);
  }
  return out;
}

const present40 = (l: S[]) => present(l).filter((p) => p.sets * 5 >= l.length * 2).map((p) => p.id);
const both = (a: string[], b: string[]) => a.filter((id) => b.includes(id)).length;
/**
 * Two halves of one team put together: they share two regulars; or one (with me, half of the team), when the first stopped as the
 * second began, or went on with the newcomers.
 */
function followed(list: S[][]): S[][] {
  const out: S[][] = [];
  for (const t of [...list].sort((a, b) => a[0].start.localeCompare(b[0].start))) {
    const mine = present40(t.slice(0, AFTER)), start = t[0].start;
    const before = out.map((o) => {
      const then = o.filter((s) => s.start < start), since = o.filter((s) => s.start >= start), n = both(present40(then.slice(-BEFORE)), mine);
      return { o, n, ok: n >= 2 || (n === 1 && (!since.length || both(present(since).map((p) => p.id), mine) >= 2)) };
    }).filter((x) => x.ok).sort((a, b) => b.n - a.n || b.o.at(-1)!.end.localeCompare(a.o.at(-1)!.end))[0];
    if (before) out[out.indexOf(before.o)] = [...before.o, ...t].sort((a, b) => a.start.localeCompare(b.start));
    else out.push([...t]);
  }
  return out;
}

const LATELY = 5;
/** Whether set `i` opens a new start, and how clearly. `from`: the first set of the start it would close. */
function startAt(t: S[], from: number, i: number): { why: Why; score: number } | null {
  const old = t.slice(Math.max(from, i - BEFORE), i), then = t.slice(i, i + AFTER);
  if (i - from < YOUNG || then.length < AFTER_MIN) return null;
  const seen = new Set(present(t.slice(0, i)).map((p) => p.id)), now = present(then), still = new Set(now.map((p) => p.id));
  const came = now.filter((p) => p.sets * 3 >= then.length && !seen.has(p.id)), gone = present(old).filter((p) => p.sets * 5 >= old.length * 2 && !still.has(p.id));
  const a = mostTag(old), b = mostTag(then), tag: Why["tag"] = a === b || sameTag(a, b) ? null : [a, b];
  // The change has to begin here: the first set already carries it.
  const here = (tag && (b ? sameTag(t[i].tag, b) : !t[i].tag)) || came.some((p) => t[i].allies.some((x) => x.id === p.id));
  if (!here) return null;
  const gapDays = Math.round((Date.parse(t[i].start) - Date.parse(t[i - 1].end)) / DAY);
  const score = (tag ? (tag[0] && tag[1] ? 3 : 1) : 0) + ((came.length >= 3 && gone.length) || (came.length === 2 && gone.length >= 2) ? 3 : came.length >= 2 ? 2 : came.length * 0.5) + (gapDays >= 45 ? 1.5 : gapDays >= 21 ? 1 : 0);
  return score >= START ? { why: { tag, came, gone, gapDays }, score } : null;
}

function cut(t: S[]): Era[] {
  const at: { i: number; why: Why | null }[] = [{ i: 0, why: null }];
  for (let i = 1; i < t.length; i++) {
    const s = startAt(t, at.at(-1)!.i, i);
    if (!s) continue;
    // The clearest of the next sets: a tag is often changed over a few evenings.
    let best = { i, ...s };
    for (let j = i + 1; j < Math.min(i + 4, t.length); j++) {
      const o = startAt(t, at.at(-1)!.i, j);
      if (o && o.score > best.score) best = { i: j, ...o };
    }
    at.push({ i: best.i, why: best.why });
    i = best.i;
  }
  return at.map(({ i, why }, k) => {
    const l = t.slice(i, at[k + 1]?.i ?? t.length), ms = l.flatMap((s) => s.matches), count = (x: string) => l.filter((s) => s.result === x).length;
    return {
      id: l[0].id, from: l[0].start, to: l.at(-1)!.end, sets: l.map((s) => s.id), wins: count("win"), losses: count("loss"),
      maps: { wins: ms.filter((m) => m.outcome === "win").length, losses: ms.filter((m) => m.outcome === "loss").length },
      tag: mostTag(l), players: present(l).filter((p) => p.sets * 5 >= l.length), lately: present(l.slice(-LATELY)), why,
    };
  });
}

/** Sets a team needs to be one. */
export const TEAM_SETS = 3;
/** The teams played with, the last one seen first, each with its starts, oldest first. */
export function findTeams(sets: SetSummary[]): FoundTeam[] {
  return followed(threads(sets.map(lite)).filter((t) => t.length >= TEAM_SETS)).map((t) => ({ eras: cut(t), last: t.at(-1)!.end })).sort((a, b) => b.last.localeCompare(a.last));
}
