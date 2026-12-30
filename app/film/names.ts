// The names on the screen (1.9.6). The page gives each name as a small picture of its letters (ui/js/vision/names.js); what it says is learned here, on this
// PC: from the player's own matches, whose names SplatNet gives, and from what they type for a match they watched. From then on the same
// name is known in any video. Nothing of the game is kept but these few points of white on black, and nothing leaves the PC.
import type { Repo } from "../db/repo.ts";
import { SAME_NAME, sameName } from "../ui/js/vision/names.js";
import type { Pic } from "./pic.ts";
import { cleanWatched, type Watched } from "./watched.ts";
import { Letters, worstLetter } from "./letters.ts";

/** Written by the player's hand: it counts at once, and more than anything else. */
const TYPED = 100;
/** Met in this many different matches before it is believed: a game that hides the names shows made-up ones, never the same for the same person. Once is enough (1.9.8) when this many names are
 * known and hardly any goes with two people: this game hides nothing. */
const SURE = 2, OPEN = 16, TWICE = 0.03;
/** A name with a letter that is not known is the one of a player met when nobody else can have it, and this much of it was read. */
const NEARLY = 0.7, LONG = 4;
/** How far the second best name must be. */
const CLEAR = 0.03;
/** Less alike than that as a whole, as in a small window (1.9.8): it is the same name when each of its letters is there, and the second best further. */
const SMALL = 0.76, EACH = 0.74, APART = 0.05;
/** Width of a letter, from the narrowest to the widest: a picture that cannot be this name is not. */
const LETTER = [2.5, 21];

/** Whose pictures were told since something was last learned, and how many of them are remembered: the same name may be less clear a moment later, or in a smaller window (1.9.8). Never written down: only
 * SplatNet and the player's hand teach a name. */
const heard = new WeakMap<Repo, { name: string; pic: Pic }[]>(), HEARD = 200;

/** Learns names from pictures: from a match of the history (`key`), or typed by the player for one they watched. */
export function learnNames(repo: Repo, key: string, list: { name: string; pic: Pic | null }[], typed = false, now = new Date()) {
  const known = repo.namePics(), at = now.toISOString();
  heard.delete(repo);
  for (const { name, pic } of list) {
    const n = [...name.trim()].length;
    if (!pic || !n || pic.w < n * LETTER[0] || pic.w > n * LETTER[1]) continue;
    const near = known.filter((k) => sameName(k, pic) >= SAME_NAME), own = near.find((k) => k.name === name);
    // The same picture under two names: nobody's, unless the player says whose it is.
    for (const k of near) if (k !== own && (typed || k.n < TYPED)) repo.saveNamePic(k.id, { ...k, name: typed ? name : k.name, n: typed ? TYPED : 0, last: key }, at);
    if (own) {
      if (typed || (own.last !== key && own.n > 0)) repo.saveNamePic(own.id, { ...own, n: typed ? TYPED : own.n + 1, last: key }, at);
    } else if (typed ? !near.length : !near.some((k) => k.n >= TYPED || k.n === 0)) repo.saveNamePic(null, { name, ...pic, n: typed ? TYPED : near.length ? 0 : 1, last: key }, at);
  }
}

/** What a match of the player's showed of its names, on the banners before it and while it went on: SplatNet says whose they are (1.9.8). */
export function learnMatch(repo: Repo, key: string, film: { who: (number | null)[] }, seats: { ord: number; name: string }[], lists: (Pic | null)[][]) {
  for (const l of lists) learnNames(repo, key, film.who.map((ord, k) => ({ name: seats.find((s) => s.ord === ord)?.name ?? "", pic: l[k] ?? null })));
}

