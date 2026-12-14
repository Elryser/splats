// 1.3.16: the way back on the welcome and login screens. Steps: -1 landing, 0 language, 1 consent, 2 login, 3 sync.
// Each step remembers the one shown before it; with none left, back leaves to the app, if an account is logged in
// (the app sends anyone else back to the welcome screen). No way back during the first sync: the account is in.

/** @param {() => boolean} loggedIn */
export function stepTrail(loggedIn) {
  const trail = [];
  return {
    /** A move to another step (not a move back). */
    forward(from, to) {
      if (to <= -1 || to >= 3) trail.length = 0;
      else if (from !== to) trail.push(from);
    },
    /** @returns {number | "leave" | null} the step to show, "leave" for the app, or null (nowhere to go). */
    back() {
      if (trail.length) return trail.pop();
      return loggedIn() ? "leave" : null;
    },
    canBack(step) {
      return step < 3 && (trail.length > 0 || loggedIn());
    },
  };
}
