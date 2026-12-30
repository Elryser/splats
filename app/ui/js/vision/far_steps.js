// The way of a player worked out next to the page (1.9.8): steps.js needs its time for each picture, and the page has the rest of the match to read meanwhile. A slow PC then follows fewer pictures a second,
// where it used to follow none.
import { Steps } from "./steps.js";

/** Pictures given at the same time: one that is worked on, one that waits. */
const ROOM = 2;
/** Without a worker the page does it itself, as long as one picture takes less than this, in milliseconds. */
const SLOW = 34;
/** From one picture to the next, in times what one takes: half of one core, up to three quarters where that is needed for fifteen a second; one third of the page's time. */
const APART = { half: 2, most: 1.33, here: 3 }, ENOUGH = 66;

/** @typedef {import("./steps.js").Step | null} Said */
export class FarSteps {
  /** @param {() => Worker} [make] */
  constructor(make = () => new Worker(new URL("./steps_worker.js", import.meta.url), { type: "module" })) {
    /** Who waits for an answer, the first one asked first. @type {((v: { step: Said, cost: number } | null) => void)[]} */
    this.asked = [];
    /** The last picture given, once it is worked out. @type {Promise<unknown>} */
    this.last = Promise.resolve();
    /** How long one takes, in milliseconds; when the next one can be given. */
    this.cost = 0;
    this.due = 0;
    /** @type {Steps | null} */
    this.here = null;
    /** @type {Worker | null} */
    this.worker = null;
    try {
      this.worker = make();
      this.worker.onmessage = (e) => this.asked.shift()?.(e.data);
      this.worker.onerror = (e) => {
        e.preventDefault();
        this.alone();
      };
    } catch {
      this.alone();
    }
  }
  /** No worker in this browser, or it has stopped: the page goes on by itself. */
  alone() {
    this.end();
    this.here = new Steps();
  }
  /** Whether the page itself was too slow for it: until the next match, then. */
  get tired() {
    return !!this.here && this.cost >= SLOW;
  }
  /** Whether one more picture can be given. */
  get free() {
    return performance.now() >= this.due && !this.tired && this.asked.length < ROOM;
  }
  /** The next picture; it does not belong to the page any more. @param {number} t in seconds @param {Uint8ClampedArray<ArrayBuffer>} px 480 × 270 @returns {Promise<Said>} in the order they were given */
  next(t, px) {
    // The first pictures take far longer than those that follow: the browser is still getting ready.
    const { here, worker } = this, count = (/** @type {number} */ ms) => void (this.cost += (ms - this.cost) * (!this.cost ? 1 : ms < this.cost ? 0.25 : 0.05));
    // The pictures of a window come at their own pace: what one lost waiting for it, the next one gets back.
    this.due = Math.max(this.due, performance.now() - 50) + (here ? this.cost * APART.here : Math.max(this.cost * APART.most, Math.min(this.cost * APART.half, ENOUGH)));
    /** @type {Promise<Said>} */
    let p;
    if (here) {
      const from = performance.now(), step = here.next(t, px);
      count(performance.now() - from);
      p = Promise.resolve(step);
    } else {
      p = new Promise((ok) => {
        this.asked.push((v) => {
          if (v) count(v.cost);
          ok(v?.step ?? null);
        });
      });
      worker?.postMessage({ t, px }, [px.buffer]);
    }
    this.last = p;
    return p;
  }
  /** Once every picture given so far is worked out. @param {() => void} fn */
  after(fn) {
    return this.last.then(fn);
  }
  /** Nothing links the next picture to the last one. */
  cut() {
    this.worker?.postMessage({ cut: true });
    this.here?.cut();
  }
  /** Another match. */
  fresh() {
    this.cut();
    this.cost = this.due = 0;
  }
  end() {
    this.worker?.terminate();
    this.worker = null;
    for (const ok of this.asked.splice(0)) ok(null);
  }
}
