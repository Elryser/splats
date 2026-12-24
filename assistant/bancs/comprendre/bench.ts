// le banc : ce que la lecture par morceaux comprend de chaque question (texte juste, ou ce que Vosk a entendu)
import fr from "/home/claude/splats/voice/lang/fr.json" with { type: "json" };
import { list, sentences, type Speech, understand, Understanding, wakeWords } from "/home/claude/splats/voice/understand.ts";
import { Tagger } from "/home/claude/splats/voice/words.ts";
import { Reader, type Reading } from "/home/claude/splats/voice/meaning.ts";
const D = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/ecoute/fr_said.json")), l = fr as unknown as Speech;
const tagger = new Tagger(l, D.maps, D.weapons), rd = new Reader(tagger, l), u = new Understanding(l, sentences(l, D.maps, D.weapons));
const ids: Record<string, string> = Object.fromEntries([...D.maps, ...D.weapons].map((x: { id: string; name: string }) => [x.id, x.name]));
const show = (r: Reading) => {
  const F = (f: Record<string, unknown>) => Object.entries(f).map(([k, v]) => `${k}=${ids[v as string] ?? v}`).join(" ");
  const x = r.frame; return `${x ? (x.kind === "stat" ? `stat ${x.metric} ${x.agg ?? "-"}${x.count ? " combien" : ""}` : `rank ${x.by} ${x.order} ${x.metric}`) : "—"} {${F(r.f)}}${r.or ? ` ou {${F(r.or)}}` : ""} ${r.score.toFixed(2)}`;
};
const L = Deno.readTextFileSync("/home/claude/scratch/voix/banc.txt").split("\n").filter((x) => x && !x.startsWith("#")).map((x) => x.split(" | "));
for (const [q, w] of L) { const r = rd.read(q.toLowerCase().replace(/[0-9]+/g, (n) => ({ "2000": "deux mille", "3000": "trois mille" }[n] ?? n))), s = u.find(q.toLowerCase()); console.log(`${q}  [${w}]\n      ${show(r)}   « ${r.bare.join(" ")} »   | phrase : ${s?.said.ask} ${s?.score.toFixed(2)}`); }
