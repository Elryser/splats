// Where the player is on the plan while the map is closed (1.9.6). The steps of the eye (steps.js) say how far it went and which way it turned; the level lines
// of the scenery and those of Sunfish's plan say which way it looks; nobody walks outside of the floor. Many guesses are carried from one known place to the
// next (the base after each return, the opened map when there is one), and the ones that hold until the end tell the way there.
// Everything counts in the game's units; on the plan x goes to the right and y down, and a look of 0 goes to the right, clockwise.
import { EYE } from "./steps.js";

/** Units of the game in one line of the practice range (the plans say how long that line is on them). */
const LINE = 5;

/** The strokes of a path of the plans. @param {string} d only M m l h v z c, as the plans have them @returns {number[][][]} */
export function strokes(d) {
  const all = [], it = d.matchAll(/([MmlhvzcLHV])|(-?(?:\d+\.?\d*|\.\d+))/g), get = () => Number(it.next().value[2]);
  let x = 0, y = 0, now = null, cmd = "", todo = null;
  for (let m = it.next(); !m.done; m = it.next()) {
    if (m.value[1]) cmd = m.value[1], todo = null;
    else todo = Number(m.value[2]);
    if (cmd === "z") {
      if (now) now.push([...now[0]]), [x, y] = now[0];
      continue;
    }
    const first = () => {
      const v = todo ?? get();
      todo = null;
      return v;
    };
    if (cmd === "M" || cmd === "m") {
      const a = first(), b = get();
      [x, y] = cmd === "M" ? [a, b] : [x + a, y + b];
      all.push(now = [[x, y]]), cmd = cmd === "M" ? "L" : "l";
      continue;
    }
    if (cmd === "l") x += first(), y += get();
    else if (cmd === "L") x = first(), y = get();
    else if (cmd === "h") x += first();
    else if (cmd === "v") y += first();
    else if (cmd === "H") x = first();
    else if (cmd === "V") y = first();
    else if (cmd === "c") first(), get(), get(), get(), x += get(), y += get();
    now?.push([x, y]);
  }
  return all;
}

const TURN = 180, EDGE = 1.5;
/**
 * What a trail needs of a plan: its floor, one cell to each unit of the game, and which ways its lines run.
 * @param {Record<string, string>} shapes @param {{ line: number, box: number[] }} info
 */
