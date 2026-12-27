// Where a page was opened from (1.9.4). A match, a player, a set… goes back to the page it was opened from, at the same
// height, and a match knows the list it was in: the one before and the one after come from it.

/** Pages one opens from another page, and comes back from. The others are in the menu: going there starts afresh. */
const LEAVES = new Set(["match", "player", "set", "opponent", "session", "review"]);
const viewOf = (hash) => hash.match(/^#\/(\w+)/)?.[1] ?? "home";
const DEEP = 20;

export function createTrail() {
  const steps = [];
  return {
    /** The page changes. Answers the height to come back to when it is the page one came from, else null. */
    moved(from, to, y, list = null) {
      if (from === to) return null;
      if (steps.at(-1)?.hash === to) return steps.pop().y;
      if (LEAVES.has(viewOf(to))) steps.push({ hash: from, y, list });
      else steps.length = 0;
      if (steps.length > DEEP) steps.shift();
      return null;
    },
    origin: () => steps.at(-1) ?? null,
  };
}

/** The neighbours of a match in a list the page already holds (a session, a set, a player), in the order of time. */
export function windowOf(list, key, span = 4) {
  const l = [...list].sort((a, b) => a.playedAt.localeCompare(b.playedAt) || a.key.localeCompare(b.key)), i = l.findIndex((m) => m.key === key);
  if (i < 0) return null;
  const lo = Math.max(0, i - span);
  return { items: l.slice(lo, i + span + 1), at: i - lo, pos: i + 1, total: l.length, listed: true };
}
