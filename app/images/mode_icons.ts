// The recognisable in-game mode icons (X, Anarchy, Turf, Private, Challenge), downloaded once from the
// splatoon3.ink repository (pinned commit) into the local image cache. The UI falls back to its own glyphs.
import type { ImageCache } from "./cache.ts";

const BASE =
  "https://raw.githubusercontent.com/misenhower/splatoon3.ink/45f50c917b22f0b9a9b53b00e30356d4e2129847/src/assets/img/modes";
export const MODE_ICON_FILES = ["x", "bankara", "regular", "private", "event"] as const;

export function wantModeIcons(images: ImageCache): string[] {
  return MODE_ICON_FILES.map((f) => images.want(`${BASE}/${f}.svg`, `mode_icon/${f}.svg`)).filter((k): k is string =>
    !!k
  );
}
