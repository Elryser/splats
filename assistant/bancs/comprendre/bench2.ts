// le banc complet : ce que SPLATS comprend de chaque question. Argument : un fichier de ce que Vosk a entendu (sinon le texte)
import fr from "/home/claude/splats/voice/lang/fr.json" with { type: "json" };
import type { Speech } from "/home/claude/splats/voice/understand.ts";
import { Mind, type Meant } from "/home/claude/splats/voice/mind.ts";
import { entriesOf } from "/home/claude/splats/voice/pages.ts";
const D = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/ecoute/fr_said.json")), l = fr as unknown as Speech, seen = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/seen_fr-FR.json"));
const m = new Mind(l, D.maps, D.weapons), ids: Record<string, string> = Object.fromEntries([...D.maps, ...D.weapons].map((x: { id: string; name: string }) => [x.id, x.name]));
const names = new Set(seen.flatMap((s: { blocks: { title: string }[] }) => s.blocks.map((b) => b.title)));
m.learn(entriesOf(seen, () => false, m.topics)); 
const F = (f: Record<string, unknown>) => Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${ids[v as string] ?? v}`).join(" ");
export const show = (x: Meant | null) => !x ? "—" : x.kind === "ask" ? `ask ${x.said.ask} ${F(x.said.slots)}` : x.kind === "figure" ? (x.frame.kind === "stat" ? `stat ${x.frame.metric} ${x.frame.agg ?? "-"}${x.frame.count ? " #" : ""}` : `rank ${x.frame.by} ${x.frame.order} ${x.frame.metric}`) + ` {${F(x.f)}}${x.or ? ` ou {${F(x.or)}}` : ""}` : x.kind === "go" ? `go ${JSON.stringify(x.order, (_, v) => ids[v as string] ?? v)}` : x.kind === "page" ? `page [${x.entry.page}|${x.entry.tab ?? ""}|${x.entry.title}${x.entry.label ? `|${x.entry.label}` : ""}] {${F(x.f)}}` : `more {${F(x.f)}}`;
const heard = (s: string) => s.toLowerCase().replace(/2000/g, "deux mille").replace(/3000/g, "trois mille").replace(/winrate/g, "win rate").replace(/\bko\b/g, "k o").replace(/xp/g, "x p").replace(/assists/g, "assist").replace(/scrims?/g, "scream").replace(/weekend/g, "week end").replace(/bazookarpe/g, "bazooka carpe");
if (Deno.args[0]) {
  const wake = [...D.wake].sort((a: string, b: string) => b.length - a.length);
  for (const x of JSON.parse(Deno.readTextFileSync(Deno.args[0]))) { let t = x.heard.map((h: { text: string }) => h.text).join(" "); for (const w of wake) if (t.startsWith(w + " ")) { t = t.slice(w.length + 1); break; } const r = m.mean(t); console.log(`${x.q} [${x.want}]\n   ← ${t}\n   ${r?.score.toFixed(2) ?? ""} ${show(r)}`); }
} else for (const [q, w] of Deno.readTextFileSync("/home/claude/scratch/voix/banc.txt").split("\n").filter((x) => x && !x.startsWith("#")).map((x) => x.split(" | "))) { const r = m.mean(heard(q)); console.log(`${q}  [${w}]\n      ${r?.score.toFixed(2) ?? ""} ${show(r)}`); }
