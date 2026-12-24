// What a page of SPLATS says (1.9.2): its titles, and under each one its lines, a list of pieces ("Zones", "52 %"). Used on
// the pages built without a window (worker.js) and on the one on screen (../pilot.js): both have the same elements.
const HEADS = "h1,h2,h3,h4,summary", SKIP = new Set(["svg", "script", "style", "option", "select", "input", "canvas", "img", "textarea"]);
const WIDE = new Set(["div", "p", "li", "tr", "section", "article", "ul", "ol", "table", "tbody", "thead", "h1", "h2", "h3", "h4", "button", "details", "summary", "dl", "dt", "dd", "figure", "header", "footer", "label", "a"]);
/** Not part of what the page says: its filters, its tabs, its legends, what is only there for a phone, messages on top of it. */
const OUT = ["fbar-wrap", "mx-tabs", "ach-seg", "img-fallback", "mb-m", "toasts", "search-results", "gb", "pal", "v-n", "fat-legend", "ink-legend", "leg", "loss-legend", "mm-legend", "mm-foot", "ach-go", "bub"];
const isEl = (n) => n.localName !== undefined && n.localName !== null, kids = (n) => [...n.childNodes];
export const clean = (s) => String(s ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const hides = (n) => isEl(n) && (SKIP.has(n.localName) || n.hidden || n.getAttribute("aria-hidden") === "true" || OUT.some((c) => n.classList.contains(c)));
/** The text of an element, its pieces apart. */
export const flat = (n) => (!isEl(n) ? n.data ?? n.textContent ?? "" : hides(n) ? "" : clean(kids(n).map(flat).filter((s) => clean(s)).join(" ")));

/** A small thing to click ("Show all", "Next"): not something the page says. A whole line that opens a match is. */
const isButton = (x) => (x.localName === "button" || x.localName === "a") && !x.classList.contains("pt") && (x.classList.contains("btn-small") || !/\d/.test(flat(x))) && flat(x).split(" ").length < 6;
/** Pieces that go together ("64 %" and "Match point") when there are several such groups side by side. */
const isGroup = (x) => kids(x).filter((c) => isEl(c) && !hides(c) && flat(c)).length > 1;
const isCell = (x) => isGroup(x) && !!x.parentNode && kids(x.parentNode).filter((c) => isEl(c) && !hides(c) && isGroup(c)).length > 2;

function lines(nodes, stop) {
  const out = [];
  let cur = [];
  const cut = () => {
    const s = cur.map(clean).filter(Boolean);
    if (s.length) out.push(s);
    cur = [];
  };
  const go = (x) => {
    if (!isEl(x)) return void cur.push(x.data ?? "");
    if (hides(x) || stop(x) || isButton(x)) return;
    if (x.localName === "td" || x.localName === "th") return void cur.push(flat(x) || "—");
    const wide = WIDE.has(x.localName) || isCell(x);
    if (wide) cut();
    kids(x).forEach(go);
    if (wide) cut();
  };
  nodes.forEach(go);
  cut();
  return out;
}

/** Every title of the page with its lines; `el` is where it stands. */
export function blocks(root) {
  const heads = [...root.querySelectorAll(HEADS)].filter((x) => !x.closest(".fbar-wrap") && !hides(x) && flat(x));
  // The tiles of Performance are buttons: their title is their first piece.
  for (const tile of root.querySelectorAll(".pt")) if (!heads.some((h) => tile.contains(h)) && tile.children[0]) heads.push(tile.children[0]);
  const has = (n) => isEl(n) && heads.some((h) => n.contains(h));
  const all = heads.map((head) => {
    let box = head;
    while (box.parentNode && box !== root && box.parentNode !== root && !heads.some((h) => h !== head && box.parentNode.contains(h))) box = box.parentNode;
    const nodes = box === head ? [] : [box];
    // A title and its paragraphs beside other titles: until the next one.
    if (box === head || !lines([box], (x) => x === head).length) for (let n = box.nextSibling; n && !has(n); n = n.nextSibling) nodes.push(n);
    return { title: flat(head), lines: lines(nodes, (x) => x === head), el: head };
  });
  // A title that only holds others ("Match X: solo or duo", then "Solo" and "Duo"): a line for each of them.
  const level = (b) => Number(/^h([1-4])$/.exec(b.el.localName)?.[1] ?? 9);
  all.forEach((b, i) => {
    if (b.lines.length || level(b) === 1 || level(b) === 9) return;
    for (let k = i + 1; k < all.length && level(all[k]) > level(b); k++) if (all[k].lines.length) b.lines.push([all[k].title, ...all[k].lines.flat().slice(0, 6)]);
  });
  return all;
}
/** What can be clicked, by its name. */
export function buttons(root) {
  const seen = new Map();
  for (const b of root.querySelectorAll("button,a,summary,[role=button],[role=tab]")) {
    const name = clean(b.getAttribute("aria-label") || flat(b));
    if (name && name.length < 60 && !b.disabled && !seen.has(name)) seen.set(name, b);
  }
  return seen;
}
