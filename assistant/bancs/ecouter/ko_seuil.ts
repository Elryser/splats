import { SPEECH } from "/home/claude/splats/app/micro/langs.ts";
import { Understanding, understand } from "/home/claude/splats/app/micro/understand.ts";
const D = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/essai/essai/noms/said-ko.json")), u = new Understanding(SPEECH.ko, D.said);
const L = Deno.readTextFileSync("/home/claude/scratch/ecoute/ko_data.jsonl").trim().split("\n").map((x) => JSON.parse(x));
type W = [string, number];
for (const set of ["splatsA", "splatsB", "coachA", "coachC"]) for (const voice of ["Yuna", "KSS"]) {
  const T = L.filter((x) => x[0] === set && x[1] === voice), out: string[] = [];
  for (const seuil of [0.7, 0.6, 0.5, 0.45, 0.4]) {
    let ok = 0, faux = 0, rien = 0;
    for (const [, , , ask, , heard] of T) {
      const r = (heard as W[][]).map((h) => understand(u, D[set].wake, { text: h.map((w) => w[0]).join(" "), words: h.map(([word, c]) => ({ word, conf: c / 100 })) })).find((y) => y.nameConf != null);
      if (!r) { rien++; continue; }
      const f = u.find(r.rest), said = r.said ?? (f && f.score >= seuil && r.conf >= 0.5 ? f.said : null);
      if (!said) rien++; else if (said.ask === ask || (ask === "after" && said.ask === "next")) ok++; else faux++;
    }
    out.push(`${seuil}: ${ok} bons ${faux} faux ${rien} rien`);
  }
  console.log(set, voice, T.length, "|", out.join(" | "));
}