export function groundOf(shapes, info) {
  const k = LINE / info.line, [bx, by, bw, bh] = info.box, x0 = Math.floor(bx * k) - 6, y0 = Math.floor(by * k) - 6, w = Math.ceil(bw * k) + 12, h = Math.ceil(bh * k) + 12, inside = new Uint8Array(w * h), areas = strokes(shapes.f ?? "");
  for (let r = 0; r < h; r++) {
    const y = y0 + r + 0.5, cuts = [];
    for (const a of areas) for (let i = 1; i < a.length; i++) {
      const [px, py] = a[i - 1], [qx, qy] = a[i];
      if ((py * k <= y) !== (qy * k <= y)) cuts.push(px * k + ((y - py * k) / ((qy - py) * k)) * (qx - px) * k);
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let c = Math.max(0, Math.round(cuts[i] - x0)); c < Math.min(w, Math.round(cuts[i + 1] - x0)); c++) inside[r * w + c] = 1;
  }
  // One may stand right on the edge, and the measure is not that fine: how far each place is from the floor.
  const off = new Float32Array(w * h).fill(99);
  for (let i = 0; i < off.length; i++) if (inside[i]) off[i] = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) off[i] = Math.min(off[i], off[i - 1] + 1, off[i - w] + 1, off[i - w - 1] + 1.41, off[i - w + 1] + 1.41);
  for (let y = h - 2; y > 0; y--) for (let x = w - 2, i = y * w + w - 2; x > 0; x--, i--) off[i] = Math.min(off[i], off[i + 1] + 1, off[i + w] + 1, off[i + w + 1] + 1.41, off[i + w - 1] + 1.41);
  const ways = new Float32Array(TURN);
  for (const kind of ["f", "m", "s", "e", "g"]) {
    for (const l of strokes(shapes[kind] ?? "")) for (let i = 1; i < l.length; i++) {
      const dx = l[i][0] - l[i - 1][0], dy = l[i][1] - l[i - 1][1], long = Math.hypot(dx, dy);
      if (long < 2 || long > 260) continue;
      const a = (Math.atan2(dy, dx) * TURN) / Math.PI + 2 * TURN;
      for (let d = -5; d <= 5; d++) ways[Math.round(a + d) % TURN] += long * Math.exp(-(d * d) / 7);
    }
  }
  return { x0, y0, w, h, off, ways: around(ways), unit: 1 / k };
}
/** A round of ways with its mean taken off, and as long as 1. */
function around(ways) {
  let m = 0, n = 0;
  for (const v of ways) m += v / ways.length;
  const out = Float32Array.from(ways, (v) => v - m);
  for (const v of out) n += v * v;
  n = Math.sqrt(n) || 1;
  return out.map((v) => v / n);
}
/** What the level lines of a picture say of each look, from 0 to 179 degrees: 1 when they run just as those of the plan. @param {ReturnType<typeof groundOf>} g @param {Float32Array} ways @returns {Float32Array | null} */
export function compass(g, ways) {
  let all = 0;
  for (const v of ways) all += v;
  if (all < 25) return null;
  const w = around(ways), out = new Float32Array(TURN);
  // A line seen across (0) runs a quarter turn from the look.
  for (let look = 0; look < TURN; look++) for (let i = 0; i < TURN; i++) out[look] += w[i] * g.ways[(i + look + 90) % TURN];
  return out;
}

/** Numbers around 0, always the same ones: a film read twice gives the same trail. */
function dice(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { r, n: () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()) };
}

/**
 * A stretch of the way, a fifth of a second or so: how far the player went and turned, seen from where they looked at its start.
 * @typedef {{ t: number, dt: number, turn: number, right: number, ahead: number, far: number, sure: number, miss: number, ways: Float32Array | null }} Leg `far`: how far they went in all, `sure`: from 0 to 1, `miss`:
 * seconds of it that were not followed
 * @typedef {{ t: number, x: number, y: number, look: number | null, wide: number, fan: number, places?: { x: number, y: number }[], looks?: number[] }} Known a known place: how far off it may be, in units, and the
 * look in radians; `places`: it is one of these, and nobody knows which; `looks`: it is the base, and which way they look out of it (1.9.8)
 */
/** A step less sure than that is worth less than none: measured on 900 of them (1.9.8). Above it, what it says is right most of the time. */
const VOID = 0.02;
/** The steps of the eye put together as legs of the player, who is a few units in front of it. @param {import("./steps.js").Step[]} steps @param {number} [every] */
export function legsOf(steps, every = 0.2) {
  const legs = [];
  let now = null;
  for (const s of steps) {
    now ??= { t: s.t, dt: 0, turn: 0, right: 0, ahead: 0, far: 0, sure: 0, miss: 0, ways: null, tilt0: s.from };
    const c = Math.cos(now.turn), k = Math.sin(now.turn);
    if (s.sure < LOST) now.miss += s.dt;
    if (s.sure >= VOID) now.right += s.right * c + s.ahead * k, now.ahead += s.ahead * c - s.right * k, now.turn += s.turn, now.far += Math.hypot(s.right, s.ahead);
    now.dt += s.dt, now.sure += s.sure * s.dt, now.t = s.t, now.ways = s.ways ?? now.ways;
    if (now.dt < every - 0.01) continue;
    // From the eye to the player: they turn around each other.
    const b0 = EYE.back * Math.cos(now.tilt0), b1 = EYE.back * Math.cos(s.tilt);
    now.right += b1 * Math.sin(now.turn), now.ahead += b1 * Math.cos(now.turn) - b0, now.sure /= now.dt;
    legs.push(now), now = null;
  }
  return legs;
}

