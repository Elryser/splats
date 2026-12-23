import { SPEECH } from "../app/micro/langs.ts";
import { understand, Understanding } from "../app/micro/understand.ts";
const T = JSON.parse(Deno.readTextFileSync("essai/noms/res.json"));
for (const lang of [...new Set(T.map((x: { lang: string }) => x.lang))] as string[]) {
  const D = JSON.parse(Deno.readTextFileSync(`essai/noms/said-${lang}.json`)), u = new Understanding(SPEECH[lang as "fr"], D.said);
  for (const name of ["splats", "coach"]) {
    let ok = 0, n = 0; const bad: string[] = [], by: Record<string, number[]> = {};
    for (const x of T.filter((y: { name: string; lang: string }) => y.name === name && y.lang === lang)) {
      n++; by[x.voice] ??= [0, 0]; by[x.voice][1]++;
      const h = x.heard.map((r: { text: string; result?: { word: string; conf: number }[] }) => understand(u, D[name].wake, { text: r.text, words: r.result ?? [] })), one = h.find((y: { said: unknown; nameConf: number | null }) => y.said && y.nameConf != null);
      if (one?.said.ask === x.ask) (ok++, by[x.voice][0]++);
      else bad.push(`   ${x.voice} « ${x.said} » [${x.ask}] → ${x.heard.map((y: { text: string }) => y.text).join(" / ")}`);
    }
    console.log(`RESULTAT ${lang} ${name} : ${ok}/${n} = ${Math.round(ok / Math.max(1, n) * 100)} % ${JSON.stringify(by)}`); console.log(bad.slice(0, 16).join("\n"));
  }
}
