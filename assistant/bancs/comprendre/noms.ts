// les vrais noms du jeu, toutes langues, dans names.json (kind|key|lang → nom)
import { datamineNames } from "/home/claude/splats/app/lexicon/datamine.ts";
import { DATAMINE_FILES } from "/home/claude/splats/app/lang.ts";
const REPO = "https://raw.githubusercontent.com/Leanny/splat3/main/data";
const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return await r.json(); };
const v = Deno.args[0] ?? "1200", out: Record<string, string> = {}, T = await Promise.all(["Main", "Sub", "Special"].map((x) => get(`${REPO}/mush/${v}/WeaponInfo${x}.json`)));
for (const lang of ["fr-FR", "en-US", "de-DE", "es-ES", "it-IT", "nl-NL", "ja-JP", "ko-KR", "ru-RU", "zh-CN", "zh-TW"]) {
  const text = await get(`${REPO}/language/${(DATAMINE_FILES as Record<string, string>)[lang]}.json`);
  for (const n of await datamineNames(text, { main: T[0], sub: T[1], special: T[2] })) out[`${n.kind}|${n.key}|${lang}`] = n.name;
}
Deno.writeTextFileSync("/home/claude/scratch/voix/names.json", JSON.stringify(out)); console.log(Object.keys(out).length);