/** Which way somebody looks, one share for each ten degrees. */
const WAYS = 36;
const slot = (/** @type {number} */ a) => ((Math.floor((a * WAYS) / (2 * Math.PI)) % WAYS) + WAYS) % WAYS;
/** How far the floor is followed in front of the base, in units; how far from the middle of the stage a look is still likely, in radians. */
const AHEAD = 60, ASKEW = 1.6;
/**
 * Which way somebody who comes back looks, before anything was seen of it (1.9.8): where the floor goes on in front of the base, rather towards the middle. On most stages that is the same; where both teams start on
 * the same side, it is not. @param {ReturnType<typeof groundOf>} g @param {number} x @param {number} y the base, in units @param {number} toward the way to the middle @returns {Float64Array} one share for each way, 1 in all
 */
export function outlook(g, x, y, toward) {
  const all = Float64Array.from({ length: WAYS }, (_, i) => {
    const way = ((i + 0.5) * 2 * Math.PI) / WAYS, off = Math.atan2(Math.sin(way - toward), Math.cos(way - toward));
    let far = 0;
    for (const a of [way - 0.17, way, way + 0.17]) {
      let r = 4, out = 0;
      for (; r < AHEAD && out < 5; r++) {
        const col = Math.floor(x + r * Math.cos(a) - g.x0), row = Math.floor(y + r * Math.sin(a) - g.y0);
        out = col >= 0 && row >= 0 && col < g.w && row < g.h && g.off[row * g.w + col] <= EDGE ? 0 : out + 1;
      }
      far += (r - out) / 3;
    }
    return (0.03 + far / AHEAD) * Math.exp(-(off * off) / (2 * ASKEW * ASKEW));
  }), sum = all.reduce((n, v) => n + v, 0);
  return all.map((v) => v / sum);
}

/** The look at that part of all of them. @param {ArrayLike<number>} looks @param {number} part from 0 to 1 */
function drawn(looks, part) {
  let i = 0, sum = looks[0];
  while (sum < part && i < WAYS - 1) sum += looks[++i];
  return ((i + 1 - Math.min(1, Math.max(0, (sum - part) / (looks[i] || 1)))) * 2 * Math.PI) / WAYS;
}

const MANY = 500, FIRM = 5;
// What follows was set by hand-read places (1.9.8): 46 moments of two matches where the scenery says for sure where the player stands. Before, half of the places were 3 or 4 lines of the range off, and
// said to be 2 at most; now half of them are 2 off or less, and as far as they are said to be.
/** Every life begins with a flight from high above the base to somewhere in front of it: how far, by how much that changes, and how far to the side, in units. */
const FLIGHT = 15, SHORTER = 5, ASIDE = 2.5;
/** The ground is taken to be as low as the feet. Seen from a crate, a slope or the base it is further down, and the player went further than it looks; in front of a way up, less far. By which part, for about how
 * many seconds in a row, and how much further on average. */
const HEIGHTS = 0.15, LASTS = 2.5, FURTHER = 0.12;
/** What is lost is lost while the eye turns fast, or for a flash and nothing else: how far off the look may be after one second of it, in radians, in seven out of ten and in the others. Measured on a thousand steps
 * that were lost at fifteen pictures a second, and not at thirty. Then the lines of the stage say which way it is, or nobody knows. And how far they went meanwhile, in units each second. */
const CALM = 0.4, WILD = 3.5, MOSTLY = 0.7, BLINDLY = 4;
/** Every step of a life may be measured a little too long, or too short, all of them alike (1.9.8): measured against the crosses of the opened map, the way drifts twice as fast as steps that
 * are wrong each on their own. */