/** Which of these names one of the pictures is, if any: the one it looks like, and no other. */
function closest(names: { name: string; pic: Pic }[], pics: Pic[]): string | null {
  const best = new Map<string, { v: number; pic: Pic; seen: Pic }>();
  for (const { name, pic } of names) for (const seen of pics) {
    const v = sameName(pic, seen);
    if (v > (best.get(name)?.v ?? 0)) best.set(name, { v, pic, seen });
  }
  const [one, two] = [...best].sort((a, b) => b[1].v - a[1].v);
  if (!one) return null;
  const ahead = one[1].v - (two?.[1].v ?? 0);
  return (one[1].v >= SAME_NAME ? ahead >= CLEAR : one[1].v >= SMALL && ahead >= APART && worstLetter(one[1].pic, one[1].seen) >= EACH) ? one[0] : null;
}
/** What this picture says, as far as it is known. */
export function nameOf(known: ReturnType<Repo["namePics"]>, pic: Pic | null): string | null {
  if (!pic) return null;
  const enough = known.length >= OPEN && known.filter((k) => !k.n).length <= known.length * TWICE ? 1 : SURE;
  return closest(known.filter((k) => k.n >= enough).map((k) => ({ name: k.name, pic: k })), [pic]);
}

/** The letters each history has taught, made again when it has taught more. */
const read = new WeakMap<Repo, { key: string; letters: Letters }>();
function lettersOf(repo: Repo, known: ReturnType<Repo["namePics"]>): Letters {
  // What the player types may not be what is written: the names SplatNet gave, and no other.
  const sure = known.filter((k) => k.n > 0 && k.n < TYPED), key = `${sure.length}|${sure.at(-1)?.id}|${sure.reduce((n, k) => n + k.n, 0)}`, had = read.get(repo);
  if (had?.key === key) return had.letters;
  const letters = new Letters(sure.map((k) => ({ name: k.name, pic: { w: k.w, px: k.px } })));
  read.set(repo, { key, letters });
  return letters;
}
/** Who these eight are (1.9.8): known by the whole name, else read letter by letter; with a letter missing, the only player met whose name it can be. `also`: the same names in the other letters the game has. */
export function whoIs(repo: Repo, tags: (Pic | null)[], also: (Pic | null)[] = []): string[] {
  if (!tags.some(Boolean) && !also.some(Boolean)) return tags.map(() => "");
  const known = repo.namePics(), letters = lettersOf(repo, known), told = heard.get(repo) ?? [];
  heard.set(repo, told);
  let met: string[] | null = null;
  const said = (name: string, both: Pic[]) => {
    for (const pic of both) if (!told.some((x) => x.name === name && sameName(x.pic, pic) >= SAME_NAME)) told.push({ name, pic });
    told.splice(0, told.length - HEARD);
    return name;
  };
  return tags.map((tag, k) => {
    const both = [tag, also[k] ?? null].filter((p): p is Pic => !!p), whole = both.map((p) => nameOf(known, p)).find(Boolean);
    if (whole) return said(whole, both);
    const read = both.map((p) => letters.read(p)), text = read.find((r) => r.text)?.text;
    if (text) return said(text, both);
    const before = closest(told, both);
    if (before) return before;
    for (const r of read) {
      if (!r.like || r.sure < NEARLY) continue;
      const can = (met ??= repo.namesMet()).filter((n) => [...n].length >= LONG && r.like!.test(n.normalize("NFC").trim()));
      if (can.length === 1) return said(can[0], both);
    }
    return "";
  });
}

/** The names of a match watched that its pictures tell, where the player wrote none; `auto` says which ones. Null when there is nothing new. */
export function readNames(repo: Repo, w: Watched): Watched | null {
  if (!w.tags.some((p, k) => p && !w.names[k])) return null;
  const said = whoIs(repo, w.tags), names = w.names.map((n, k) => n || said[k]), auto = names.flatMap((n, k) => (n && (!w.names[k] || w.auto.includes(k)) ? [k] : []));
  return names.some((n, k) => n !== w.names[k]) ? { ...w, names, auto } : null;
}

/** A name was typed: every other match watched where it is written the same way has it too. */
export function spreadNames(repo: Repo, acc: string, but: string) {
  for (const r of repo.watched(acc)) {
    const w = r.id === but ? null : cleanWatched(r.info), next = w && readNames(repo, w);
    if (next) repo.saveWatched(acc, r.id, next);
  }
}
