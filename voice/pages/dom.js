// A page without a window (1.9.2): just enough of the browser's document for SPLATS's own pages (app/ui) to be built and
// read by the voice, with the window closed or not. Nothing is drawn: no layout, no style, no picture.
// deno-lint-ignore-file no-this-alias -- climbing from a node to its parents starts from the node itself
class Nod {
  constructor() {
    this.childNodes = [];
    this.parentNode = null;
  }
  get parentElement() { return this.parentNode; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get nextSibling() { const l = this.parentNode?.childNodes ?? []; return l[l.indexOf(this) + 1] ?? null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === globalThis.document.documentElement; }
  put(at, list) {
    for (const x of list) {
      const c = x instanceof Nod ? x : new Txt(String(x));
      if (c instanceof Fragment) {
        const n = c.childNodes.length;
        this.put(at, [...c.childNodes]);
        at += n;
        continue;
      }
      c.remove();
      this.childNodes.splice(at++, 0, c);
      c.parentNode = this;
    }
  }
  append(...l) { this.put(this.childNodes.length, l); }
  appendChild(c) { this.append(c); return c; }
  prepend(...l) { this.put(0, l); }
  insertBefore(c, ref) { this.put(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, [c]); return c; }
  before(...l) { this.parentNode?.put(this.parentNode.childNodes.indexOf(this), l); }
  after(...l) { this.parentNode?.put(this.parentNode.childNodes.indexOf(this) + 1, l); }
  removeChild(c) { c.remove(); return c; }
  remove() {
    const p = this.parentNode, i = p ? p.childNodes.indexOf(this) : -1;
    if (i >= 0) p.childNodes.splice(i, 1);
    this.parentNode = null;
  }
  replaceWith(...l) {
    const p = this.parentNode;
    if (!p) return;
    const i = p.childNodes.indexOf(this);
    this.remove();
    p.put(i, l);
  }
  replaceChildren(...l) { for (const c of [...this.childNodes]) c.remove(); this.append(...l); }
  contains(x) { for (let n = x; n; n = n.parentNode) if (n === this) return true; return false; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(v) { this.replaceChildren(...(v === "" || v == null ? [] : [String(v)])); }
  addEventListener(type, f) { ((this.on ??= {})[type] ??= []).push(f); }
  removeEventListener(type, f) { if (this.on?.[type]) this.on[type] = this.on[type].filter((x) => x !== f); }
  dispatchEvent(e) {
    e.target ??= this;
    for (let n = this; n; n = n.parentNode) for (const f of n.on?.[e.type] ?? []) (f.handleEvent ?? f).call(n, e);
    return true;
  }
}
class Txt extends Nod {
  constructor(s) { super(); this.data = s; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}
class Fragment extends Nod {}

/** One simple selector: tag, #id, .class, [attribute=value], :not(...). */
function simple(sel) {
  const m = /^([\w-]+|\*)?((?:#[\w-]+|\.[\w-]+|\[[^\]]+\]|:[\w-]+(?:\([^)]*\))?)*)$/.exec(sel);
  if (!m) return () => false;
  const tests = (m[2].match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|:[\w-]+(?:\([^)]*\))?/g) ?? []).map((p) => {
    if (p[0] === "#") return (e) => e.id === p.slice(1);
    if (p[0] === ".") return (e) => e.classList.contains(p.slice(1));
    if (p[0] === "[") {
      const [, k, op, v] = /^\[([\w-]+)([~|^$*]?=)?["']?(.*?)["']?\]$/.exec(p);
      return (e) => (!op ? e.hasAttribute(k) : op === "^=" ? !!e.getAttribute(k)?.startsWith(v) : op === "*=" ? !!e.getAttribute(k)?.includes(v) : e.getAttribute(k) === v);
    }
    if (p.startsWith(":not(")) { const f = simple(p.slice(5, -1)); return (e) => !f(e); }
    if (p === ":checked") return (e) => e.checked || e.selected;
    return () => p !== ":hover" && p !== ":focus-visible" && p !== ":focus";
  });
  return (e) => (!m[1] || m[1] === "*" || e.localName === m[1].toLowerCase()) && tests.every((f) => f(e));
}
const chosen = new Map();
/** Several selectors, each a chain of simple ones (what is between them, ">" or a space, does not matter here). */
function matcher(sel) {
  const known = chosen.get(sel);
  if (known) return known;
  const all = sel.split(",").map((s) => s.trim().split(/\s*>\s*|\s+/).filter(Boolean).map(simple));
  const f = (e) => all.some((chain) => {
    if (!chain.length || !chain.at(-1)(e)) return false;
    let i = chain.length - 2;
    for (let n = e.parentNode; i >= 0 && n instanceof Elem; n = n.parentNode) if (chain[i](n)) i--;
    return i < 0;
  });
  chosen.set(sel, f);
  return f;
}
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

class Elem extends Nod {
  constructor(tag) {
    super();
    this.localName = tag.toLowerCase();
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.scrollTop = this.scrollLeft = 0;
    const style = { setProperty: (k, v) => (style[k] = v), removeProperty: (k) => delete style[k], getPropertyValue: (k) => style[k] ?? "" };
    this.style = style;
    this.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === "string" ? this.attrs.get(`data-${kebab(k)}`) : undefined),
      set: (_, k, v) => (this.attrs.set(`data-${kebab(k)}`, String(v)), true),
      deleteProperty: (_, k) => (this.attrs.delete(`data-${kebab(k)}`), true),
    });
    const now = () => (this.attrs.get("class") ?? "").split(/\s+/).filter(Boolean), put = (l) => this.attrs.set("class", [...new Set(l)].join(" "));
    this.classList = {
      contains: (c) => now().includes(c), add: (...c) => put([...now(), ...c]), remove: (...c) => put(now().filter((x) => !c.includes(x))),
      toggle: (c, on) => {
        const want = on ?? !now().includes(c);
        put(want ? [...now(), c] : now().filter((x) => x !== c));
        return want;
      },
    };
  }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
    if (k === "value") this.typed = String(v);
    if (k === "checked") this.checked = true;
  }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); if (k === "checked") this.checked = false; }
  toggleAttribute(k, on) { if (on ?? !this.attrs.has(k)) this.attrs.set(k, ""); else this.attrs.delete(k); }
  get children() { return this.childNodes.filter((c) => c instanceof Elem); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  get nextElementSibling() { const l = this.parentNode?.children ?? []; return l[l.indexOf(this) + 1] ?? null; }
  get options() { return this.querySelectorAll("option"); }
  get value() {
    if (this.localName === "select") return this.typed ?? (this.options.find((o) => o.selected) ?? this.options[0])?.value ?? "";
    return this.typed ?? (this.localName === "option" ? this.textContent : "");
  }
  set value(v) { this.typed = String(v); }
  set innerHTML(_) { this.replaceChildren(); }
  querySelectorAll(sel) {
    const f = matcher(sel), out = [], go = (n) => {
      for (const c of n.childNodes) if (c instanceof Elem) f(c) && out.push(c), go(c);
    };
    go(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  matches(sel) { return matcher(sel)(this); }
  closest(sel) { const f = matcher(sel); for (let n = this; n instanceof Elem; n = n.parentNode) if (f(n)) return n; return null; }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600 }; }
  click() { this.dispatchEvent({ type: "click", currentTarget: this, preventDefault() {}, stopPropagation() {} }); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  animate() { return { finished: Promise.resolve(), cancel() {}, onfinish: null }; }
  getContext() { return new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : () => ({ addColorStop() {} })), set: () => true }); }
  getTotalLength() { return 100; }
  getBBox() { return { x: 0, y: 0, width: 100, height: 20 }; }
  toBlob(f) { f(null); }
}
for (const k of ["focus", "blur", "scrollIntoView", "scrollTo", "select", "setPointerCapture", "releasePointerCapture", "setSelectionRange"]) Elem.prototype[k] = () => {};
for (const k of ["hidden", "disabled", "selected", "open"]) Object.defineProperty(Elem.prototype, k, { get() { return this.attrs.has(k); }, set(v) { this.toggleAttribute(k, !!v); } });
for (const [k, attr] of [["id", "id"], ["className", "class"], ["href", "href"], ["src", "src"], ["title", "title"], ["type", "type"]]) {
  Object.defineProperty(Elem.prototype, k, { get() { return this.attrs.get(attr) ?? ""; }, set(v) { this.attrs.set(attr, String(v)); } });
}
for (const [k, v] of [["offsetWidth", 1000], ["clientWidth", 1000], ["scrollWidth", 1000], ["offsetHeight", 600], ["clientHeight", 600], ["scrollHeight", 600]]) Object.defineProperty(Elem.prototype, k, { get: () => v });

