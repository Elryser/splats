import { SPEECH } from "../app/micro/langs.ts";
import { understand, Understanding } from "../app/micro/understand.ts";
const T = JSON.parse(Deno.readTextFileSync("essai/noms/res.json")), D = JSON.parse(Deno.readTextFileSync("essai/noms/said-ko.json")), u = new Understanding(SPEECH.ko, D.said);
for (const set of [...new Set(T.map((x: { set: string }) => x.set))] as string[]) {
  const by: Record<string, number[]> = {}, bad: string[] = [];
  for (const x of T.filter((y: { set: string }) => y.set === set)) {
    const k = `${x.voice} ${x.called}`; (by[k] ??= [0, 0])[1]++;
    const h = x.heard.map((r: { text: string; result?: { word: string; conf: number }[] }) => understand(u, D[set].wake, { text: r.text, words: r.result ?? [] })), one = h.find((y: { said: unknown; nameConf: number | null }) => y.said && y.nameConf != null);
    if (one?.said.ask === x.ask) by[k][0]++; else bad.push(`   ${k} ${x.text} [${x.ask}] → ${x.heard.map((y: { text: string }) => y.text).join(" / ")}`);
  }
  console.log(`RESULTAT ${set} ${JSON.stringify(by)}`); console.log(bad.slice(0, 14).join("\n"));
}
for (const x of T) if (["splatsA", "splatsB", "coachA", "coachC"].includes(x.set)) console.log("DATA " + JSON.stringify([x.set, x.voice, x.called, x.ask, x.text, x.heard.map((h: { result?: { word: string; conf: number }[] }) => (h.result ?? []).map((w) => [w.word, Math.round(w.conf * 100)]))]));
