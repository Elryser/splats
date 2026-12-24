import fr from "/home/claude/splats/app/micro/lang/fr.json" with { type: "json" };
import { type Speech, understand, Understanding } from "/home/claude/splats/app/micro/understand.ts";
const D = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/ecoute/fr_said.json")), T = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/h191.json"));
const u = new Understanding({ say: {}, ...fr } as unknown as Speech, D.said);
let name = 0, none = 0, said = 0, right = 0, missed = 0; const out: string[] = [], conf: number[] = [];
for (const x of T) {
  const h = x.heard.map((r: { text: string; words: [string, number][] }) => understand(u, D.wake, { text: r.text, words: r.words.map(([word, conf]) => ({ word, conf })) }));
  const one = h.find((y: { nameConf: number | null }) => y.nameConf != null);
  if (!one) { none++; out.push(`SANS NOM ${x.voice} ${x.q} → ${x.heard.map((y: { text: string }) => y.text).join(" / ")}`); continue; }
  name++; conf.push(one.nameConf);
  if (one.said) { said++; if (x.want === `ask ${one.said.ask}`) right++; else out.push(`${one.score.toFixed(2)} ${x.q} [${x.want}] → ${one.said.ask} (${one.rest})`); } else if (one.missed) missed++;
}
conf.sort((a, b) => a - b);
console.log(`${T.length} : nom entendu ${name}, pas entendu ${none} ; compris ${said} (juste ${right}), « pas compris » dit ${missed}, silence ${name - said - missed} ; conf du nom p5 ${conf[Math.floor(conf.length * .05)]} p20 ${conf[Math.floor(conf.length * .2)]} médiane ${conf[Math.floor(conf.length / 2)]}`);
console.log(out.filter((_, i) => i % 6 === 0).join("\n"));
