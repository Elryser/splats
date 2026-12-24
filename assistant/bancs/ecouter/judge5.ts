import { SPEECH } from "/home/claude/splats/app/micro/langs.ts";
import { understand, Understanding } from "/home/claude/splats/app/micro/understand.ts";
for (const lang of Deno.args[0].split(",")) {
  const D = JSON.parse(Deno.readTextFileSync(`noms/said-${lang}.json`)), T = JSON.parse(Deno.readTextFileSync(`noms/res-${lang}.json`)), u = new Understanding(SPEECH[lang as "fr"], D.said);
  for (const name of ["splats", "coach"]) {
    let ok = 0, n = 0; const bad: string[] = [];
    for (const x of T.filter((y: { name: string }) => y.name === name)) {
      n++;
      const h = x.heard.map((r: { text: string; result?: { word: string; conf: number }[] }) => understand(u, D[name].wake, { text: r.text, words: r.result ?? [] })), one = h.find((y: { said: unknown; nameConf: number | null }) => y.said && y.nameConf != null);
      if (one?.said.ask === x.ask) ok++;
      else bad.push(`   ${x.voice} « ${x.said} » [${x.ask}] → ${x.heard.map((y: { text: string }) => y.text).join(" / ")}`);
    }
    console.log(`${lang} ${name} : ${ok}/${n} = ${Math.round(ok / n * 100)} %`); if (Deno.args[1]) console.log(bad.slice(0, Number(Deno.args[1])).join("\n"));
  }
}
