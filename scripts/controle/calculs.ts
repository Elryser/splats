// Les matchs de la démo dans un dossier à part, et ce que SPLATS en calcule (out.json) : calculs.py refait la même chose sans lui.
//   deno run -A scripts/controle/calculs.ts DOSSIER && python3 scripts/controle/calculs.py DOSSIER   (pip install scipy scikit-learn)
import { createApp } from "../../app/app.ts";
import { formScores } from "../../app/analyze/form.ts";
import { winFactors } from "../../app/analyze/factors.ts";
import { winRate } from "../../app/analyze/stats.ts";
import { heatmapOf } from "../../app/analyze/heatmap.ts";
const dir = Deno.args[0];
const app = await createApp({ dataDir: dir, demo: true, startTimers: false }); await app.sync!.runOnce();
const id = app.accountId!, rows = app.repo.allMatches({ accountId: id });
const heat = heatmapOf(rows);
const f = winFactors(app.repo.teamRows({ accountId: id }));
Deno.writeTextFileSync(`${dir}/out.json`, JSON.stringify({ n: rows.length, form: Object.fromEntries(formScores(rows)), factors: f, heat, all: winRate(rows) }));
app.close();
