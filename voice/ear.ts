// What was heard, sorted (1.9.2): SPLATS's name, then what was said to it. The microphone hears the whole room: ordinary talk
// comes out as words of the list too, its name among them now and then. Pure.
import type { HeardWord } from "./understand.ts";

export type Called = {
  /** What was said to it, without its name; what comes before when the name comes last ("la suite, Splats ?"). */
  rest: string;
  named: boolean;
  /** How sure Vosk is of the name, and of the rest. */
  nameConf: number | null;
  conf: number;
  /** The name comes first, or nearly: it is being talked to. In the middle of other words, it probably is not. */
  first: boolean;
  /** The name ends the sentence. */
  last: boolean;
};
/** Words that may come before its name ("bon, euh, Splats...") without making it a talk about something else. */
const BEFORE = 2;
const mean = (l: HeardWord[]) => (l.length ? l.reduce((a, x) => a + x.conf, 0) / l.length : 0), real = (l: HeardWord[]) => l.filter((w) => w.word !== "[unk]");

/** Each place where its name stands may be the one: a name may come back in the sentence. */
export function callings(names: string[], heard: { text: string; words: HeardWord[] }): Called[] {
  const words = heard.words.length ? heard.words : heard.text.split(" ").filter(Boolean).map((word) => ({ word, conf: 1 })), alike = new Set(names.map((x) => x.replaceAll(" ", ""))), out: Called[] = [];
  const plain = (l: HeardWord[]) => real(l).map((w) => w.word).join(" ");
  for (let i = 0; i < words.length; i++) {
    for (let j = Math.min(words.length, i + 6); j > i; j--) {
      if (!alike.has(words.slice(i, j).map((w) => w.word).join(""))) continue;
      const before = real(words.slice(0, i)), after = words.slice(j), end = !real(after).length, said = end ? words.slice(0, i) : after;
      out.push({ rest: plain(said), named: true, nameConf: mean(words.slice(i, j)), conf: mean(real(said)), first: before.length <= BEFORE && !end, last: end });
      i = j - 1;
      break;
    }
  }
  return out.length ? out : [{ rest: plain(words), named: false, nameConf: null, conf: mean(real(words)), first: false, last: false }];
}

/**
 * Whether it was talked to, how close what was said is to something it knows being `score`. Called by its name first, it
 * answers nearly always, even to say that it has not understood; the less it looks like a call, the surer the rest must be.
 * `opens`: it begins as a question or an order does.
 */
export function isForIt(c: Called, score: number, opens = true): "yes" | "no" | "lost" {
  const words = c.rest.split(" ").filter(Boolean).length, name = c.nameConf ?? 0;
  if (!words) return "no";
  if (c.first) {
    if (score >= 0.6 && c.conf >= 0.5 && name >= (score >= 0.9 && c.conf >= 0.8 ? 0.25 : 0.4)) return "yes";
    return name >= 0.85 && words <= 14 && c.conf >= 0.45 && opens ? "lost" : "no";
  }
  if (c.last) return score >= 0.85 && c.conf >= 0.7 && name >= 0.5 && words >= 2 ? "yes" : "no";
  return score >= 0.93 && c.conf >= 0.85 && name >= 0.7 && words >= 3 ? "yes" : "no";
}