/** Makes this worker look like a window of SPLATS at `base`. */
export function pretend(base) {
  const g = globalThis, def = (k, v) => Object.defineProperty(g, k, { value: v, writable: true, configurable: true }), none = () => {};
  const html = new Elem("html"), body = new Elem("body");
  html.append(new Elem("head"), body);
  const store = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear() };
  };
  class Watch { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  def("Node", Nod);
  def("Element", Elem);
  def("HTMLElement", Elem);
  def("Text", Txt);
  def("document", {
    documentElement: html, body, head: html.firstChild, activeElement: body, hidden: false, visibilityState: "visible", title: "SPLATS", fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]) },
    createElement: (t) => new Elem(t), createElementNS: (_, t) => new Elem(t), createTextNode: (s) => new Txt(String(s)), createDocumentFragment: () => new Fragment(),
    getElementById: (id) => html.querySelector(`#${id}`), querySelector: (s) => html.querySelector(s), querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener: none, removeEventListener: none, dispatchEvent: none, execCommand: none,
  });
  def("location", { hash: "#/home", search: "", pathname: "/", href: base, origin: base.replace(/\/$/, ""), host: new URL(base).host, reload: none, assign: none, replace: none });
  def("localStorage", store());
  def("sessionStorage", store());
  def("history", { replaceState: none, pushState: none, back: none });
  def("matchMedia", () => ({ matches: false, addEventListener: none, removeEventListener: none }));
  for (const k of ["ResizeObserver", "IntersectionObserver", "MutationObserver"]) def(k, Watch);
  def("requestAnimationFrame", (f) => setTimeout(() => f(performance.now()), 0));
  def("cancelAnimationFrame", (i) => clearTimeout(i));
  def("getComputedStyle", () => ({ getPropertyValue: () => "" }));
  for (const [k, v] of [["innerWidth", 1280], ["innerHeight", 900], ["devicePixelRatio", 1]]) def(k, v);
  for (const k of ["scrollTo", "scrollBy", "dispatchEvent"]) def(k, none);
  def("EventSource", class { addEventListener() {} close() {} });
  def("Image", class extends Elem { constructor() { super("img"); } });
  def("CSS", { escape: (s) => s });
  def("window", g);
  def("confirm", () => false);
  def("alert", none);
  return body;
}
