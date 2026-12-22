// What the filter bar (views/filterbar.js, 1.4) offers for each mode, and the query it makes. Pure, so it is tested
// (tests/ui_filter_modes_test.ts).
const RANKED = ["zones", "tower", "rainmaker", "clams"];

export const MODE_GROUPS = ["x", "anarchy", "turf", "private", "all"];
const SUBS = {
  anarchy: [{ id: "anarchy_series", key: "fbar.series" }, { id: "anarchy_open", key: "fbar.open" }],
  turf: [{ id: "turf", key: "rulesShort.turf" }, { id: "fest", key: "modes.fest" }],
};
const RULES = { x: RANKED, anarchy: RANKED, private: [...RANKED, "turf"], all: RANKED };

/** The halves of a mode: Series or Open, Turf War or the Splatfest; none for the others. */
export const subsOf = (group) => SUBS[group] ?? [];

/** The rules worth choosing in a mode (none in Turf War, which has one). */
export const rulesOf = (group) => RULES[group] ?? [];

/** The state with only what its mode has: from Anarchy Series to Match X, "Series" goes and the rule stays. */
export function keepValid({ group, sub, rule }) {
  const g = MODE_GROUPS.includes(group) ? group : "all";
  return { group: g, sub: subsOf(g).some((s) => s.id === sub) ? sub : null, rule: rulesOf(g).includes(rule) ? rule : null };
}

/** The API query of a state: `group` for the mode, `modes` for one half of it (it wins), `rules` for one rule. */
export function filterQuery(state, { rule: withRule = true } = {}) {
  const { group, sub, rule } = keepValid(state);
  return [group === "all" ? null : `group=${group}`, sub ? `modes=${sub}` : null, rule && withRule ? `rules=${rule}` : null].filter(Boolean).join("&");
}
