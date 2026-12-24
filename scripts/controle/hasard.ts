// Un joueur qui gagne exactement 50 % partout, 2000 fois : combien de « sûr » par hasard, et combien de vraies différences trouvées ?
//   deno run -A scripts/controle/hasard.ts
import { candidates } from "../../app/analyze/insights.ts";
import { winRate } from "../../app/analyze/stats.ts";
let s = 12345; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
const flat = (n: number, p = 0.5) => { let w = 0; for (let i = 0; i < n; i++) if (rnd() < p) w++; return winRate([...Array(w).fill({ outcome: "win" }), ...Array(n - w).fill({ outcome: "loss" })]); };
const none = { afterLosses: [], byIndex: [], overall: flat(0), ideal: null, warmup: null } as never, rules = ["zones", "tower", "rainmaker", "clams"];
const run = (per: number, real: number, T = 2000) => {
  let some = 0, wrong = 0, found = 0, sureN = 0;
  for (let t = 0; t < T; t++) {
    const h = { rules, rows: Array.from({ length: 25 }, (_, i) => ({ stageId: `${i}`, stageName: "", cells: rules.map((rule) => ({ rule, wr: flat(per, i < real ? 0.7 : 0.5) })) })) } as never;
    const enemies = Array.from({ length: 60 }, (_, i) => ({ weaponId: `${i}`, weaponName: "", wr: flat(per * 3) }));
    const sure = candidates({ heat: h, enemies, overall: { ...flat(0), rate: 0.5 }, fatigue: none, trial: null }).filter((x) => x.verdict !== "unsure");
    const bad = sure.filter((x) => x.kind !== "map" || Number(x.stageId) >= real);
    sureN += sure.length; wrong += bad.length; found += sure.length - bad.length; if (bad.length) some++;
  }
  console.log(`${per} matchs par case, ${real * 4} vraies bonnes cases : au moins un faux « sûr » dans ${(some / T * 100).toFixed(1)} % des cas ; ${(wrong / T).toFixed(2)} faux en moyenne${real ? ` ; ${(found / T / real / 4 * 100).toFixed(0)} % des vraies trouvées` : ""}`);
};
for (const per of [20, 30, 60]) run(per, 0);
for (const per of [30, 60, 120]) run(per, 3);
