// Any recording (1.9.5): choose one, SPLATS finds the matches in it, says which are yours, and reads the others as well. A match that is
// not in the history has its page here, with the same film, notes, drawings and views.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, replayLine } from "./common.js";
import { emptyState } from "./states.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { filmBlock } from "./film.js";
import { cast } from "./film_parts.js";
import { failure } from "../film_queue.js";
import { asKnown, readAny, scanVideo } from "../film_scan.js";
import { videoSetup } from "./video_setup.js";
import { videoTabs } from "./video_tabs.js";
import { stagesWithPlan } from "./film_plan.js";
import { holds } from "../stream_session.js";
import { proLink } from "./stream.js";

const RULES = ["turf", "zones", "tower", "rainmaker", "clams"];
let stop = () => {};

export async function render(root, ctx, key) {
  stop();
  stop = () => {};
  if (key) return await one(root, ctx, key);
  const pc = !ctx.status?.readOnly;
  const [set, seen] = await Promise.all([ctx.api.get("/api/videos"), ctx.api.get("/api/watched")]);
  const box = h("section", { class: "card wt" }), list = h("div", {}), head = h("div", { class: "page-head" }, h("h1", {}, t("watch.title")), videoTabs("watch"));
  mount(root, head, pc ? box : null, list);
  if (pc) scanBox(ctx, box, set, () => render(root, ctx));
  watchedList(ctx, list, seen.items);
  return () => stop();
}

