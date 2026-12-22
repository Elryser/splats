// The search of the whole app (1.4, Ctrl+K): which items match what is typed, best first, in their groups. Pure, so
// it is tested (tests/ui_palette_test.ts); views/palette.js draws it.
import { fold } from "./fold.js";

/** 3: the name starts with it; 2: a word of the name does; 1: it is somewhere; 0: no. Every typed word must be there. */
function rank(item, words) {
  const name = fold(item.label), all = `${name} ${fold(item.also ?? "")}`;
  if (!words.every((w) => all.includes(w))) return 0;
  if (name.startsWith(words[0])) return 3;
  if (words.every((w) => name.includes(w))) return new RegExp(`(^|[\\s.'’(-])${words[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(name) ? 2.5 : 2;
  return 1;
}

/** [{ group, items }], the groups in the order of `items`, each cut to its `max` best (or `max[group]`). */
export function searchItems(items, q, max = 5) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const groups = new Map();
  items.forEach((item, i) => {
    const r = rank(item, words);
    if (!groups.has(item.group)) groups.set(item.group, []);
    if (r) groups.get(item.group).push({ item, r, i });
  });
  return [...groups].map(([group, list]) => ({
    group, items: list.sort((a, b) => b.r - a.r || a.i - b.i).slice(0, typeof max === "number" ? max : max[group] ?? 5).map((x) => x.item),
  })).filter((g) => g.items.length);
}
