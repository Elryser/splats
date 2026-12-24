import { SPEECH } from "/home/claude/splats/app/micro/langs.ts";
import { phrases, sentences, wakeWords } from "/home/claude/splats/app/micro/understand.ts";
const N: Record<string, string> = { fr: "EUfr", en: "EUen", de: "EUde", it: "EUit", ru: "EUru", es: "EUes", nl: "EUnl", ja: "JPja", ko: "KRko", "zh-CN": "CNzh" };
for (const lang of Object.keys(N)) {
  const raw = JSON.parse(Deno.readTextFileSync(`/home/claude/scratch/ecoute/noms/${N[lang]}.json`)), st = raw["CommonMsg/VS/VSStageName"], wp = raw["CommonMsg/Weapon/WeaponName_Main"];
  const maps = Object.entries(st).filter(([k]) => !/Unknown|^Random|^Tutorial/.test(k)).map(([id, name]) => ({ id, name: String(name) }));
  const weapons = ["Shooter_Gravity_00", "Shooter_Heavy_00", "Shooter_Normal_00", "Roller_Normal_00", "Blaster_Middle_00", "Charger_Normal_00", "Maneuver_Dual_00", "Shooter_Blaze_00", "Slosher_Strong_00"].filter((k) => wp[k]).map((id) => ({ id, name: String(wp[id]) }));
  const l = SPEECH[lang as "fr"], s = sentences(l, maps, weapons), out: Record<string, unknown> = { said: s, maps, weapons };
  for (const name of ["splats", "coach"]) out[name] = { phrases: phrases(l, name, s), wake: wakeWords(l, name) };
  Deno.writeTextFileSync(`/home/claude/scratch/ecoute/noms/said-${lang}.json`, JSON.stringify(out));
  console.log(lang, maps.length, "maps,", s.length, "phrases,", (out.splats as { phrases: string[] }).phrases.length, "données à Vosk");
}
