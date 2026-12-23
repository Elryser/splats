// The demo's badges (1.9.1): a table as large as the game's, and a few sentences written for the demo. The real app
// downloads both with the names of the weapons (app/lexicon/datamine.ts).
type Row = [id: number, cat: string, a: number, b: number, name: string];

/** `weapons`: the demo's weapon numbers; the others only make up the count. */
export function demoBadgeTable(weapons: number[]): Row[] {
  const out: Row[] = [], add = (id: number, cat: string, a: number, b: number, name = `${cat}_Lv${String(id % 10).padStart(2, "0")}`) => out.push([id, cat, a, b, name]);
  const all = [...weapons, ...Array.from({ length: Math.max(0, 174 - weapons.length) }, (_, i) => 9000 + i)];
  for (const w of all) for (let s = 4; s <= 10; s++) add(1_000_000 + w * 10 + s - 4, "WeaponLevel", w, s, `WeaponLevel_${w}_Lv0${s - 4}`);
  const steps = (id: number, cat: string, l: number[]) => l.forEach((a, i) => add(id + i, cat, a, 0));
  const fill = (id: number, cat: string, n: number) => Array.from({ length: n }, (_, i) => add(id + i, cat, 0, i));
  steps(2_900_000, "VariousWeaponLevel", [10, 25, 50]);
  steps(4_100_800, "PlayerRank", [30, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 999]);
  [50000, 30000, 10000, 5000, 3000, 1000, 500, 10].forEach((n, i) => add(3_101_301 + i * 10, "XRank_Revised", 0, n, `XRank_Revised_Atlantic_Lv0${i}`));
  fill(2_000_000, "WinCount_WeaponSp", 57), fill(3_000_000, "WinCount", 11), fill(3_100_000, "Udemae", 3), fill(3_100_200, "ChallengeWinStreak", 3), fill(3_101_500, "EventMatch", 3);
  fill(3_001_000, "WinCount_Tcl", 4), fill(3_003_000, "Fest10xBattle", 6), fill(3_103_001, "FestRankMax", 1), fill(5_200_000, "CoopRareEnemyKillNum", 33), fill(5_000_000, "CoopGrade_Normal", 28), fill(5_210_000, "CoopBossKillNum", 9);
  fill(6_000_000, "Mission", 5), fill(6_100_200, "TipColorComplete_Sdodr", 18), fill(7_000_000, "NawaBattlerRank", 13), fill(8_000_000, "HammerHostTournament", 3), fill(4_000_000, "GearTotalRarity", 36), fill(4_100_000, "SpendShop", 20);
  return out;
}

/** The ones the demo player has: about two hundred, spread over the families. */
export function demoOwned(table: Row[], stars: Map<number, number>): number[] {
  const part: Record<string, number> = { WinCount_WeaponSp: 0.55, WinCount: 0.7, Udemae: 1, WinCount_Tcl: 0.5, Fest10xBattle: 0.5, CoopRareEnemyKillNum: 0.4, CoopGrade_Normal: 0.3, CoopBossKillNum: 0.4, Mission: 0.8, TipColorComplete_Sdodr: 0.2, NawaBattlerRank: 0.3, GearTotalRarity: 0.25, SpendShop: 0.4 };
  const seen = new Map<string, number>(), size = new Map<string, number>();
  for (const [, cat] of table) size.set(cat, (size.get(cat) ?? 0) + 1);
  return table.filter(([, cat, a, b]) => {
    const i = seen.get(cat) ?? 0;
    seen.set(cat, i + 1);
    if (cat === "WeaponLevel") return a >= 9000 ? (a * 7) % 11 < 2 && b === 4 : b <= (stars.get(a) ?? 0);
    if (cat === "PlayerRank") return a <= 600;
    if (cat === "VariousWeaponLevel") return a <= 10;
    if (cat === "XRank_Revised") return b >= 5000;
    return i < Math.round((part[cat] ?? 0) * size.get(cat)!);
  }).map(([id]) => id);
}

/** Sentences of the demo: the game's own ones are never shipped with SPLATS. */
export function demoBadgeText(table: Row[], fr: boolean): Record<string, string> {
  const say: Record<string, (i: number) => string> = {
    WinCount_WeaponSp: (i) => (fr ? `Spécial ${Math.floor(i / 3) + 1} : ${[30, 180, 1200][i % 3]} victoires` : `Special ${Math.floor(i / 3) + 1}: ${[30, 180, 1200][i % 3]} wins`),
    WinCount: (i) => (fr ? `Victoires dans un mode, palier ${i + 1}` : `Wins in one mode, step ${i + 1}`),
    CoopRareEnemyKillNum: (i) => (fr ? `Salmonoïde n° ${Math.floor(i / 3) + 1} : ${[100, 1000, 10000][i % 3]} vaincus` : `Boss ${Math.floor(i / 3) + 1}: ${[100, 1000, 10000][i % 3]} defeated`),
    CoopGrade_Normal: (i) => (fr ? `Zone n° ${Math.floor(i / 4) + 1} : rang ${[200, 400, 600, 999][i % 4]}` : `Station ${Math.floor(i / 4) + 1}: rank ${[200, 400, 600, 999][i % 4]}`),
  }, seen = new Map<string, number>(), out: Record<string, string> = {};
  for (const [id, cat] of table) {
    const i = seen.get(cat) ?? 0;
    seen.set(cat, i + 1);
    if (cat === "WeaponLevel") continue;
    out[id] = say[cat]?.(i) ?? (fr ? `Badge d'exemple n° ${id % 1000}` : `Sample badge ${id % 1000}`);
  }
  return out;
}
