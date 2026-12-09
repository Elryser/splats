// Puts names in the app language and local image URLs into what the API sends.
import type { Localizer } from "../lexicon/localize.ts";
import type { AppLang } from "../lang.ts";
import type { GearPiece, MatchRow, Nameplate, NormalizedMatch, NormalizedPlayer } from "../types.ts";

const img = (key: string | null | undefined) => (key ? `/img/${key}` : null);

export function nameplateUrls(np: Nameplate | null) {
  return np ? { bg: img(np.bg), text: np.text, badges: np.badges.map(img) } : null;
}

export function localizeRow<T extends MatchRow>(r: T, loc: Localizer) {
  return {
    ...r,
    stageName: loc.name("stage", r.stageId, r.stageName),
    weaponName: loc.name("weapon", r.weaponId, r.weaponName),
    stageImg: loc.img("stage", r.stageId),
    weaponImg: loc.img("weapon", r.weaponId),
    medals: loc.medals(r.awards),
  };
}

function gear(g: GearPiece, loc: Localizer) {
  const power = (p: GearPiece["main"]) => ({ ...p, name: loc.name("power", p.key, p.name), img: loc.img("power", p.key) });
  return {
    ...g,
    name: loc.name("gear", g.key, g.name),
    img: loc.img("gear", g.key),
    brand: g.brandId ? loc.name("brand", g.brandId, "") : "",
    main: power(g.main),
    subs: g.subs.map(power),
  };
}

export function localizePlayer(p: NormalizedPlayer, loc: Localizer, from?: AppLang | null) {
  return {
    ...p,
    byname: loc.title(p.byname, from),
    weaponName: loc.name("weapon", p.weaponId, p.weaponName),
    weaponImg: loc.img("weapon", p.weaponId),
    subName: loc.name("sub", p.subId, p.subName),
    subImg: loc.img("sub", p.subId),
    specialName: loc.name("special", p.specialId, p.specialName ?? ""),
    specialImg: loc.img("special", p.specialId),
    gear: { head: gear(p.gear.head, loc), clothes: gear(p.gear.clothes, loc), shoes: gear(p.gear.shoes, loc) },
    nameplate: nameplateUrls(p.nameplate),
  };
}

type LocalizedPlayer = ReturnType<typeof localizePlayer>;

export function localizeMatch<T extends NormalizedMatch>(
  m: T,
  loc: Localizer,
): Omit<T, "players" | "self" | "awards"> & {
  players: LocalizedPlayer[];
  self: LocalizedPlayer;
  stageImg: string | null;
  awards: ReturnType<Localizer["awardList"]>;
} {
  const players = m.players.map((p) => localizePlayer(p, loc, m.lang));
  return {
    ...m,
    stageName: loc.name("stage", m.stageId, m.stageName),
    stageImg: loc.img("stage", m.stageId),
    awards: loc.awardList(m.awards, m.rule),
    players,
    self: players.find((p) => p.isSelf)!,
  };
}
