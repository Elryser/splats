// Names and images found in one SplatNet match, keyed by ids that do not change with the language:
// SplatNet ids for stages and weapons, and the SHA-256 in the image file name for abilities, gear and brands
// (SplatNet names its images after the SHA-256 of the internal name, e.g. sha256("MainInk_Save")).
import type { VsInfo } from "../collect/source.ts";
import { GAME_RULES } from "../types.ts";

/** "stageL": the large picture of a map, from the rotations. "rule": the one the game got after this version, under "other". */
export type LexKind = "stage" | "stageL" | "weapon" | "sub" | "special" | "power" | "gear" | "brand" | "badge" | "plate" | "rule";
export type LexName = { kind: LexKind; key: string; name: string };
export type LexImage = { kind: LexKind; key: string; url: string };

// deno-lint-ignore no-explicit-any
type Any = any;

export function imageHash(url: string): string | null {
  return /\/([0-9a-f]{64})(?:_\d+)?\.(?:png|jpe?g|webp)(?:\?|$)/.exec(url)?.[1] ?? null;
}

function urlOf(img: Any): string | null {
  if (typeof img === "string") return img;
  if (img && typeof img.url === "string") return img.url;
  return null;
}

export function extractLexicon(info: VsInfo): { names: LexName[]; images: LexImage[] } {
  const names: LexName[] = [];
  const images: LexImage[] = [];
  const add = (kind: LexKind, key: string | null | undefined, name: unknown, img: Any) => {
    if (!key) return;
    if (typeof name === "string" && name) names.push({ kind, key, name });
    const url = urlOf(img);
    if (url) images.push({ kind, key, url });
  };
  const d: Any = (info as Any).detail ?? {};
  add("stage", d.vsStage?.id, d.vsStage?.name, d.vsStage?.image);
  if (d.vsRule?.rule && !GAME_RULES[d.vsRule.rule]) add("rule", "other", d.vsRule.name, null);

  const teams: Any[] = [d.myTeam, ...(d.otherTeams ?? [])].filter(Boolean);
  const players: Any[] = teams.flatMap((t) => t.players ?? []);
  if (d.player) players.push(d.player);
  for (const p of players) {
    const w = p.weapon;
    if (w) {
      add("weapon", w.id, w.name, w.image2dThumbnail ?? w.image2d ?? w.image);
      add("sub", w.subWeapon?.id, w.subWeapon?.name, w.subWeapon?.image);
      add("special", w.specialWeapon?.id, w.specialWeapon?.name, w.specialWeapon?.image);
    }
    for (const g of [p.headGear, p.clothingGear, p.shoesGear]) {
      if (!g) continue;
      const gearUrl = urlOf(g.originalImage) ?? urlOf(g.thumbnailImage) ?? urlOf(g.image);
      add("gear", gearUrl ? imageHash(gearUrl) : null, g.name, g.thumbnailImage ?? g.image ?? g.originalImage);
      const bUrl = urlOf(g.brand?.image);
      add("brand", bUrl ? imageHash(bUrl) : null, g.brand?.name, g.brand?.image);
      for (const pw of [g.primaryGearPower, ...(g.additionalGearPowers ?? [])]) {
        const u = urlOf(pw?.image);
        add("power", u ? imageHash(u) : null, pw?.name, pw?.image);
      }
    }
    const np = p.nameplate;
    if (np) {
      add("plate", np.background?.id, null, np.background?.image);
      for (const b of np.badges ?? []) if (b) add("badge", b.id, null, b.image);
    }
  }
  return { names: dedupe(names, (n) => `${n.kind}|${n.key}`), images: dedupe(images, (i) => `${i.kind}|${i.key}`) };
}

function dedupe<T>(xs: T[], key: (x: T) => string): T[] {
  const seen = new Map<string, T>();
  for (const x of xs) if (!seen.has(key(x))) seen.set(key(x), x);
  return [...seen.values()];
}