const SCALE = 0.1;
/** When the end is known: as many guesses as this have to come this close to it, or they started from the wrong place. */
const FEW = 0.03, ASTRAY = 10;
/** The guesses, from a known place on. Keeps where each one was at every leg, so that the ones left at the end tell the whole way. */
class Guesses {
  constructor(g, from, back, seed) {
    this.g = g, this.back = back, this.d = dice(seed), this.x = new Float64Array(MANY), this.y = new Float64Array(MANY), this.a = new Float64Array(MANY), this.w = new Float64Array(MANY).fill(1 / MANY), this.k = new Float64Array(MANY), this.h = new Float64Array(MANY), this.all = [];
    for (let i = 0; i < MANY; i++) {
      const p = from.places?.length ? from.places[i % from.places.length] : from;
      this.k[i] = 1 + SCALE * this.d.n(), this.h[i] = FURTHER + HEIGHTS * this.d.n();
      if (from.looks) {
        const a = this.a[i] = drawn(from.looks, (i + this.d.r()) / MANY), far = Math.max(0, FLIGHT + SHORTER * this.d.n()), side = ASIDE * this.d.n();
        this.x[i] = p.x + far * Math.cos(a) - side * Math.sin(a), this.y[i] = p.y + far * Math.sin(a) + side * Math.cos(a);
      } else this.x[i] = p.x + this.d.n() * from.wide, this.y[i] = p.y + this.d.n() * from.wide, this.a[i] = from.look === null ? this.d.r() * 2 * Math.PI : from.look + this.d.n() * from.fan;
    }
    this.#keep(null);
  }
  #keep(from) {
    this.all.push({ x: this.x.slice(), y: this.y.slice(), c: this.a.map(Math.cos), s: this.a.map(Math.sin), from });
  }
  /** @param {Leg} l @param {Float32Array | null} north */
  leg(l, north) {
    const { d, g, back } = this, lost = 1 - Math.min(1, l.sure / 0.12), wide = 0.13 * l.far + (0.35 + 2.5 * lost) * l.dt + BLINDLY * l.miss, fan = (0.05 + 0.1 * lost) * Math.abs(l.turn) + (0.05 + 0.25 * lost) * l.dt, keep = Math.exp(-l.dt / LASTS), stir = HEIGHTS * Math.sqrt(1 - keep * keep);
    let s = 0, e = 0;
    for (let i = 0; i < MANY; i++) {
      this.h[i] = FURTHER + (this.h[i] - FURTHER) * keep + d.n() * stir;
      const turn = l.turn + d.n() * (l.miss ? fan + l.miss * (d.r() < MOSTLY ? CALM : WILD) : fan), long = this.k[i] * Math.exp(this.h[i]), r = l.right * long + d.n() * wide, a = l.ahead * long + d.n() * wide, look = back ? this.a[i] - turn : this.a[i], c = Math.cos(look), k = Math.sin(look), way = back ? -1 : 1;
      this.x[i] += way * (a * c - r * k), this.y[i] += way * (a * k + r * c), this.a[i] = back ? look : look + turn;
      const col = Math.floor(this.x[i] - g.x0), row = Math.floor(this.y[i] - g.y0), off = col >= 0 && row >= 0 && col < g.w && row < g.h ? g.off[row * g.w + col] : 99;
      let p = off <= EDGE ? 0 : Math.min(3, 0.5 * (off - EDGE));
      if (north) p -= FIRM * l.dt * Math.max(0, north[((Math.round(this.a[i] * (TURN / Math.PI)) % TURN) + TURN) % TURN]);
      s += this.w[i] *= Math.exp(-p);
    }
    for (let i = 0; i < MANY; i++) this.w[i] /= s, e += this.w[i] ** 2;
    this.#keep(1 / e < MANY * 0.4 ? this.#again() : null);
  }
  #again() {
    const x = this.x.slice(), y = this.y.slice(), a = this.a.slice(), w = this.w.slice(), k = this.k.slice(), h = this.h.slice(), from = new Int32Array(MANY);
    let u = this.d.r() / MANY, c = w[0], j = 0;
    for (let i = 0; i < MANY; i++, u += 1 / MANY) {
      while (u > c && j < MANY - 1) c += w[++j];
      from[i] = j, this.x[i] = x[j], this.y[i] = y[j], this.a[i] = a[j], this.h[i] = h[j], this.k[i] = k[j] + 0.01 * this.d.n(), this.w[i] = 1 / MANY;
    }
    return from;
  }
  /** What is known at the end counts for the whole way. @param {Known} k @returns {Float64Array | null} what each guess is worth then; null when too few of them came there at all */
  meet(k) {
    const now = /** @type {any} */ (this.all.at(-1)), best = this.where(now.x, now.y, now.c, now.s), out = k.looks ? FLIGHT : 0, X = this.x.map((x, i) => x - out * Math.cos(this.a[i]) - k.x), Y = this.y.map((y, i) => y - out * Math.sin(this.a[i]) - k.y);
    const far = Array.from(X, (x, i) => ({ d: k.places ? Math.min(...k.places.map((p) => Math.hypot(this.x[i] - p.x, this.y[i] - p.y))) : Math.hypot(x, Y[i]), w: this.w[i] })).sort((a, b) => a.d - b.d);
    let sum = 0, miss = 0;
    for (const f of far) if (miss = f.d, (sum += f.w) >= FEW) break;
    if (miss > ASTRAY) return null;
    // One of several places: whichever they came to.
    if (k.places) return this.w;
    const wide = Math.max(k.wide, 0.35 * miss, 0.4 * best.wide), fan = Math.max(k.fan, 0.3);
    const w = this.w.slice();
    let s = 0;
    for (let i = 0; i < MANY; i++) {
      const d = (X[i] ** 2 + Y[i] ** 2) / (2 * wide * wide) - (k.looks ? Math.log(0.05 + WAYS * k.looks[slot(this.a[i])]) : 0), t = k.look === null ? 0 : Math.atan2(Math.sin(this.a[i] - k.look), Math.cos(this.a[i] - k.look));
      s += w[i] *= Math.exp(-Math.min(60, d + (t * t) / (2 * fan * fan)));
    }
    for (let i = 0; i < MANY; i++) w[i] /= s || 1;
    return w;
  }
  /** Where they are together: their places, and their looks by cosine and sine. */
  where(x, y, c, s, w = this.w) {
    let mx = 0, my = 0, mc = 0, ms = 0, v = 0;
    for (let i = 0; i < MANY; i++) mx += w[i] * x[i], my += w[i] * y[i], mc += w[i] * c[i], ms += w[i] * s[i];
    for (let i = 0; i < MANY; i++) v += w[i] * ((x[i] - mx) ** 2 + (y[i] - my) ** 2);
    return { x: mx, y: my, look: Math.atan2(ms, mc), wide: Math.sqrt(v) };
  }
  /** The way of the guesses that are left, leg by leg, in the order they were made. @param {Float64Array} w what each one is worth */
  way(w = this.w) {
    const out = [], [x, y, c, s] = Array.from({ length: 4 }, () => new Float64Array(MANY)), at = Int32Array.from({ length: MANY }, (_, i) => i);
    for (let k = this.all.length - 1; k >= 0; k--) {
      const l = this.all[k];
      for (let i = 0; i < MANY; i++) {
        const j = at[i];
        x[i] = l.x[j], y[i] = l.y[j], c[i] = l.c[j], s[i] = l.s[j];
      }
      out.push(this.where(x, y, c, s, w));
      if (l.from) for (let i = 0; i < MANY; i++) at[i] = l.from[at[i]];
    }
    return out.reverse();
  }
}

