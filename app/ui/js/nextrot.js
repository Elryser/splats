// 1.3.18: the "Next" block beside the home's mode cards: the next rotation of the chosen mode, never the one being
// played (Anarchy: Series then Open).
/** @type {Record<string, string[]>} */
const MODES = { x: ["x"], turf: ["turf"], anarchy: ["anarchy_series", "anarchy_open"] };

/**
 * @template {{ mode: string, start: string }} T
 * @param {T[]} slots @param {string} group @param {number} [now]
 * @returns {T[]}
 */
export function nextRotations(slots, group, now = Date.now()) {
  return (MODES[group] ?? [])
    .map((mode) => slots.filter((s) => s.mode === mode && Date.parse(s.start) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0])
    .filter(Boolean);
}
