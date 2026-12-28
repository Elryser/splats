// Whether a window still shows something new (1.9.5). A browser stops drawing a window that is wholly behind another one: the picture stays the
// same for ever, or none comes any more, and nothing else says it.

/** So many seconds without anything new. */
const STOPPED = 8;

export class Motion {
  /** @param {number} now in seconds */
  constructor(now) {
    this.moved = now;
    /** @type {Uint8ClampedArray | null} */
    this.last = null;
  }
  /** One small picture of the whole window. A single dot that changes is enough: a real stream never gives the same one twice. @param {number} now @param {Uint8ClampedArray} dots */
  see(now, dots) {
    if (this.last?.length !== dots.length || dots.some((v, i) => v !== this.last[i])) this.moved = now;
    this.last = dots;
  }
  /** @param {number} now */
  stopped = (now) => now - this.moved > STOPPED;
}
