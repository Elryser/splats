// The names on the screen (1.9.6). The page gives each name as a small picture of its letters (ui/js/vision/names.js); what it says is learned here, on this
// PC: from the player's own matches, whose names SplatNet gives, and from what they type for a match they watched. From then on the same
// name is known in any video. Nothing of the game is kept but these few points of white on black, and nothing leaves the PC.
import type { Repo } from "../db/repo.ts";
import { SAME_NAME, sameName } from "../ui/js/vision/names.js";
import type { Pic } from "./pic.ts";
import { cleanWatched, type Watched } from "./watched.ts";

/** Written by the player's hand: it counts at once, and more than anything else. */
const TYPED = 100;
/** Met in this many different matches before it is believed: a stream that hides the names shows made-up ones, never the same for the same person. */
const SURE = 2;
/** How far the second best name must be. */
const CLEAR = 0.03;
/** Width of a letter, from the narrowest to the widest: a picture that cannot be this name is not. */
const LETTER = [2.5, 21];

/** Learns names from pictures: from a match of the history (`key`), or typed by the player for one they watched. */
export function learnNames(repo: Repo, key: string, list: { name: string; pic: Pic | null }[], typed = false, now = new Date()) {
  const known = repo.namePics(), at = now.toISOString();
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

/** What this picture says, as far as it is known. */
export function nameOf(known: ReturnType<Repo["namePics"]>, pic: Pic | null): string | null {
  if (!pic) return null;
  const best = new Map<string, number>();
  for (const k of known) if (k.n >= SURE) best.set(k.name, Math.max(best.get(k.name) ?? 0, sameName(k, pic)));
  const [one, two] = [...best].sort((a, b) => b[1] - a[1]);
  return one && one[1] >= SAME_NAME && one[1] - (two?.[1] ?? 0) >= CLEAR ? one[0] : null;
}

/** The names of a match watched that its pictures tell, where the player wrote none; `auto` says which ones. Null when there is nothing new. */
export function readNames(repo: Repo, w: Watched): Watched | null {
  if (!w.tags.some((p, k) => p && !w.names[k])) return null;
  const known = repo.namePics(), names = w.names.map((n, k) => n || (nameOf(known, w.tags[k]) ?? "")), auto = names.flatMap((n, k) => (n && (!w.names[k] || w.auto.includes(k)) ? [k] : []));
  return names.some((n, k) => n !== w.names[k]) ? { ...w, names, auto } : null;
}

/** A name was typed: every other match watched where it is written the same way has it too. */
export function spreadNames(repo: Repo, acc: string, but: string) {
  for (const r of repo.watched(acc)) {
    const w = r.id === but ? null : cleanWatched(r.info), next = w && readNames(repo, w);
    if (next) repo.saveWatched(acc, r.id, next);
  }
}
