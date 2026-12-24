// le banc entendu, à travers l'oreille (nom, sûreté) puis la compréhension
import fr from "/home/claude/splats/voice/lang/fr.json" with { type: "json" };
import { callings, isForIt } from "/home/claude/splats/voice/ear.ts";
import { wakeWords } from "/home/claude/splats/voice/understand.ts";
import { Mind } from "/home/claude/splats/voice/mind.ts";
import { entriesOf } from "/home/claude/splats/voice/pages.ts";
const src = Deno.readTextFileSync("/home/claude/scratch/voix/bench3.ts");
// réutilise les règles de bench3
const tmp = src.replace(/let n = 0, ok = 0;[\s\S]*$/, "export { good, m };\n"); Deno.writeTextFileSync("/tmp/rules3.ts", tmp);
const { good, m, show } = await import("/tmp/rules3.ts");
void [Mind, entriesOf];
const names = wakeWords(fr as never, "splats"), H = JSON.parse(Deno.readTextFileSync(Deno.args[0]));
const count: Record<string, number> = {}, bad: string[] = [];
for (const x of H) {
  const words = x.heard.flatMap((h: { words: [string, number][] }) => h.words.map(([word, conf]) => ({ word, conf }))), h = { text: words.map((w: { word: string }) => w.word).join(" "), words };
  let best = null as null | { c: ReturnType<typeof callings>[number]; r: unknown; s: number };
  for (const c of callings(names, h)) { const r = c.rest ? m.mean(c.rest) : null, s = r?.score ?? 0; if (!best || (c.first && !best.c.first) || (c.first === best.c.first && s > best.s)) best = { c, r, s }; }
  const v = !best!.c.named ? "sans nom" : isForIt(best!.c, best!.s, m.opens(best!.c.rest)), o = v === "yes" ? (good(x.want, show(best!.r)) ? "juste" : "faux") : v === "lost" ? "pas compris" : v === "no" ? "silence" : v;
  count[o] = (count[o] ?? 0) + 1;
  if (o !== "juste") bad.push(`${o} · ${x.q} [${x.want}]\n    ← ${h.text}\n    ${best!.s.toFixed(2)} ${show(best!.r)}`);
}
console.log(count, H.length); Deno.writeTextFileSync("/tmp/bad5.txt", bad.join("\n"));