/** The last ways worked out on each plan: a match that goes on asks for the same one again each second, with a few more legs (1.9.8). @type {WeakMap<object, { key: string, legs: Leg[], q: Guesses }[]>} */
const going = new WeakMap(), KEPT = 4;
/** What the lines of a picture say of each look, asked once. @type {WeakMap<Float32Array, { g: object, says: Float32Array | null }>} */
const heard = new WeakMap();
function northOf(g, /** @type {Leg | undefined} */ leg) {
  if (!leg?.ways) return null;
  let had = heard.get(leg.ways);
  if (had?.g !== g) heard.set(leg.ways, had = { g, says: compass(g, leg.ways) });
  return had.says;
}
const same = (/** @type {Leg} */ a, /** @type {Leg} */ b) => a.t === b.t && a.dt === b.dt && a.turn === b.turn && a.right === b.right && a.ahead === b.ahead;
/** The guesses that went through these legs from there, or back from there: taken up where they were left when it is the same way with more legs. @param {Leg[]} legs @param {Known} start @param {boolean} back */
function guesses(g, legs, start, back) {
  const order = back ? [...legs].reverse() : legs, key = `${back}|${JSON.stringify(start)}`, list = going.get(g) ?? [], at = list.findIndex((e) => e.key === key && (back ? e.legs.length === order.length : e.legs.length <= order.length) && e.legs.every((l, i) => same(l, order[i])));
  const [e] = at < 0 ? [{ key, legs: /** @type {Leg[]} */ ([]), q: new Guesses(g, start, back, 11) }] : list.splice(at, 1);
  for (let i = e.legs.length; i < order.length; i++) {
    // Seen from its end, a leg begins where the one before it ends: so do its lines.
    e.q.leg(order[i], northOf(g, back ? order[i + 1] : order[i]));
    e.legs.push(order[i]);
  }
  going.set(g, [e, ...list].slice(0, KEPT));
  return e.q;
}

