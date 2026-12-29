// How fast a recording is read (1.9.6): as fast as the PC follows. A hole in the pictures is gone back over, never left: at the start of a match it was the first
// fight that was missed.

/** Pictures further apart than this, in seconds of the video: the PC did not follow. */
export const HOLE = 0.6;
const LEAST = 2, MOST = 16, START = 4, STEADY = 20, LONG = 160;

export class Speed {
  constructor() {
    this.rate = START;
    this.top = MOST;
    this.good = 0;
  }
  /** @param {number} gap seconds since the picture before @returns {boolean} false when some were missed: back to where they were, at the new speed */
  came(gap) {
    if (gap > HOLE) {
      // Several in a row are the same hiccup.
      if (this.good >= 6) this.top = Math.max(LEAST, this.rate * 0.75);
      this.rate = Math.max(LEAST, this.rate / 2);
      this.good = 0;
      return false;
    }
    this.good++;
    if (this.rate < this.top && this.good >= STEADY) {
      this.good = 0;
      this.rate = Math.min(this.top, this.rate * 1.5);
    } else if (this.good >= LONG && this.top < MOST) {
      // It has held for long: one hiccup of the PC is not its limit.
      this.good = 0;
      this.top = Math.min(MOST, this.top * 1.25);
    }
    return true;
  }
}
