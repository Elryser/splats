// chaque tournure de chaque langue doit être comprise : dn run -A --config deno.json tours.ts [LANG] [n par tournure]
import { Mind } from "/home/claude/splats/voice/mind.ts";
import { speechOf, SPEECH } from "/home/claude/splats/voice/langs.ts";
import { list, simple, spoken, ways } from "/home/claude/splats/voice/understand.ts";
const ALL = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/names_all.json")) as Record<string, Record<string, string>>;
const W = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/names.json")) as Record<string, string>;
const only = Deno.args[0], per = Number(Deno.args[1] ?? 5);
const LANGS = { "fr-FR": "fr", "en-US": "en", "de-DE": "de", "es-ES": "es", "it-IT": "it", "nl-NL": "nl", "ru-RU": "ru", "ja-JP": "ja", "ko-KR": "ko", "zh-CN": "zh-CN", "zh-TW": "zh-TW" } as const;
for (const [lang, ui] of Object.entries(LANGS)) {
  if (only && only !== "all" && only !== lang) continue;
  const l = speechOf(lang as never);
  const maps = Object.entries(ALL).filter(([k]) => k.startsWith("stage|") && !/\?|Random|Bowl/.test(k)).map(([k, v]) => ({ id: k.slice(6), name: v[lang] }));
  const seen = new Set<string>(), weapons = Object.entries(W).filter(([k]) => k.startsWith("weapon|") && k.endsWith(`|${lang}`)).map(([k, name]) => ({ id: k.split("|")[1], name })).filter((x) => { try { const n = Number(atob(x.id).split("-")[1]); return n < 9000 && n % 10 === 0 && !!spoken(x.name) && x.name !== "-" && !seen.has(x.name) && !!seen.add(x.name); } catch { return false; } });
  const m = new Mind(l, { maps, weapons, met: weapons, abilities: [] }, lang as never);
  let rnd = 7; const r = (n: number) => (rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) % n, one = <T>(a: T[]) => a[r(a.length)];
  const L = SPEECH[ui] as unknown as { lists: Record<string, string>; turns: string[] };
  const of = (o: Record<string, string> = {}) => Object.values(o).flatMap((s) => list(s)).flatMap(ways);
  const V: Record<string, string[]> = { ...Object.fromEntries(Object.entries(L.lists ?? {}).map(([k, s]) => [k, s.split(" / ").map((x) => x.trim())])), map: maps.map((x) => spoken(x.name)), weapon: weapons.map((x) => m.called.weapon.find((w) => spoken(x.name).includes(w)) ?? spoken(x.name)), rule: of(l.rules as never), page: of(l.pages), mode: of(l.modes), term: of(l.terms), label: ["x"] };
  V.where = ["", ...V.rule.slice(0, 8).map((x) => (l.say["f.rule"] ?? "").replace("{v}", x)), ...V.map.slice(0, 6).map((x) => (l.say["f.map"] ?? "").replace("{v}", x)), ...V.weapon.slice(0, 6).map((x) => (l.say["f.weapon"] ?? "").replace("{v}", x))].map((x) => x.replace(/[、，]/g, ""));
  let n = 0, ok = 0; const bad: string[] = [];
  for (const t of L.turns ?? []) for (let i = 0; i < per; i++) {
    const w = one(ways(t)), q = w.replace(/\{(\w+)\}/g, (_, k) => one(V[k] ?? [""])).replace(/\s+/g, " ").trim(), x = m.mean(ui === "zh-TW" ? simple(q) : q); n++;
    const kind = x ? (x.kind === "ask" ? `ask:${x.said.ask}` : x.kind === "figure" ? `fig:${x.frame.kind}:${x.frame.metric}${x.frame.kind === "rank" ? `:${x.frame.by}:${x.frame.order}` : `:${x.frame.agg}`}` : x.kind === "go" ? `go:${x.order.do}` : x.kind) : "rien";
    const f = x && "f" in x ? JSON.stringify(x.f) : x?.kind === "go" && "f" in x.order ? JSON.stringify(x.order.f) : "";
    if (x && x.score >= 0.6) ok++; else bad.push(`${q}  →  ${kind} ${f} ${x?.score.toFixed(2)}`);
    if (Deno.env.get("V")) console.log(`${(x?.score ?? 0).toFixed(2)} ${q}  →  ${kind} ${f}`);
  }
  console.log(`${lang}: ${ok}/${n}`); if (!Deno.env.get("V")) for (const b of bad.slice(0, 25)) console.log("   ", b);
}