/** @typedef {{ t: number, x: number, y: number, look: number, wide: number }} Place `wide`: how far off it may be, in units */
/**
 * The way between two known places, or from one on, or up to one.
 * @param {ReturnType<typeof groundOf>} g @param {Leg[]} legs @param {Known | null} from @param {Known | null} to @returns {Place[]} one at the start and one at the end of each leg
 */
export function wayBetween(g, legs, from, to) {
  if (!legs.length || (!from && !to)) return [];
  const t0 = legs[0].t - legs[0].dt, times = [t0, ...legs.map((l) => l.t)];
  let ahead = null, back = null;
  if (from) {
    const q = guesses(g, legs, from, false), w = to ? q.meet(to) : q.w;
    // They never came to where they were seen: it did not begin there (1.9.8).
    if (w) ahead = q.way(w);
  }
  if (to) {
    const q = guesses(g, legs, to, true);
    back = q.way((ahead && from && q.meet(from)) || q.w).reverse();
  }
  return times.map((t, i) => {
    const a = ahead?.[i], b = back?.[i];
    if (!a || !b) return { t, ...(a ?? b) };
    // Both ways say where: the one that comes from nearer in time is surer.
    const part = i / (times.length - 1), va = (0.6 + a.wide) ** 2 * (0.05 + part), vb = (0.6 + b.wide) ** 2 * (1.05 - part), k = va / (va + vb), turn = Math.atan2(Math.sin(b.look - a.look), Math.cos(b.look - a.look));
    return { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, look: a.look + turn * k, wide: Math.sqrt((va * vb) / (va + vb)) + 0.25 * Math.hypot(b.x - a.x, b.y - a.y) };
  });
}

/** Seconds without a step that cut a life in two (the map was open); how long the last place still tells where the player is; how late the first step of a life may come for it to have begun at the base. */
const GAP = 0.35, STAYS = 2.5, BEGINS = 4;
/** A jump over the whole map is chosen on the open map, very often while they wait to come back (1.9.8): it is over so long after that. */
const JUMP = 5.5, LOST = 0.35;
/** What the eye sees of it: from high above nothing can be followed for so long in a row, half a second at most in any other moment; or for less, while the lines of the stage, seen from above, look like those of
 * somebody who looks up. Measured on 25 returns, 9 of them with a jump. */
