// Deep Cut's own banter in the ticker (1.2): short original conversations written for SPLATS, in the
// spirit of the three hosts — Shiver composed and demanding, Frye bold and always hungry, Big Man calm, who
// speaks in his own sound with the meaning in brackets. Not the game's lines. Texts: deepcut.<id>.<n>.
// Which ones can play depends on the hour, the day and the time of year; the id's letters say when.

/** When each family of conversations can play, and how much it is preferred when it can. */
const WHEN = {
  // The hour first: on an ordinary weekday, about three draws in four are of the hour, one in ten is anytime
  // (g) and the rest goes to the day and the season. Each time slot weighs about 60 in all, whatever its
  // number of conversations (m, e: 6 · n: 5 · d, a, l: 4). The seasons follow one another without overlap
  // and weigh about 12 each (spr, aut, win: 3 · sum: 4). Days and events on top keep their own weights.
  m: { hours: [6, 11], weight: 10 },
  d: { hours: [11, 14], weight: 15 },
  a: { hours: [14, 18], weight: 15 },
  e: { hours: [18, 23], weight: 10 },
  n: { hours: [23, 2], weight: 12 },
  l: { hours: [2, 6], weight: 15 },
  mon: { days: [1], weight: 4 },
  fri: { days: [5], hours: [17, 24], weight: 5 },
  sat: { days: [6], weight: 4 },
  sun: { days: [0], weight: 4 },
  ny: { dates: [[12, 31], [1, 2]], weight: 10 },
  jan: { dates: [[1, 3], [1, 31]], weight: 4 },
  val: { dates: [[2, 13], [2, 15]], weight: 10 },
  apr: { dates: [[4, 1], [4, 1]], weight: 14 },
  spr: { dates: [[3, 20], [6, 20]], weight: 4 },
  sum: { dates: [[6, 21], [9, 21]], weight: 3 },
  bts: { dates: [[9, 1], [9, 7]], weight: 8 },
  aut: { dates: [[9, 22], [11, 30]], weight: 4 },
  hal: { dates: [[10, 25], [11, 1]], weight: 10 },
  win: { dates: [[12, 1], [3, 19]], weight: 4 },
  xmas: { dates: [[12, 20], [12, 26]], weight: 10 },
  ss: { season: "start", weight: 6 },
  se: { season: "end", weight: 6 },
  g: { weight: 0.3 },
};

const S = "shiver", F = "frye", B = "bigman";
const chat = (id, ...who) => ({ id, who });