/** Choose a recording, look for its matches, read them. */
function scanBox(ctx, box, set, again) {
  const pick = h("select", { class: "input", "aria-label": t("film.whichVideo") }), body = h("div", { class: "wt-found" }), go = h("button", { type: "button", class: "btn-small primary", onClick: () => scan() }, glyph("zoom", 16), t("watch.find"));
  let job = null, files = [], usual = null;
  // Whose video it is, when the player wants to follow them: their matches are kept together.
  const known = h("datalist", { id: "pros" }), of = h("input", { class: "input", maxlength: "24", list: "pros", placeholder: t("watch.ofPh"), "aria-label": t("watch.of"), autocomplete: "off" });
  ctx.api.get("/api/pros").then((r) => known.append(...r.players.map((p) => h("option", { value: p.name })))).catch(() => {});
  stop = () => job?.abort();
  if (!set.on || !set.folders.length) return mount(box, h("h2", {}, t("watch.any")), h("p", { class: "muted" }, t("watch.anyHelp")), videoSetup(ctx, set, again));
  mount(box, h("h2", {}, t("watch.any")), h("p", { class: "muted" }, t("watch.anyHelp")), h("div", { class: "fm-add-row" }, pick, go), h("label", { class: "wt-of" }, h("span", { class: "muted" }, t("watch.of")), of, known), body);
  ctx.api.get("/api/videos/list").then((r) => {
    files = r.files;
    mount(pick, files.map((f) => h("option", { value: f.id }, `${f.name} · ${fmtDateTime(f.at, L())}`)));
    go.disabled = !files.length;
    if (!files.length) mount(body, h("p", { class: "muted" }, t("film.noVideo")));
  }).catch(() => {});

  const progress = () => {
    const word = h("span", { role: "status" }), bar = h("i", {}), el = h("div", { class: "fm-reading" }, h("div", { class: "between" }, word, h("button", { type: "button", class: "btn-small", onClick: () => job?.abort() }, t("common.cancel"))), h("div", { class: "fm-bar" }, bar));
    return { el, say: (text, part) => {
      word.textContent = text;
      bar.style.width = `${Math.round(part * 100)}%`;
    } };
  };
  const oops = (e) => (e?.code === "stopped" ? null : h("p", { class: "error", role: "alert" }, failure(t, e?.code ?? String(e?.message ?? e))));

  async function scan() {
    const file = files.find((f) => f.id === pick.value);
    if (!file || job) return;
    job = new AbortController();
    go.disabled = true;
    const src = `/api/videos/${file.id}`, at = Date.parse(file.at) || null, p = progress(), rows = h("ul", { class: "wt-rows" }), said = h("div", {}, p.el), found = [];
    mount(body, said, rows);
    const line = (m) => {
      const what = h("div", { class: "wt-what" }), act = h("div", { class: "wt-act" }), li = h("li", {}, h("b", { class: "num" }, fmtDuration(m.from)), what, act);
      const names = (l) => h("div", { class: "wt-weapons" }, [0, 4].map((s) => h("span", {}, l.slice(s, s + 4).map((id) => {
        const w = m.art?.get(id);
        return weaponIcon(w?.weaponImg, w?.weaponName ?? "?", 30);
      }))));
      /** `quiet`: one of many, the page stays here. @returns whether to go on with the next one */
      const read = async (chosen = null, quiet = false) => {
        job = new AbortController();
        const q = progress(), go = (href) => (quiet ? void mount(act, h("span", { class: "tag-pill win" }, t("watch.kept1")), h("a", { class: "btn-small", href }, t("watch.see"))) : ctx.navigate(href));
        li.dataset.read = "1";
        mount(act, q.el);
        try {
          m.read ??= await readAny(src, m, m.rect, { signal: job.signal, at, length: file.len, onProgress: (x) => q.say(t("film.reading", { p: Math.round(x * 100) }), x) });
          const r = m.read, key = chosen ?? (r.sure ? r.found[0].key : null);
          // Played in a row by the same eight, and still not told apart: the player says which one it is.
          if (!key && chosen === null && r.found.length && r.found[0].score > 0.72) return void ask(r.found) ?? true;
          if (key) {
            const hit = r.found.find((x) => x.key === key);
            if (hit) told(hit);
            const d = await ctx.api.get(`/api/film/${encodeURIComponent(key)}`), k = asKnown(r, d, file.id);
            if (k?.film) await ctx.api.post(`/api/film/${encodeURIComponent(key)}`, { film: k.film });
            const keep = async (who) => {
              await ctx.api.post(`/api/film/${encodeURIComponent(key)}/views`, { views: [{ ...k.view, who }, ...(d.views ?? []).filter((x) => x.who !== who)] });
              go(`#/match/${encodeURIComponent(key)}`);
            };
            // The player's own recording, found by its time: nothing to add.
            if (!k || d.video?.id === file.id) return void go(`#/match/${encodeURIComponent(key)}`) ?? true;
            if (k.view.who !== null) return void await keep(k.view.who) ?? true;
            const c = cast(d), whose = h("select", { class: "input", "aria-label": t("film.whose"), onChange: () => whose.value && keep(whose.value === "top" ? "top" : Number(whose.value)) }, h("option", { value: "" }, t("film.whose")), d.players.map((x) => h("option", { value: String(x.ord) }, `${c.name(x.ord)} · ${x.weaponName}`)), h("option", { value: "top" }, t("film.top")));
            return void mount(act, whose) ?? true;
          }
          const name = of.value.trim(), place = r.who ?? holds(r.weapons, usual);
          if (r.who !== null) usual = r.weapons[r.who];
          const made = await ctx.api.post("/api/watched", { title: file.name.replace(/\.[^.]+$/, ""), duration: r.len, turf: r.turf, kind: r.kind, weapons: r.weapons, who: place ?? 0, ...(name && place !== null ? { names: Array.from({ length: 8 }, (_, k) => (k === place ? name : "")) } : {}), film: r.film, video: { id: file.id, start: r.start } });
          go(`#/watch/${made.key}`);
          return true;
        } catch (e) {
          delete li.dataset.read;
          mount(act, oops(e), h("button", { type: "button", class: "btn-small", onClick: () => read() }, t("watch.read")));
          return e?.code !== "stopped";
        } finally {
          job = null;
        }
      };
      const ask = (l) => mount(act, h("p", { class: "muted" }, t("watch.which")), l.slice(0, 4).map((x) => h("button", { type: "button", class: "btn-small", onClick: () => read(x.key) }, name(x))), h("button", { type: "button", class: "btn-small", onClick: () => read("") }, t("watch.none")));
      const name = (x) => [t(`rulesShort.${x.rule}`), x.stage, fmtDateTime(x.playedAt, L())].join(" · ");
      /** One of yours: which one, and its replay code when it has one. */
      const told = (x) => mount(what, names(m.weapons), h("strong", {}, name(x)), replayLine(x));
      if (m.sure) told(m.found[0]);
      else mount(what, names(m.weapons), h("span", { class: "muted" }, t(m.found.length && m.found[0].score > 0.72 ? "watch.maybe" : "watch.unknown")));
      mount(act, m.sure ? h("a", { class: "btn-small", href: `#/match/${encodeURIComponent(m.found[0].key)}` }, t("film.openMatch")) : null, h("button", { type: "button", class: "btn-small primary", onClick: () => read() }, t(m.sure ? "watch.addTo" : "watch.read")));
      li.read = read;
      return li;
    };
    try {
      const { armoury } = await import("../film_scan.js"), art = new Map((await armoury()).weapons.map((w) => [w.weaponId, w]));
      const { rect } = await scanVideo(src, { signal: job.signal, at, length: file.len, onProgress: (x) => p.say(t("watch.looking", { n: found.length }), x), onFound: (m) => found.push(m) }).then((r) => {
        // The buttons come once the search is over: one thing at a time on the recording.
        for (const m of r.matches) rows.append(line(Object.assign(m, { rect: r.rect, art })));
        return r;
      });
      const every = found.length > 1 ? h("button", { type: "button", class: "btn-small primary", onClick: async () => {
        every.disabled = true;
        for (const li of [...rows.children]) if (!li.dataset.read && !await li.read(null, true)) break;
        every.disabled = false;
        if (![...rows.children].some((li) => !li.dataset.read)) every.replaceWith(of.value.trim() ? h("a", { class: "btn-small primary", href: proLink("p", of.value.trim()) }, t("pro.page")) : "");
      } }, t("watch.all")) : null;
      mount(said, h("div", { class: "between" }, h("strong", {}, t(rect && found.length ? "watch.foundN" : "watch.nothing", { n: found.length })), every));
    } catch (e) {
      mount(said, oops(e));
    } finally {
      job = null;
      go.disabled = false;
    }
  }
}

