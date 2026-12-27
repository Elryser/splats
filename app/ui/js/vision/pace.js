// A match being played, or a replay being watched (1.9.5)? On the picture the two look alike; the clock tells them apart. In a match it
// goes down one second a second, from the start to the end. A replay is paused, wound, watched slowly: sooner or later the clock does
// what it never does in a match. Until then nothing is said: a match is supposed.

/** Seconds without the strip after which what comes next is something else. */
const GONE = 8;
/** How far the clock may be from where it should be, in seconds. */
const OFF = 2.4;
/** It counts once the clock has stood still for this long, or has been elsewhere for this long and this many pictures. */
const STILL = 3.2, ELSEWHERE = 1.6, TIMES = 5;

export class Pace {
  constructor() {
    this.clear();
  }
  clear() {
    this.zero = null;
    this.last = -1e9;
    this.top = 0;
    this.ran = false;
    this.away = null;
    /** @type {{ sec: number, t: number } | null} */
    this.stop = null;
    /** The clock did what it never does in a match. */
    this.odd = false;
  }

  /** @param {number} t seconds @param {number | null} sec what the clock shows, null when it is not on the picture @returns {boolean} whether it is a replay for sure */
  add(t, sec) {
    if (t - this.last > GONE) this.clear();
    if (sec === null) return this.odd;
    const zero = t + sec + 0.5;
    this.last = t;
    if (this.zero === null) {
      this.zero = zero;
      this.top = sec;
      return this.odd;
    }
    if (sec < this.top - 1) this.ran = true;
    this.stop = this.stop?.sec === sec ? this.stop : { sec, t };
    // Before the start the clock stands still, and at 0:00 overtime goes on: neither says anything.
    if (!this.ran || sec === 0) {
      if (sec === this.top) this.zero = zero;
      return this.odd;
    }
    if (Math.abs(zero - this.zero) <= OFF) {
      this.away = null;
      this.zero += (zero - this.zero) * 0.05;
    } else {
      // Pictures that agree with each other, or a clock that keeps drifting away: one badly read is neither.
      const same = this.away && Math.abs(zero - this.away.zero) < OFF;
      this.away = same ? { ...this.away, n: this.away.n + 1, zero } : { zero, from: t, n: 1 };
      if (this.away.n >= TIMES && t - this.away.from >= ELSEWHERE) {
        this.odd = true;
        this.zero = zero;
        this.away = null;
      }
    }
    if (t - this.stop.t >= STILL) this.odd = true;
    return this.odd;
  }
  /** The clock is not moving. @param {number} t */
  still(t) {
    return !!this.stop && t - this.stop.t > 1.4;
  }
}