export const CHATS = [
  // Morning
  chat("m1", S, F, B), chat("m2", F, S, B), chat("m3", B, S, F), chat("m4", S, F, S), chat("m5", F, B, S), chat("m6", S, B, F),
  // Midday
  chat("d1", F, S, B), chat("d2", S, F, B), chat("d3", B, F, S), chat("d4", F, S, F),
  // Afternoon
  chat("a1", S, F, B), chat("a2", F, B, S), chat("a3", B, S, F), chat("a4", S, F, B),
  // Evening
  chat("e1", F, S, B), chat("e2", S, F, B), chat("e3", B, F, S), chat("e4", F, S, F), chat("e5", S, B, F), chat("e6", F, B, S),
  // Night (23 h – 2 h): the gentle nudges to stop
  chat("n1", F, S, B), chat("n2", S, F, B), chat("n3", B, F, S), chat("n4", F, B, S), chat("n5", S, F, B),
  // Late night (2 h – 6 h)
  chat("l1", B, S, F), chat("l2", F, S, B), chat("l3", S, B, F), chat("l4", F, B, S),
  // Days of the week
  chat("mon1", S, F, B), chat("mon2", F, S, B), chat("mon3", B, S, F),
  chat("fri1", F, S, B), chat("fri2", S, F, B), chat("fri3", B, F, S),
  chat("sat1", F, S, B), chat("sat2", S, B, F),
  chat("sun1", B, S, F), chat("sun2", S, F, B), chat("sun3", F, B, S),
  // Times of the year
  chat("ny1", F, S, B), chat("ny2", S, F, B), chat("ny3", B, S, F),
  chat("jan1", S, F, B), chat("jan2", F, B, S),
  chat("val1", F, S, B), chat("val2", B, F, S),
  chat("apr1", F, S, B), chat("apr2", S, F, B),
  chat("spr1", F, S, B), chat("spr2", S, B, F), chat("spr3", B, F, S),
  chat("sum1", F, S, B), chat("sum2", S, F, B), chat("sum3", B, S, F), chat("sum4", F, B, S),
  chat("bts1", S, F, B), chat("bts2", F, S, B),
  chat("aut1", S, F, B), chat("aut2", F, B, S), chat("aut3", B, S, F),
  chat("hal1", F, S, B), chat("hal2", S, F, B), chat("hal3", B, F, S),
  chat("win1", F, S, B), chat("win2", S, B, F), chat("win3", B, F, S),
  chat("xmas1", F, S, B), chat("xmas2", S, F, B), chat("xmas3", B, S, F),
  // Game seasons: the first and the last week
  chat("ss1", S, F, B), chat("ss2", F, S, B), chat("se1", S, F, B), chat("se2", B, S, F),
  // Any time
  chat("g1", S, F, B), chat("g2", F, S, B), chat("g3", B, F, S), chat("g4", F, S, B), chat("g5", S, F, B),
  chat("g6", F, B, S), chat("g7", S, B, F), chat("g8", B, S, F), chat("g9", F, S, B), chat("g10", S, F, B),
  chat("g11", F, S, B), chat("g12", B, F, S), chat("g13", S, F, B), chat("g14", F, B, S), chat("g15", S, B, F),
  chat("g16", F, S, B), chat("g17", B, S, F), chat("g18", S, F, B), chat("g19", F, S, B), chat("g20", B, F, S),
  chat("g21", S, F, B), chat("g22", F, B, S), chat("g23", B, S, F), chat("g24", S, F, B), chat("g25", F, S, B), chat("g26", B, F, S),
];

const familyOf = (id) => /^([a-z]+)\d+$/.exec(id)?.[1] ?? "g";
const md = (d) => (d.getMonth() + 1) * 100 + d.getDate();

function inHours(h, [from, to]) {
  return from <= to ? h >= from && h < to : h >= from || h < to;
}

function inDates(d, [[m1, d1], [m2, d2]]) {
  const x = md(d), a = m1 * 100 + d1, b = m2 * 100 + d2;
  return a <= b ? x >= a && x <= b : x >= a || x <= b;
}

/** First or last 7 days of a game season (seasons start in March, June, September and December). */
function inSeasonEdge(d, edge) {
  const m = d.getMonth() + 1;
  if (edge === "start") return [3, 6, 9, 12].includes(m) && d.getDate() <= 7;
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return [2, 5, 8, 11].includes(m) && d.getDate() > last - 7;
}

function fits(rule, d) {
  if (rule.hours && !inHours(d.getHours(), rule.hours)) return false;
  if (rule.days && !rule.days.includes(d.getDay())) return false;
  if (rule.dates && !inDates(d, rule.dates)) return false;
  if (rule.season && !inSeasonEdge(d, rule.season)) return false;
  return true;
}

/** The conversations that can play at this local time, in the order of CHATS. */
export function eligibleChats(d = new Date()) {
  return CHATS.filter((c) => fits(WHEN[familyOf(c.id)] ?? WHEN.g, d));
}

/**
 * One conversation for now: those of the moment weigh more than the anytime ones, and the recent ones are left
 * out until every one has played. rnd: a number in [0, 1).
 */
export function pickChat(d = new Date(), recent = [], rnd = Math.random) {
  const all = eligibleChats(d);
  const fresh = all.filter((c) => !recent.includes(c.id));
  const pool = fresh.length ? fresh : all;
  const weight = (c) => (WHEN[familyOf(c.id)] ?? WHEN.g).weight;
  const total = pool.reduce((a, c) => a + weight(c), 0);
  let x = rnd() * total;
  for (const c of pool) {
    x -= weight(c);
    if (x < 0) return c.id;
  }
  return pool[pool.length - 1].id;
}

export const chatById = (id) => CHATS.find((c) => c.id === id) ?? null;
