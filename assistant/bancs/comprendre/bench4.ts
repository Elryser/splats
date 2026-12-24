// le banc noté : seulement ce qui ne va pas. Arguments : [fichier entendu]
import fr from "/home/claude/splats/voice/lang/fr.json" with { type: "json" };
import type { Speech } from "/home/claude/splats/voice/understand.ts";
import { Mind, type Meant } from "/home/claude/splats/voice/mind.ts";
import { entriesOf } from "/home/claude/splats/voice/pages.ts";
const D = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/ecoute/fr_said.json")), l = fr as unknown as Speech, seen = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/seen_fr-FR.json"));
const m = new Mind(l, JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/names_fr.json")), "fr-FR"), ids: Record<string, string> = Object.fromEntries([...D.maps, ...D.weapons].map((x: { id: string; name: string }) => [x.id, x.name]));
m.learn(entriesOf(seen.filter((x: { page: string }) => !x.page.startsWith('week/day')), (n: string) => m.isName(n), m.topics));
const F = (f: Record<string, unknown>) => Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${ids[v as string] ?? v}`).join(" ");
export const show = (x: Meant | null) => !x ? "—" : x.kind === "ask" ? `ask ${x.said.ask} ${F({ ...x.said.slots, ...x.f })}` : x.kind === "figure" ? (x.frame.kind === "stat" ? `stat ${x.frame.metric} ${x.frame.agg ?? "-"}${x.frame.count ? " #" : ""}` : `rank ${x.frame.by} ${x.frame.order} ${x.frame.metric}`) + ` {${F(x.f)}}${x.or ? ` ou {${F(x.or)}}` : ""}` : x.kind === "go" ? `go ${JSON.stringify(x.order, (_, v) => ids[v as string] ?? v)}` : x.kind === "page" ? `page [${x.entry.page.split("/")[0]}|${x.entry.tab ?? ""}|${x.entry.title}${x.entry.label ? `|${x.entry.label}` : ""}] {${F(x.f)}}` : `more {${F(x.f)}}`;
const heard = (s: string) => s.toLowerCase().replace(/2000/g, "deux mille").replace(/3000/g, "trois mille").replace(/winrate/g, "win rate").replace(/\bko\b/g, "k o").replace(/xp/g, "x p").replace(/assists/g, "assist").replace(/scrims?/g, "scream").replace(/weekend/g, "week end").replace(/bazookarpe/g, "bazooka carpe");
const M: Record<string, string> = { kills: "kill", deaths: "death", assists: "assist", specials: "special", games: "game", wins: "win", losses: "loss", kolost: "koloss", winstreak: "winrun", lossstreak: "lossrun" };
const FACT: Record<string, RegExp> = Object.fromEntries(Object.entries({
  place: "Place théorique", setvalue: "Ce que vaut un set X", sets: "Ce que vaut un set|Chaque point est un set", lastxp: "ask xp .*when=lastseason|stat xp .*lastseason|Saisons passées", meta: "Méta de la semaine", rising: "Armes en hausse", first: "ask first|Top 1–100", firstweapon: "ask firstweapon|Meilleur joueur par arme", division: "ask division|\\|Division", rotation: "ask now", rotationat: "ask at", whenmap: "ask whenmap", fest: "ask fest", challenge: "ask challenge",
  ideal: "Durée de session idéale|Au fil de la session", pause: "Après une défaite", warmup: "Échauffement", afterloss: "stat wr .*after=2", lastsession: "ask last", sessions: "stat session|ask sessions", bestsession: "rank session|ask bestsession", daypart: "ask daypart|rank hour|stat wr .* ou ", dayrow: "ask dayrow", factors: "Facteurs de victoire", decisive: "Matchs décisifs", loss: "Comment tu perds", kotime: "Quand tu prends le KO", medals: "Médailles d'objectif|stat medal", share: "Ta part dans l'équipe", patch: "Par patch", retenir: "Ce qui compte en ce moment",
  comp: "Composition", crowns: "Couronnes du Top 500", build: "ask build|Tes builds avec", bestbuild: "ask bestbuild|Tes builds avec|rank build", peers: "Les autres .52 Gal de tes lobbys|ask peers", effects: "L'effet de chaque bonus", ability: "ask ability", trial: "\\|Essai", deathcause: "Ce qui te tue", toreview: "À revoir", marks: "Tes repères", teamsets: "Vos derniers sets|ask team|stat game .*mode=private", teambest: "Votre pool de maps|À jouer, à éviter", teamworst: "À jouer, à éviter", teamlast: "Vos derniers sets|ask lastscore .*private", teamkills: "ask teamkills|\\|Roster\\|", teamdeaths: "ask teamdeaths|\\|Roster\\|", teamopps: "team\\|Adversaires",
  prevmatch: "ask prev", lastplayed: "ask lastplayed", missed: "Matchs manqués|ask missed", replay: "do.replay|Code du replay", lastscore: "ask lastscore", lastfoes: "Adversaires|ask lastfoes", lastmedals: "Médailles\\]|stat medal last", lasttop: "ask lasttop|Face à face", level: "Niveau\\]", badges: "Badges", stars: "ask stars", rankmax: "Rang max", totalwins: "Total de victoires", totalpaint: "Points d'encrage|stat paint total", since: "Joue depuis|ask long", arsenal: "Arsenal Power", bestnine: "Best Nine", trophies: "Trophées", badgeleft: "ask badge|badges|Les plus proches", badgenext: "Les plus proches", achcount: "\\|Succès\\]", achlast: "Les derniers débloqués", mastery: "Maîtrise", rankgoal: "ask rank|Objectif de rang", seriesavg: "Points par règle", serieswon: "Historique des séries|\\[series", promos: "Séries de promotion|\\[series", seriespower: "Puissance d'arme Série", version: "ask version", update: "ask upd|do.update", synced: "ask synced", backup: "ask backup", news: "ask news",
}).map(([k, v]) => [k, new RegExp(v)]));
const ASKS: Record<string, string> = { "best map wr": "ask best", "best hour wr": "page [sessions||Tes meilleures heures]", "worst map wr": "ask worst", "best weapon wr": "ask arsenal", "best mate wr": "ask mate", "worst foe wr": "ask foe" };
const PAGE: Record<string, RegExp> = { "week/week": /week\//, "week/month": /week\/month/, "settings/discord": /settings\/share/, "team/pool": /pool de maps/, "xp/ranking": /xp\|mx.tabRanking/, "xp/top": /xp\|mx.tabTop500/, review: /analysis\/review/, match: /"do":"match"|page=last/, history: /"do":"history"/, "sessions/fatigue": /sessions#fatigue/, achievements: /achievements/, prep: /page=prep|"prep"|\[prep/ };
function good(want: string, s: string): boolean {
  const [k, ...r] = want.split(" "), rest = r.join(" ");
  if (/bilan/.test(s) && /Bilan/.test(s) || (/^stat game/.test(s) && /ask long/.test(want)) || (/ask synced/.test(s) && /stat games/.test(want)) || (/Série en cours/.test(s) && /ask set/.test(want)) || (/À travailler/.test(s) && /ask tip/.test(want))) return true;
  if (k === "stat") {
    if (s.startsWith("more") && /last=/.test(want)) return true;
    const mm = s.match(/^stat (\S+)/); if (!mm || mm[1] !== (M[r[0]] ?? r[0])) return false;
    for (const x of r.slice(1)) { if (!x.includes("=")) continue; const [a, b] = x.split("="); if (a === "rule" && !s.includes(`rule=${b}`)) return false; if (a === "mode" && !s.includes(`mode=${b}`)) return false; if (["weapon", "map", "foe", "ally"].includes(a) && !s.includes(`${a}=`)) return false; if (a === "period" && !s.includes("when=")) return false; if (a === "last" && !s.includes(`n=${b}`)) return false; }
    return true;
  }
  if (["best", "worst", "most"].includes(k)) { const w = want.replace(/ (rule|mode)=\S+/, ""); if (ASKS[w] && s.startsWith(ASKS[w])) return true; const by = { mate: "mate", opponent: "player" }[r[0]] ?? r[0]; return new RegExp(`^rank ${by} (${k === "most" ? "most|best" : k}) ${r[1] === "xp" ? "(wr|xp)" : M[r[1]] ?? r[1]}`).test(s); }
  if (k === "ask") return s.startsWith(`ask ${r[0]}`) || (r[0] === "last" && /"do":"match"/.test(s));
  const OWN: Record<string, string> = { setvalue: "setvalue", sets: "setvalue", factors: "factors", loss: "lossways", kotime: "kotime", patch: "patch", pause: "pausehelp", meta: "meta", rising: "meta", deathcause: "deathcause", toreview: "toreview", teambest: "teambest", teamworst: "teamworst", teamopps: "teamopps", teamsets: "teamsets", teamlast: "teamsets", lastmedals: "lastmedals", mastery: "mastered", stars: "stars", badgeleft: "stars", serieswon: "serieswon", promos: "promos", firstweapon: "firstweapon", first: "first", whenmap: "whenmap|when", place: "top", retenir: "coach", lastxp: "lastxp", comp: "", work: "coach" };
  if (k === "fact") return (FACT[r[0]]?.test(s) ?? false) || (!!OWN[r[0]] && new RegExp(`^ask (${OWN[r[0]]})`).test(s)) || (r[0] === "comp" && /ally=/.test(s)) || (r[0] === "afterloss" && /after=2/.test(s));
  if (k === "ask" && r[0] === "tip" && s.startsWith("ask coach")) return true;
  if (rest === "history" && s.includes('"page":"history"')) return true;
  if (k === "page") return (PAGE[rest] ?? new RegExp(rest.replace("/", "\\/"))).test(s);
  if (k === "where") return s.includes('"do":"where"');
  if (k === "define") return s.includes("ask define");
  if (k === "cmd") return s.startsWith("ask do.") || (s.startsWith("go ") && !s.includes('"open"'));
  return false;
}
let n = 0, ok = 0;
const one = (q: string, w: string, t: string, more = "") => { const r = m.mean(t), s = show(r); n++; if (good(w, s)) ok++; else console.log(`${q}  [${w}]${more}\n      ${r?.score.toFixed(2) ?? ""} ${s}`); };
if (Deno.args[0]) {
  const wake = [...D.wake].sort((a: string, b: string) => b.length - a.length);
  for (const x of JSON.parse(Deno.readTextFileSync(Deno.args[0]))) { let t = x.heard.map((h: { text: string }) => h.text).join(" "); for (const w of wake) if (t.startsWith(w + " ")) { t = t.slice(w.length + 1); break; } one(x.q, x.want, t, `  ← ${t}`); }
} else for (const [q, w] of Deno.readTextFileSync("/home/claude/scratch/voix/banc2.txt").split("\n").filter((x) => x && !x.startsWith("#")).map((x) => x.split(" | "))) one(q, w, heard(q));
console.log(`${ok}/${n}`);
