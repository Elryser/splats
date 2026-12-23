// The list of sentences given to Vosk (1.9.2). It learns which words exist and which one follows which: of the many
// sentences a player may say, those that bring a new pair of words are enough. The questions with their maps, weapons and
// times, the orders, the titles of the pages: anything made of these words comes out as it was said. Pure.
import { list, type Said, simple, type Speech, spoken, wakeWords, ways } from "./understand.ts";

/** No language needs more; a list too long would only slow its start. */
const MOST = 60_000;

/** `called`: the ways of naming each map and each weapon. `labels`: the titles and the lines of the pages, their buttons, the settings. */
export function phrases(l: Speech, name: string, said: Said[], called: { map: string[]; weapon: string[] }, labels: string[] = []): string[] {
  const names = wakeWords(l, name), out = new Set<string>([...names, ...list(l.fill), "[unk]"]), pairs = new Set<string>(), first = new Set<string>();
  const put = (raw: string) => {
    const text = l.simplified ? simple(raw) : raw, w = text.replace(/\s+/g, " ").trim().split(" ");
    if (!w[0] || /[{}()|]/.test(text) || out.size > MOST) return;
    const all = ["<", ...w, ">"], fresh = all.slice(1).map((x, i) => `${all[i]} ${x}`).filter((p) => !pairs.has(p));
    if (!fresh.length) return;
    out.add(text.replace(/\s+/g, " ").trim());
    first.add(w[0]);
    for (const p of fresh) pairs.add(p);
  };
  for (const x of said) if (!Object.keys(x.slots).length) put(x.text);
  for (const x of said) put(x.text);

  // What fills the turns of phrase: the pieces of the questions, the names, the places of the filters.
  const of = (all: Record<string, string> = {}, prefix = "") => Object.entries(all).filter(([k]) => k.startsWith(prefix)).flatMap(([, s]) => (s.includes("{") ? [] : list(s).flatMap(ways)));
  const rules = of(l.rules), modes = of(l.modes), where = (key: string, v: string[]) => v.map((x) => (l.say[key] ?? "{v}").replace("{v}", x).replace(/[、，,.]/g, ""));
  const lists: Record<string, string[]> = {
    ...Object.fromEntries(Object.entries(l.lists ?? {}).map(([k, s]) => [k, s.split(" / ").map((x) => x.trim())])),
    map: called.map, weapon: called.weapon, rule: rules, mode: modes, page: of(l.pages), label: labels.map(spoken).filter(Boolean),
    where: ["", ...where("f.rule", rules), ...where("f.map", called.map), ...where("f.weapon", called.weapon), ...where("f.foe", called.weapon), ...where("f.mode", modes)],
  };
  lists.when ??= ["", ...of(l.words, "w.")];
  for (const t of l.turns ?? []) {
    // Every value goes through the first wording of a turn; a few are enough for the others: only the joints are new.
    let most = Infinity;
    for (const w of ways(t)) {
      const slots = [...w.matchAll(/\{(\w+)\}/g)].map((m) => lists[m[1]] ?? []), n = Math.min(most, Math.max(1, ...slots.map((v) => v.length)));
      if (slots.some((v) => !v.length)) continue;
      most = 40;
      // Each value at least once, never all their mixes; each slot at its own step, so that they meet differently.
      for (let i = 0; i < n; i++) {
        let k = 0;
        put(w.replace(/\{\w+\}/g, () => {
          const v = slots[k];
          return v[(i * (k ? 7 : 1) + k++) % v.length];
        }));
      }
    }
  }
  // Each piece on its own, and what the pages call things.
  for (const x of [...of(l.words), ...rules, ...modes, ...of(l.pages), ...of(l.settings), ...of(l.themes), ...of(l.langs), ...of(l.big), ...of(l.numbers), ...of(l.classes), ...of(l.ordinals), ...list(l.leads ?? "").flatMap(ways), ...Object.values(l.topics ?? {}).flatMap((s) => list(s).flatMap(ways)), ...Object.values(l.terms ?? {}).flatMap(list), ...lists.label]) put(x);
  // Without them it would have to guess what comes after its name.
  for (const n of names) for (const w of first) out.add(`${n} ${w}`);
  return [...out];
}
