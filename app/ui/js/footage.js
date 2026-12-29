// Which recording shows which moment of a match (1.9.5): the player's own, those of the others, and the few seconds OBS saved at each
// splat or death. A recording knows its match second by second; nothing here opens a file.

/** @param {any} d what /api/film/<match> gives @param {{ me: number | null, name?: (who: number | "top") => string }} o */
export function footage(d, { me, name }) {
  const rows = [...(d.video?.plays ? [{ who: me, id: d.video.id, start: d.video.at, segs: d.video.segs }] : []), ...(d.views ?? [])];
  // A moment OBS saved holds a few seconds: it only serves the moments it shows.
  const all = rows.map((v) => ({ who: v.who, short: !!v.clip, clip: { short: !!v.clip, id: v.id, start: v.start ?? 0, segs: v.segs, len: d.duration, name: rows.length > 1 ? name?.(v.who) ?? null : null } }));
  const holds = (v, s) => !v.clip.segs || v.clip.segs.some(([a, b, m]) => s >= m && s <= m + b - a);
  /** The recording for a time of the match: the one being watched when it shows it, else one that does. A replay seldom holds the whole
   * match, and is opened all the same; a few seconds saved by OBS are not. @param {number} s @param {any} [now] */
  function at(s, now = null) {
    const v = now && holds(now, s) ? now : all.find((x) => !x.short && holds(x, s)) ?? all.find((x) => holds(x, s));
    return v ? v.clip : now && !now.short ? now.clip : null;
  }
  return {
    all, long: all.filter((v) => !v.short), at,
    /** A part of the match as the recordings have it, cut to what a short one holds; null when none shows it.
     * @param {any} p @param {{ now?: any, marks?: any[] }} [o] */
    part(p, { now = null, marks = [] } = {}) {
      const clip = at(p.from, now) ?? at((p.from + p.to) / 2, now) ?? at(p.to, now);
      if (!clip) return null;
      const [a, b, m] = clip.short ? clip.segs[0] : [0, 1e6, -1e3], from = Math.max(p.from, m), to = Math.min(p.to, m + b - a - 0.1);
      return to - from >= 1 ? { ...p, from, to, clip: { ...clip, marks } } : null;
    },
  };
}
