// The player's own pictures for the screen given to OBS (1.9.7), in the look tab: a template to draw on for each part, and the file put back in its place.
import { h, mount } from "../dom.js";
import { api } from "../api.js";
import { L } from "./common.js";
import { PARTS, partsOf } from "../skin.js";
import { picture, readSkin, SkinError } from "../skin_import.js";
import { S } from "./studio_parts.js";

const TAKES = ".svg,.png,.jpg,.jpeg,.webp,.gif,.webm,.mp4,image/svg+xml,image/png,image/jpeg,image/webp,image/gif,video/webm,video/mp4";
const K = (k, v) => S(`skin.${k}`, v);
/** The words the engine gives back for a skin it does not keep. */
const REFUSED = { skin_type: "type", skin_big: "big", skin_bad: "bad", skin_many: "many", not_found: "bad" };

/** @param {() => any} now @param {(next: any) => void} take the studio as the engine gives it back @param {(view: string) => void} see */
export function skinCard(now, take, see) {
  const el = h("section", { class: "card st-skins" }), note = h("p", { class: "st-msg", role: "status" });
  let busy = null, told = 0, words = null, was = "";
  const say = (text, bad = false) => {
    mount(note, text);
    note.classList.toggle("bad", bad);
    clearTimeout(told);
    if (text) told = setTimeout(() => mount(note), 12_000);
  };
  const wrong = (e, part = null) => {
    const code = e instanceof SkinError ? e.code : REFUSED[e?.code] ?? null, p = part && PARTS[part];
    if (!code) console.error("a look was not kept", e);
    say(K(`e.${code ?? "bad"}`, { ...(e.more ?? {}), mb: e.more?.mb ?? 25, pw: p?.w, ph: p?.h }), true);
  };
  const worn = () => now().skins.find((x) => x.id === now().show.look.skin) ?? null;
  const post = async (path, body = {}) => {
    const r = await api.post(`/api/studio${path}`, body);
    take(r);
    return r;
  };
  const doing = (fn, part = null) => async (...a) => {
    if (busy) return;
    busy = part ?? "all";
    try {
      await fn(...a);
    } catch (e) {
      wrong(e, part);
    }
    busy = null;
    draw(true);
  };

  /** The file goes where it belongs: in the look in use, or in a first one of the player's own. */
  const put = (part) => doing(async (file) => {
    if (!file) return;
    say(K("reading"));
    draw(true);
    const got = await readSkin(file, part), id = worn()?.id ?? (await post("/skins", { make: true })).made, form = new FormData();
    form.append("about", JSON.stringify({ zones: got.zones, from: got.from }));
    for (const [layer, blob] of Object.entries(got.layers)) form.append(layer, blob, layer);
    const res = await fetch(`/api/studio/skins/${id}/${part}`, { method: "POST", headers: { "x-splats": "1" }, body: form }), d = await res.json();
    if (!res.ok) throw Object.assign(new Error(d.code), { code: d.code });
    take(d);
    see(PARTS[part].view);
    say(got.linked ? K("e.linked", { n: got.linked }) : "", got.linked > 0);
  }, part);
  const asPicture = (part) => doing(async () => {
    words ??= await api.get("/api/studio/template/words");
    const url = URL.createObjectURL(await picture(part, words)), a = h("a", { href: url, download: `SPLATS ${K(`part.${part}`)}.png` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, part);

  /** What a part looks like, in small: the player's layers with the colours of the teams, or the template. */
  function small(part, p) {
    const s = now().show, inks = { a: s.a.color, b: s.b.color, winner: s.a.color, accent: "var(--win)" }, art = (url) => (/\.(webm|mp4)$/.test(url) ? h("video", { src: url, muted: true, autoplay: true, loop: true, playsinline: true }) : h("img", { src: url, alt: "", loading: "lazy" }));
    if (!p) return h("img", { class: "tpl", src: `/api/studio/template/${part}.svg`, alt: "", loading: "lazy" });
    return [p.layers.under ? art(p.layers.under) : null, ["a", "b", "winner", "accent"].map((k) => (p.layers[k] ? h("i", { style: { background: inks[k], "-webkit-mask-image": `url("${p.layers[k]}")`, "mask-image": `url("${p.layers[k]}")` } }) : null)), p.layers.over ? art(p.layers.over) : null];
  }
  function tile(part) {
    const p = worn()?.parts[part] ?? null, { w, h: tall, view } = PARTS[part], n = p ? Object.keys(p.zones).length : 0, own = busy === part;
    const file = h("input", { type: "file", accept: TAKES, class: "sr-only", tabindex: "-1", "aria-hidden": "true", onChange: () => put(part)(file.files[0]) });
    const over = (on) => (e) => {
      e.preventDefault();
      box.classList.toggle("over", on);
    };
    const box = h("article", { class: ["st-part", p ? "on" : null, own ? "busy" : null], onDragover: over(true), onDragleave: over(false), onDrop: (e) => {
      over(false)(e);
      put(part)(e.dataTransfer?.files[0]);
    } },
      h("button", { type: "button", class: ["st-partpic", w / tall > 3 ? "flat" : null], "aria-label": K(`part.${part}`), onClick: () => see(view) }, h("span", { style: { aspectRatio: `${w} / ${tall}` } }, small(part, p))),
      h("div", { class: "st-partname" }, h("strong", {}, K(`part.${part}`)), h("small", { class: "num" }, p ? (p.from === "drawing" && n ? K(n === 1 ? "drawingOne" : "drawing", { n }) : K(p.from === "moving" ? "moving" : "picture")) : K("size", { w, h: tall }))),
      h("div", { class: "st-inline" }, h("a", { class: "btn-small", href: `/api/studio/template/${part}.svg`, download: "" }, K("svg")), h("button", { type: "button", class: "btn-small", disabled: !!busy, onClick: asPicture(part) }, K("png"))),
      h("div", { class: "st-inline" }, file, h("button", { type: "button", class: ["btn-small", p ? null : "primary"], disabled: !!busy, onClick: () => file.click() }, own ? K("reading") : K(p ? "change" : "put")),
        p ? h("button", { type: "button", class: "link-btn", disabled: !!busy, onClick: doing(() => post(`/skins/${worn().id}/${part}`, { remove: true }), part) }, K("drop")) : null),
      p && n ? h("label", { class: "st-partink" }, h("span", {}, K("ink")), h("input", { type: "color", value: (p.ink ?? "#FFFFFF").toLowerCase(), onChange: (e) => doing(() => post(`/skins/${worn().id}/${part}`, { ink: e.target.value }), part)() }),
        p.ink ? h("button", { type: "button", class: "link-btn", onClick: doing(() => post(`/skins/${worn().id}/${part}`, { ink: null }), part) }, K("auto")) : null) : null);
    return box;
  }

  function draw(force = false) {
    const d = now(), s = worn(), key = JSON.stringify([d.skins, d.show.look.skin, d.show.kind, d.show.a.color, d.show.b.color]);
    if (!force && key === was) return;
    // A name being typed, a colour being chosen: they stay.
    if (!force && el.contains(document.activeElement) && document.activeElement.matches("input")) return;
    was = key;
    const open = h("input", { type: "file", accept: ".zip,application/zip", class: "sr-only", tabindex: "-1", "aria-hidden": "true", onChange: () => doing(async () => open.files[0] && take(await api.upload("/api/studio/skins/open", open.files[0])))() });
    const chip = (id, name) => h("button", { type: "button", role: "radio", "aria-checked": String((d.show.look.skin && s ? s.id : null) === id), disabled: !!busy, onClick: doing(() => post("/skins", { id })) }, name);
    const name = s ? h("input", { class: "input st-skinname", type: "text", maxlength: 40, value: s.name, "aria-label": K("name"), onChange: () => doing(() => post("/skins", { id: s.id, name: name.value }))() }) : null;
    mount(el, h("div", { class: "between" }, h("h2", {}, K("title")), h("div", { class: "st-inline" }, open, h("button", { type: "button", class: "btn-small", disabled: !!busy, onClick: () => open.click() }, K("open")), h("a", { class: "btn-small", href: "/api/studio/templates.zip", download: "" }, K("all")))),
      h("p", { class: "muted set-help" }, K("help")),
      h("div", { class: "st-seg st-skinpick", role: "radiogroup", "aria-label": K("title") }, chip(null, K("original")), d.skins.map((x) => chip(x.id, x.name || K("mine"))), h("button", { type: "button", class: "st-new", disabled: !!busy, onClick: doing(() => post("/skins", { make: true })) }, `+ ${K("make")}`)),
      s ? h("div", { class: "st-inline st-skinbar" }, name, h("a", { class: "btn-small", href: `/api/studio/skins/${s.id}.zip`, download: "" }, K("save")), h("button", { type: "button", class: "link-btn", onClick: () => confirm(K("removeSure")) && doing(() => post("/skins", { id: s.id, remove: true }))() }, K("remove")),
        h("small", { class: "muted num" }, K("weight", { n: Math.max(0.1, s.bytes / 1_000_000).toLocaleString(L(), { maximumFractionDigits: 1 }) }))) : null,
      note, h("div", { class: "st-parts" }, partsOf(d.show.kind).map(tile)), h("p", { class: "muted small-note" }, K("formats")));
  }
  return { el, draw };
}