const RUN = 0.75, BLIND = 0.8, UP = -0.15, HIGH = 0.4;
/** What one lost picture counts for at most, in seconds: where they are few and far apart, on a slow PC, each may be lost for that alone. */
const APART = 0.1;
/** @param {import("./steps.js").Step[]} l the steps of its first seconds */
function leapt(l) {
  let run = 0, most = 0, miss = 0, blind = 0, up = 0;
  for (const s of l) {
    const long = Math.min(APART, s.dt);
    if (s.aloft || s.tilt < UP) up += long;
    if (s.sure < LOST) run += long + miss, miss = 0, blind += long, most = Math.max(most, run);
    // One step that holds in between says nothing.
    else if (run && !miss) miss = long;
    else run = miss = 0;
  }
  return most >= RUN || (blind >= BLIND && up >= HIGH);
}
/** Whoever they jump to was seen on the map so long before at most; how far from there they land; the map was open so long before a jump at most, for nobody jumps without it. */
const STALE = 4, LANDS = 2.5, OPENED = 9;
/**
 * The steps of one life in stretches that hold together. After a jump over the whole map nobody knows where the player lands, but for whom the map showed.
 * @param {import("./steps.js").Step[]} steps @param {number} born when that life began @param {number[] | undefined} opens when the map was open, as far as it is known @returns {{ steps: import("./steps.js").Step[], flew: boolean, left: number }[]} `left`: when they took off
 */
function stretches(steps, born, opens) {
  const all = [];
  let now = null;
  for (const s of steps) {
    if (!now || s.t - s.dt - now.at(-1).t > GAP) all.push(now = []);
    now.push(s);
  }
  return all.map((l, i) => {
    // Nobody jumps before the match has begun.
    const near = !i && born < 1 ? [] : l.filter((s) => s.t < l[0].t + JUMP);
    const blind = near.filter((s) => s.sure < LOST);
    if (!leapt(near) || (opens && !opens.some((t) => t > blind[0].t - OPENED && t < blind[0].t + 0.5))) return { steps: l, flew: false, left: l[0].t };
    return { steps: l.filter((s) => s.t > /** @type {any} */ (blind.at(-1)).t), flew: true, left: blind[0].t };
  }).filter((x) => x.steps.length > 3);
}
/**
 * Where one player went during a match, life after life: each begins at the base, and goes on as long as nothing breaks the thread.
 * @param {{ ground: ReturnType<typeof groundOf>, base: [number, number], centre: [number, number], lives: [number, number][], steps: import("./steps.js").Step[], known?: Known[],
 *   seats?: { t: number, places: { x: number, y: number }[], sure?: boolean }[], opens?: number[] }} o `seats`: where the mates one can jump to were, each time the map was open, in units of the game; `sure`: the one that was chosen
 * `base`, `centre`: on the plan, in its own units; `steps` in seconds of the match; `known`: places read elsewhere (the opened map), in units of the game
 * @returns {Place[][]} one list for each stretch, in units of the plan
 */
