import fr from "/home/claude/splats/app/micro/lang/fr.json" with { type: "json" };
import { type Speech, understand, Understanding } from "/home/claude/splats/app/micro/understand.ts";
const D = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/ecoute/fr_said.json")), T = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/ecoute/t4.json"));
const u = new Understanding({ say: {}, ...fr } as unknown as Speech, D.said);
let named = 0; const hits: string[] = [];
for (const x of T) {
  const r = understand(u, D.wake, { text: x.heard.text, words: x.heard.result ?? [] });
  if (r.nameConf == null) continue; if (r.missed) console.log("PAS COMPRIS à tort :", x.said, "→", x.heard.text);
  named++;
  hits.push(`${r.said ? "OBÉI " + r.said.ask : "      "} score ${r.score.toFixed(2)} nom ${r.nameConf.toFixed(2)} conf ${r.conf.toFixed(2)} | ${x.said} → ${x.heard.text}`);
}
console.log(T.length, "morceaux,", named, "avec son nom"); console.log(hits.sort().reverse().join("\n"));
