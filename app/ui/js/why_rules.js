// What makes a number (1.9.4): the address of the matches behind it, and how much it can be trusted. Pure, tested
// (tests/why_test.ts); views/why.js shows it.
import { REL_MIN, SURE_MIN } from "./reliability.js";

/** Every mode but private battles: what the rotations count. */
export const PUBLIC = ["x", "anarchy_series", "anarchy_open", "turf", "challenge", "fest", "other"];

/** Under 10 matches a number says nothing yet, under 30 it still moves a lot (the words of reliability.js). */
export function trustOf(n) {
  return { key: !n ? "none" : n < REL_MIN ? "few" : n < SURE_MIN ? "weak" : "solid", need: Math.max(0, SURE_MIN - n) };
}

/** The filters of the page, narrowed to one number: a mode, a map, a weapon in front or on one's side. */
export function whyQuery(base, { rule = null, modes = null, stage = null, enemy = null, ally = null, weapon = null } = {}) {
  const q = new Map((base ?? "").split("&").filter(Boolean).map((x) => x.split(/=(.*)/s).slice(0, 2)));
  const put = (k, v) => v && q.set(k, encodeURIComponent(v));
  put("rules", rule);
  put("modes", modes?.join(","));
  put("stage", stage);
  put("enemy", enemy);
  put("ally", ally);
  put("weaponId", weapon);
  return [...q].map(([k, v]) => `${k}=${v}`).join("&");
}
