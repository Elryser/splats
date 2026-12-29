// The time of a match, told by its own clock (1.9.5). A stream or a video being watched does not run like this PC's clock: it is paused, wound
// back, watched twice as fast, and it cuts from one thing to another. The clock on the picture says where the match is each time, so what is
// read is always written down at the right second of the match, and a stretch watched twice counts once.

/** How far the time may drift from what the clock shows, in seconds, before and after its changes have told where each second begins. */
const LOOSE = 0.55, TIGHT = 0.15, TOLD = 4;
/** The fastest a video is watched, and the speeds players offer. */
const FASTEST = 3.2, SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
/** Pictures that agree with each other before the clock is believed to have jumped, over how long, and how old they may be. */
const TIMES = 3, OVER = 0.3, OLD = 4;
/** A digit misread is misread as long as it shows (1.9.8): the clock is only a few seconds away once it has changed there, or stood there for longer than a digit does. */
const NEAR = 10, STOOD = 1.4;
/** Without the clock for this long, a clock at its start is another match. */
const GONE = 9;
/** What the clock shows at the start of a match. */
const STARTS = [300, 180];

/** @typedef {"new" | "back" | "ahead" | null} Jump */

export class Flow {
  /** When the clock reaches 0:00, and the time now, in seconds of this flow. @type {number | null} */
  zero = null;
  t = 0;
  wall = 0;
  rate = 1;
  /** @type {number | null} */
  sec = null;
  top = 0;
  ran = false;
  /** The farthest second of the match seen so far. */
  far = -1e9;
  lost = 0;
  /** @type {{ wall: number, sec: number }[]} */
  odd = [];
  /** @type {{ wall: number, sec: number }[]} */
  ticks = [];
  /** How many changes of the clock have set `zero`. */
  told = 0;
  /** Another match starts here: its times are far from those of the one before. @param {number} sec */
  open(sec) {
    this.t = Math.max(this.t, this.far, 0) + 1000;
    this.zero = this.t + sec + 0.5;
    this.sec = this.top = sec;
    this.ran = false;
    this.far = this.t;
    this.lost = 0;
    this.odd = [];
    this.ticks = [];
    this.told = 0;
  }

  /**
   * One picture. @param {number} wall seconds of this PC @param {number | null} sec what the clock shows, null when it is not there
   * @param {(() => boolean) | null} [same] whether the picture is still of the same match, as far as its icons tell
   * @returns {{ t: number, jump: Jump, again: boolean } | null} `t`: the time to write it down at; `again`: this part was already seen. null when
   * the picture is not to be used
   */
  add(wall, sec, same = null) {
    const dt = Math.max(0, wall - this.wall), first = this.zero === null;
    this.wall = wall;
    if (first) {
      if (sec === null) return null;
      this.open(sec);
      return { t: this.t, jump: "new", again: false };
    }
    const next = this.t + dt * this.rate, zero = /** @type {number} */ (this.zero), before = /** @type {number} */ (this.sec);
    if (sec === null) {
      this.lost += dt;
      this.t = next;
      return this.out(null);
    }
    // Before the start the clock stands still: the match has not begun, whatever time passes.
    if (sec === this.top && !this.ran) {
      this.t = next;
      this.zero = next + sec + 0.5;
      this.lost = 0;
      return this.out(null);
    }
    const loose = this.told >= TOLD ? TIGHT : LOOSE, lo = zero - sec - 1 - loose, hi = zero - sec + loose, fell = before - sec;
    // At 0:00 overtime goes on, and nothing tells how fast.
    const fits = sec === 0 && before <= 1 ? next >= lo : next >= lo && next <= hi;
    if (fits || (fell >= 0 && fell <= Math.max(1, Math.ceil((dt + this.lost) * FASTEST)))) {
      this.t = sec === 0 ? Math.max(next, lo) : Math.min(Math.max(next, lo), hi);
      if (fell === 1 && dt < 0.35) this.settle(sec, dt * this.rate / 2);
      this.tick(wall, before, sec);
      this.sec = sec;
      this.lost = 0;
      this.odd = [];
      if (sec < this.top) this.ran = true;
      return this.out(null);
    }
    // Elsewhere: believed once several pictures say so, each as far from the others as a video can go.
    this.odd = this.odd.filter((o) => wall - o.wall < OLD);
    const last = this.odd.at(-1);
    if (last && !(last.sec - sec >= 0 && last.sec - sec <= (wall - last.wall) * FASTEST + 1)) this.odd = [];
    this.odd.push({ wall, sec });
    const since = wall - this.odd[0].wall;
    if (this.odd.length < TIMES || since < OVER || (Math.abs(before - sec) <= NEAR && this.odd[0].sec === sec && since < STOOD)) {
      // Not believed yet: the match goes on meanwhile.
      this.t = next;
      this.lost += dt;
      return null;
    }
    const start = STARTS.includes(sec) || STARTS.includes(this.odd[0].sec), back = sec > before;
    if ((same && !same()) || (back && start && this.lost + (wall - this.odd[0].wall) > GONE)) {
      this.open(sec);
      return { t: this.t, jump: "new", again: false };
    }
    this.t = zero - sec - 0.5;
    this.sec = sec;
    this.lost = 0;
    this.odd = [];
    this.ticks = [];
    return this.out(back ? "back" : "ahead");
  }
  /** @param {Jump} jump */
  out(jump) {
    const again = this.t < this.far - 0.05;
    this.far = Math.max(this.far, this.t);
    return { t: this.t, jump, again };
  }
  /** What was taken for the same match seen again is another one. */
  split() {
    this.open(/** @type {number} */ (this.sec));
  }

  /** The clock has just changed: a second of the match begins. It says when 0:00 is, then where the time stands. @param {number} sec @param {number} half */
  settle(sec, half) {
    const at = /** @type {number} */ (this.zero) - sec - 1 + half;
    if (this.told < TOLD) this.zero = /** @type {number} */ (this.zero) + (this.t - at) / ++this.told;
    else this.t += (at - this.t) * 0.6;
  }
  /** How fast the video goes, from the moments the clock changes. @param {number} wall @param {number} before @param {number} sec */
  tick(wall, before, sec) {
    if (sec === before) return;
    const last = this.ticks.at(-1);
    if (last && (last.sec - sec > 3 || last.sec <= sec || wall - last.wall > 4.5)) this.ticks = [];
    this.ticks.push({ wall, sec });
    if (this.ticks.length > 7) this.ticks.shift();
    const l = this.ticks, a = l[0], n = l.length;
    if (n < 5) return;
    // A pause in between says nothing of the speed.
    const each = l.slice(1).map((x, i) => (x.wall - l[i].wall) / (l[i].sec - x.sec));
    if (Math.max(...each) > Math.min(...each) * 1.8) return;
    const r = (a.sec - sec) / (wall - a.wall), near = SPEEDS.reduce((p, q) => (Math.abs(q - r) < Math.abs(p - r) ? q : p));
    this.rate = Math.abs(near - r) / near < 0.09 ? near : Math.min(r, FASTEST);
  }
}
