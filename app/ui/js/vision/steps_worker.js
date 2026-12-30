// Works out the steps of a player away from the page (1.9.8): see far_steps.js. One picture after the other, in the order they come.
import { Steps } from "./steps.js";

const eye = new Steps(), page = /** @type {any} */ (globalThis);
page.onmessage = (/** @type {{ data: { cut?: boolean, t: number, px: Uint8ClampedArray } }} */ { data }) => {
  if (data.cut) return eye.cut();
  const from = performance.now(), step = eye.next(data.t, data.px);
  page.postMessage({ step, cost: performance.now() - from });
};
