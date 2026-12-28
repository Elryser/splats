// Which team is which from one match to the next on a stream, told by the weapons alone (1.9.5).

const common = (a, b) => a.filter((w) => w && b.includes(w)).length;
/** The weapons of the two teams, from those of a match with the first team first; null when there is none. @param {(string | null)[] | null | undefined} eight @returns {[(string | null)[], (string | null)[]] | null} */
export const teamsOf = (eight) => (eight?.length === 8 ? [eight.slice(0, 4), eight.slice(4)] : null);
/** Whether the set's first team is on the right this time. @param {(string | null)[]} guns the eight @param {[(string | null)[], (string | null)[]] | null} last those of the two teams in the match before */
export const crossed = (guns, last) => !!last && common(guns.slice(0, 4), last[1]) + common(guns.slice(4), last[0]) > common(guns.slice(0, 4), last[0]) + common(guns.slice(4), last[1]);

/** The one of the eight who holds this weapon, whatever its kit: on the side of the camera first; null when nobody does, or several. @param {(string | null)[]} guns @param {string | null | undefined} gun */
export function holds(guns, gun) {
  const base = (id) => {
    try {
      return Math.floor(Number(/^Weapon-(\d+)$/.exec(atob(id))[1]) / 10);
    } catch {
      return null;
    }
  };
  const b = gun ? base(gun) : null, all = b === null ? [] : guns.flatMap((g, k) => (g && base(g) === b ? [k] : [])), near = all.filter((k) => k < 4);
  return near.length === 1 ? near[0] : !near.length && all.length === 1 ? all[0] : null;
}
