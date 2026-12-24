import fr from "/home/claude/splats/app/micro/lang/fr.json" with { type: "json" };
import { type Speech, understand, Understanding } from "/home/claude/splats/app/micro/understand.ts";
const D = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/ecoute/fr_said.json")), T = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/ecoute/" + (Deno.args[0] ?? "t3.json")));
const u = new Understanding({ say: {}, ...fr } as unknown as Speech, D.said);
let ok = 0, deaf = 0, bad = 0, unsure = 0; const wrong: string[] = [], byName: Record<string, [number, number]> = {}, byVoice: Record<string, [number, number]> = {};
for (const x of T) {
  const h = x.heard.map((r: { text: string; result?: { word: string; conf: number }[] }) => understand(u, D.wake, { text: r.text, words: r.result ?? [] })), one = h.find((y: { nameConf: number | null }) => y.nameConf != null), r = one ?? h[0];
  const good = !!one?.said && one.said.ask === x.ask && Object.entries(x.slots).every(([k, v]) => (one.said.slots as Record<string, unknown>)[k] === v);
  const n = x.said.split(" ")[0]; (byName[n] ??= [0, 0])[1]++; (byVoice[x.voice] ??= [0, 0])[1]++;
  if (good) { ok++; byName[n][0]++; byVoice[x.voice][0]++; if ((one.nameConf ?? 0) < 0.6 || one.conf < 0.6) unsure++; continue; }
  if (!one) deaf++; else bad++;
  wrong.push(`${x.voice.split("-").slice(-2).join("-")} « ${x.said} » [${x.ask}] → ${x.heard.map((y: { text: string }) => y.text).join(" / ")} → ${r ? `${r.said?.ask ?? "?"} ${r.score.toFixed(2)} nom ${r.nameConf?.toFixed(2)} conf ${r.conf.toFixed(2)}` : "rien"}`);
}
console.log(`${ok}/${T.length} comprises, ${deaf} sans le nom, ${bad} autre chose ; ${unsure} justes mais peu sûres`, byName, byVoice);
console.log(wrong.slice(0, Number(Deno.args[1] ?? 60)).join("\n"));
