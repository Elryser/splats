// parler à SPLATS par écrit, sur la démo : deno run -A dire.ts "question" "question"...   (ou un fichier, une question par ligne)
import { createApp } from "/home/claude/splats/app/app.ts";
import { startServer } from "/home/claude/splats/app/server/server.ts";
import { create } from "/home/claude/splats/voice/main.ts";
const app = await createApp({ dataDir: Deno.env.get("D") ?? "/tmp/demo3", demo: true });
if (!Deno.env.get("EN")) { const O = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/names.json")), lex = app.repo.lexicon.bind(app.repo); app.repo.lexicon = () => { const l = lex(); for (const [k, v] of Object.entries(O)) l.names.set(k, v as string);
  // la démo garde les noms anglais des maps et des bonus : traduits par leur nom anglais
  const en = new Map(Object.entries(O).filter(([k]) => /^(stage|power|special|sub)\|/.test(k) && k.endsWith("|en-US")).map(([k, v]) => [v, k.split("|")[1]]));
  const ids = new Set([...l.names.keys()].filter((k) => /^(stage|power)\|/.test(k)).map((k) => k.split("|").slice(0, 2).join("|")));
  for (const id of ids) { const n = [...["en-US", "en-GB", "fr-FR"]].map((x) => l.names.get(`${id}|${x}`)).find((x) => x && en.has(x)); if (n) for (const x of ["fr-FR","en-US","de-DE","es-ES","it-IT","nl-NL","ja-JP","ko-KR","ru-RU","zh-CN","zh-TW"]) { const v = O[`${id.split("|")[0]}|${en.get(n)}|${x}`]; if (v) l.names.set(`${id}|${x}`, v); } }
  const all = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/names_all.json"));
  for (const id of ids) { const n = ["en-US", "en-GB"].map((x) => l.names.get(`${id}|${x}`)).find((x) => x && all[`${id.split("|")[0]}|${x}`]); if (n) for (const [x, v] of Object.entries(all[`${id.split("|")[0]}|${n}`])) if (v && !(x === "fr-FR" && l.names.get(`${id}|${x}`))) l.names.set(`${id}|${x}`, v as string); }
  return l; }; }
const lang = Deno.env.get("L"); if (lang) await app.saveSettings({ lang: lang as never });
const server = await startServer({ app, basePort: Number(Deno.env.get("P") ?? 47655) } as never);
const orders: unknown[] = [];
const host = { app, link: { open() {}, configure() {} } as never, say(p: { text: string }[]) { console.log('  (voix) ' + p.map((x) => x.text).join(' ')); }, stop() {}, window: (o: unknown) => (orders.push(o), Deno.env.get("W") ? (setTimeout(() => brain.shown({ n: (o as { n: number }).n, ok: true, total: 3, items: ["Manta Maria", "x", "y"], name: "Manta Maria", what: "Tour" }), 5), true) : false), show: (p?: string) => orders.push({ show: p }), sleep() {}, dir: "/home/claude/splats/voice" };
const brain = create(host as never);
const t0 = performance.now(); 
const L0 = brain.learn(); Deno.writeTextFileSync("/tmp/phr.json", JSON.stringify(L0)); const wake = L0.wake;
// deno-lint-ignore no-explicit-any
await new Promise((r) => setTimeout(r, Number(Deno.env.get("WAIT") ?? 6000)));
const ex = (brain.state() as { asks?: Record<string, string[]> }).asks ?? {};
const qs = Deno.args[0] === "exemples" ? Object.values(ex).flat() : Deno.args[0]?.startsWith("/") ? Deno.readTextFileSync(Deno.args[0]).split("\n").filter((x) => x && !x.startsWith("#")).map((x) => x.split(" | ")[0]) : Deno.args;
for (const q of qs) {
  if (q.startsWith("~")) { // entendu, sans son nom ; "~~" : avec
    const named = q.startsWith("~~"), text = q.replace(/^~+ ?/, ""), said = (named ? `${wake[0]} ` : "") + text; console.log(`~ ${said}`);
    await brain.hear({ name: named, open: !named, talking: false, text: said, words: said.split(" ").map((word) => ({ word, conf: Number(Deno.env.get("C") ?? 1) })) } as never); continue;
  }
  const a = performance.now(), r = await brain.ask(q);
  console.log(`> ${q}\n  ${r.parts.map((p) => p.text).join(" ")}${orders.length ? `   ⟶ ${JSON.stringify(orders.splice(0))}` : ""}   (${Math.round(performance.now() - a)} ms${r.listen ? ", écoute" : ""})`);
}
void t0;
brain.close(); await server.close(); app.close(); Deno.exit(0);
