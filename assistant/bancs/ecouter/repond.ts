import { createApp } from "/home/claude/splats/app/app.ts";
import { answer } from "/home/claude/splats/app/micro/answers.ts";
import { varied } from "/home/claude/splats/app/coach/voice.ts";
import { Localizer } from "/home/claude/splats/app/lexicon/localize.ts";
const lang = Deno.args[0] ?? "fr", loc = Deno.args[1] ?? "fr-FR";
const l = JSON.parse(Deno.readTextFileSync(`/home/claude/splats/app/micro/lang/${lang}.json`));
const dir = "/tmp/repond"; await Deno.remove(dir, { recursive: true }).catch(() => {});
const app = await createApp({ demo: true, dataDir: dir, startTimers: false });
await app.saveSettings({ lang: loc as never });
await app.sync!.syncNow?.(); await app.schedules.refresh(); 
const id = app.accountId!, rows = app.repo.allMatches({ accountId: id }), names = new Localizer(app.repo.lexicon(), app.settings().lang);
const lastAt = Math.max(...rows.map((r) => Date.parse(r.playedAt))), pick = varied();
console.log(rows.length, "matchs");
const only = Deno.args[2]?.split(",");
for (const [when, now] of [["en session", new Date(lastAt + 6 * 60_000)], ["plus tard", new Date(lastAt + 5 * 3600_000)]] as [string, Date][]) {
  console.log(`\n=== ${when} (${now.toISOString()})`);
  for (const ask of Object.keys(l.ask)) {
    if (only && !only.includes(ask)) continue;
    const slots = ask === "map" ? { map: rows[5].stageId, rule: rows[5].rule } : ask === "with" ? { weapon: rows.at(-1)!.weaponId } : ask === "when" ? { rule: "clams" } : ask === "open" ? { page: "last" } : {};
    for (const nth of ["more", "yes", "no"].includes(ask) ? [] : [0, 1]) {
      try {
        const r = await answer({ ask, slots, text: "" } as never, { app, id, now, pick, l, nth, paused: false });
        console.log(`${(nth ? "  + autre" : ask).padEnd(11)} ${r.parts.map((p) => `[${p.mood}] ${p.text}`).join(" ")}${r.ask ? `  → attend oui/non (${r.ask})` : ""}${r.act ? `  → ${JSON.stringify(r.act)}` : ""}`);
      } catch (e) { console.log(ask, "ERREUR", (e as Error).stack?.split("\n").slice(0, 3).join(" ")); }
      if (when !== "en session") break;
    }
  }
}
void names; app.close(); Deno.exit(0);
