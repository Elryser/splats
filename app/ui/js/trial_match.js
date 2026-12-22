// Which matches a trial marks (1.5), the same rule as the engine's (analyze/trials.ts). Pure
// (tests/ui_trial_match_test.ts).
const MODES = { x: ["x"], anarchy: ["anarchy_open", "anarchy_series"], turf: ["turf", "fest"], private: ["private"] };

export const trialMarks = (t, m) =>
  (!t.group || !!MODES[t.group]?.includes(m.mode)) && (!t.weaponId || m.weaponId === t.weaponId) && m.playedAt >= t.from && (!t.to || m.playedAt < t.to);

/** The trials a list of matches took part in, with how many of them. */
export const trialsIn = (trials, matches) => trials.map((x) => ({ id: x.id, name: x.name, n: matches.filter((m) => trialMarks(x, m)).length })).filter((x) => x.n);