function watchedList(ctx, el, items) {
  if (!items.length) return mount(el);
  mount(el, h("section", { class: "card" }, h("h2", {}, t("watch.kept")), h("ul", { class: "wt-kept" }, items.map((x) => h("li", {}, h("a", { href: `#/watch/${x.key}` },
    h("div", { class: "wt-weapons" }, [0, 4].map((s) => h("span", {}, x.weapons.slice(s, s + 4).map((w) => weaponIcon(w?.img, w?.name ?? "?", 26))))),
    h("strong", {}, x.title || t("watch.match")), h("span", { class: "muted" }, [t(`rulesShort.${x.rule}`), fmtDuration(x.duration), fmtDateTime(x.at, L())].join(" · "))))))));
}

/** One of the matches watched: what is known of it, to correct, and its film. */
async function one(root, ctx, key) {
  const d = await ctx.api.get(`/api/film/${encodeURIComponent(key)}`).catch(() => null), pc = !ctx.status?.readOnly;
  if (!d) return mount(root, h("section", { class: "card" }, emptyState({ title: t("watch.gone"), action: h("a", { class: "btn-small primary", href: "#/watch" }, t("watch.back")) })));
  const save = async (over) => {
    await ctx.api.post(`/api/watched/${key}`, over);
    await render(root, ctx, key);
  };
  const pick = (name, now, list, on) => h("label", { class: "wt-pick" }, h("span", { class: "muted" }, name), h("select", { class: "input", disabled: !pc, onChange: (e) => on(e.target.value) }, list.map(([v, text]) => h("option", { value: v, selected: v === now }, text))));
  const title = h("input", { class: "input wt-title", value: d.title ?? "", maxlength: "80", placeholder: t("watch.match"), "aria-label": t("watch.name"), disabled: !pc, onChange: () => save({ title: title.value }) });
  const stages = await stagesWithPlan(ctx).catch(() => []), map = stages.find((s) => s.id === d.stageId);
  const block = filmBlock(ctx, { key, stageName: map?.name ?? (d.title || t("watch.match")), rule: d.rule });
  stop = block.stop;
  const drop = h("button", { type: "button", class: "btn-small", onClick: async () => {
    if (drop.dataset.sure) {
      await ctx.api.del(`/api/watched/${key}`);
      return ctx.navigate("#/watch");
    }
    drop.dataset.sure = "1";
    drop.textContent = t("watch.dropSure");
  } }, t("watch.drop"));
  mount(root, h("div", { class: "page-head wt-head" }, h("a", { href: "#/watch", class: "rv-back", "aria-label": t("watch.back") }, "←"), title,
    pick(t("history.map"), d.stageId ?? "", [["", t("watch.noMap")], ...stages.map((s) => [s.id, s.name])], (stage) => save({ stage })),
    pick(t("common.rule"), d.rule, RULES.map((r) => [r, t(`rulesShort.${r}`)]), (rule) => save({ rule })),
    pick(t("film.followed"), String(d.players.find((p) => p.isSelf)?.ord ?? 0), d.players.map((p) => [String(p.ord), p.name || p.weaponName || String(p.ord + 1)]), (who) => save({ who: Number(who) })),
    pick(t("watch.winner"), d.outcome, [["win", t("watch.left")], ["loss", t("watch.right")], ["draw", t("watch.nobody")]], (outcome) => save({ outcome })), pc ? drop : null), block.el);
  return () => block.stop();
}
