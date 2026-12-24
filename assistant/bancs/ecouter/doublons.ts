import { SPEECH } from "/home/claude/splats/app/micro/langs.ts";
import { sentences, Understanding } from "/home/claude/splats/app/micro/understand.ts";
import { UI_LANGS } from "/home/claude/splats/app/lang.ts";
const M = [{ id: "g", name: "Gare Aiguillat" }], G = [{ id: "w", name: "Rouleau" }];
for (const l of UI_LANGS) {
  const s = sentences(SPEECH[l], M, G), by = new Map<string, Set<string>>(); for (const x of s) (by.get(x.text) ?? by.set(x.text, new Set()).get(x.text)!).add(x.ask);
  const dup = [...by].filter(([, a]) => a.size > 1).map(([t, a]) => `${t} (${[...a].join(", ")})`), u = new Understanding(SPEECH[l], s);
  const wrong = s.filter((x) => by.get(x.text)!.size === 1 && u.find(x.text)?.said.ask !== x.ask).map((x) => `${x.text} [${x.ask} → ${u.find(x.text)?.said.ask}]`);
  console.log(l, s.length, "phrases ; en double :", dup.join(" ; ") || "aucune", "| mal rangées :", wrong.join(" ; ") || "aucune");
}