export function trailOf({ ground: g, base, centre, lives, steps, known = [], seats = [], opens }) {
  const u = g.unit, x = base[0] / u, y = base[1] / u, looks = [...outlook(g, x, y, Math.atan2(centre[1] - base[1], centre[0] - base[0]))], out = [];
  for (const [a, b] of lives) {
    // The first moments are a flight from the base to somewhere in front of it.
    let last = /** @type {any} */ ({ t: a, x, y, look: null, wide: SHORTER, fan: 3, looks });
    const parts = stretches(steps.filter((s) => s.t > a && s.t <= b), a, opens);
    parts.forEach(({ steps: l, flew, left }, i) => {
      const t0 = l[0].t - l[0].dt, t1 = l.at(-1).t, next = parts[i + 1]?.steps[0].t ?? b + 0.5, wait = t0 - last?.t;
      // Nobody was looking when that life began: they may be anywhere by now (1.9.8).
      let from = flew || !last || wait > (i ? STAYS : BEGINS) ? null : i ? { ...last, wide: last.wide + 0.4 + 1.3 * wait, fan: 0.15 + 0.1 * wait } : last;
      const late = flew ? seats.filter((s) => s.t <= left + 0.3 && s.t > left - STALE && s.places.length) : [], seat = late.findLast((s) => s.sure) ?? late.at(-1);
      if (seat) from = { t: t0, ...seat.places[0], look: null, wide: LANDS, fan: 3, places: seat.places };
      from = known.findLast((k) => k.t <= t0 + 0.2 && k.t > (flew ? t0 - 0.3 : i ? parts[i - 1].steps.at(-1).t - 0.2 : a)) ?? from;
      // What nobody looked at after the return is as lost as any other moment.
      const gone = from === last && !i && wait > 0.3 ? [{ ...l[0], t: t0, dt: wait, turn: 0, right: 0, ahead: 0, tilt: l[0].from, sure: 0, ways: null }] : [];
      const way = wayBetween(g, legsOf([...gone, ...l]), from, known.find((k) => k.t >= t1 - 0.2 && k.t < next) ?? null);
      last = way.length ? way.at(-1) : null;
      if (way.length > 1) out.push(way.filter((_, k) => k % 2 === 0 || k === way.length - 1).map((p) => ({ ...p, x: p.x * u, y: p.y * u, wide: p.wide * u })));
    });
  }
  return out;
}

/** The lives of one place, from the film. @param {{ len: number, down: [number, number][][], blind?: [number, number][] }} film @param {number} k @returns {[number, number][]} */
export function livesOf(film, k) {
  const out = [], lost = film.blind ?? [];
  let from = 0;
  for (const [a, b] of film.down[k]) {
    if (a > from) out.push([from, a]);
    from = b;
  }
  if (film.len > from) out.push([from, film.len]);
  // A life whose start nobody saw has no place to be followed from.
  return out.filter(([a, b]) => b - a > 1.5 && !lost.some(([x, y]) => x <= a + 0.5 && y > a + 3));
}

/** As it is kept: five whole numbers for each place, one list for each stretch. @param {Place[][]} trail @returns {number[][]} */
export const packed = (trail) => trail.map((l) => l.flatMap((p) => [Math.round(p.t * 10), Math.round(p.x * 10), Math.round(p.y * 10), ((Math.round((p.look * 180) / Math.PI) % 360) + 360) % 360, Math.min(9999, Math.round(p.wide * 10))]));
/** Where the trail is at `t`. @param {number[][] | null | undefined} trail as it is kept @returns {{ x: number, y: number, look: number, wide: number } | null} `look` in degrees, `wide` in units of the plan */
export function onTrail(trail, t) {
  const at = t * 10;
  for (const l of trail ?? []) {
    const n = l.length / 5;
    if (at < l[0] - 1 || at > l[(n - 1) * 5] + 1) continue;
    let i = 0;
    while (i < n - 2 && l[(i + 1) * 5] <= at) i++;
    const a = i * 5, b = Math.min(n - 1, i + 1) * 5, k = l[b] > l[a] ? Math.min(1, Math.max(0, (at - l[a]) / (l[b] - l[a]))) : 0, mix = (j) => l[a + j] + (l[b + j] - l[a + j]) * k, turn = ((l[b + 3] - l[a + 3] + 540) % 360) - 180;
    return { x: mix(1) / 10, y: mix(2) / 10, look: (l[a + 3] + turn * k + 360) % 360, wide: mix(4) / 10 };
  }
  return null;
}
