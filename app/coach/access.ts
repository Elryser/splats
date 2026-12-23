// Playing without the sound (1.9.2), for deaf and hard-of-hearing players: what the voice says is written large, what is an
// alarm lights up the edge of the screen, and the phone vibrates. Everything is off until it is asked for.
export type AccessSettings = {
  /** Whatever SPLATS says is written on screen too. */
  captions: boolean;
  /** SPLATS may be heard: its voice and its sounds. */
  sound: boolean;
  /** A coloured light around the page for each alert. */
  flash: boolean;
  /** The phone vibrates with each alert and each sentence. */
  vibrate: boolean;
  /** The subtitles: large, very large, huge. */
  size: 1 | 2 | 3;
};
export const ACCESS_DEFAULT: AccessSettings = { captions: false, sound: true, flash: false, vibrate: false, size: 2 };

export function cleanAccess(v: unknown, cur: AccessSettings = ACCESS_DEFAULT): AccessSettings {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, bool = (k: "captions" | "sound" | "flash" | "vibrate") => (typeof x[k] === "boolean" ? x[k] as boolean : cur[k]);
  return { captions: bool("captions"), sound: bool("sound"), flash: bool("flash"), vibrate: bool("vibrate"), size: x.size === 1 || x.size === 2 || x.size === 3 ? x.size : cur.size };
}
