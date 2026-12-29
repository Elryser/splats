// Any recording (1.9.5): choose one, SPLATS finds the matches in it, says which are yours, and reads the others as well. A match that is
// not in the history has its page here, with the same film, notes, drawings and views.
import { PIECE } from "../vision/pieces.js";
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, replayLine } from "./common.js";
import { emptyState } from "./states.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { filmBlock, openFilm } from "./film.js";
import { cast } from "./film_parts.js";
import { matchStats } from "./match_stats.js";
import { failure } from "../film_queue.js";
import { keep, placeView, sweep } from "../film_sweep.js";
import { videoSetup } from "./video_setup.js";
import { videoTabs } from "./video_tabs.js";
import { stagesWithPlan } from "./film_plan.js";
import { stageNo } from "../plans.js";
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
  if (pc) readBox(ctx, box, set, () => render(root, ctx));
  watchedList(ctx, list, seen.items);
  return () => stop();
}

/** What the browser plays, by the end of the name: Windows does not tell the type of every file. */
const TYPE = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/mp4", mkv: "video/x-matroska", webm: "video/webm" };
const typeOf = (name) => TYPE[name.split(".").pop()?.toLowerCase() ?? ""] ?? null;

/**
 * Choose a recording: in the window of Windows, by dropping it here, or among those of the folders SPLATS looks at. It plays at once, and its matches are read
 * from the start on while it plays (1.9.6).
 */
function readBox(ctx, box, set, again) {
  let job = null, block = null, link = null;
  const quit = () => {
    job?.abort();
    job = null;
    block?.stop();
    block = null;
    if (link) URL.revokeObjectURL(link);
    link = null;
  };
  stop = quit;
  const file = h("input", { type: "file", accept: "video/*,.mkv,.mp4,.m4v,.mov,.webm", hidden: true, onChange: () => file.files[0] && take(file.files[0]) });
  // Whose video it is, when the player wants to follow them: their matches are kept together.
  const known = h("datalist", { id: "pros" }), of = h("input", { class: "input", maxlength: "24", list: "pros", placeholder: t("watch.ofPh"), "aria-label": t("watch.of"), autocomplete: "off" });
  ctx.api.get("/api/pros").then((r) => known.append(...r.players.map((p) => h("option", { value: p.name })))).catch(() => {});

  function choose(said = null) {
    const drop = h("div", { class: "wt-drop" }, h("h2", {}, t("watch.any")), h("button", { type: "button", class: "btn-small primary btn", onClick: () => file.click() }, glyph("play", 18), t("watch.pick")), h("p", { class: "muted" }, t("watch.pickHelp")), said ? h("p", { class: "error", role: "alert" }, said) : null);
    drop.addEventListener("dragover", (e) => (e.preventDefault(), drop.classList.add("over")));
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("over");
      const f = [...(e.dataTransfer?.files ?? [])].find((x) => typeOf(x.name) || x.type.startsWith("video/"));
      if (f) take(f);
      else choose(t("watch.notVideo"));
    });
    const inside = h("div", {}), more = h("details", { class: "wt-more", onToggle: () => more.open && !inside.childElementCount && folders(inside) }, h("summary", {}, t("watch.fromFolders")), inside);
    mount(box, file, drop, h("label", { class: "wt-of" }, h("span", { class: "muted" }, t("watch.of")), of, known), more);
  }
  /** The recordings of the folders SPLATS looks at, the latest first. */
  async function folders(el) {
    if (!set.on || !set.folders.length) return mount(el, h("p", { class: "muted" }, t("videos.help")), videoSetup(ctx, set, again));
    const { files } = await ctx.api.get("/api/videos/list").catch(() => ({ files: [] })), pick = h("select", { class: "input", "aria-label": t("film.whichVideo") }, files.map((f) => h("option", { value: f.id }, `${f.name} · ${fmtDateTime(f.at, L())}`)));
    mount(el, files.length ? h("div", { class: "fm-add-row" }, pick, h("button", { type: "button", class: "btn-small primary", onClick: () => start(files.find((f) => f.id === pick.value)) }, t("watch.readThis"))) : h("p", { class: "muted" }, t("film.noVideo")));
  }

  /** A file from the window of Windows: found again on the disk when it can be, so that it is still there tomorrow; played as it was given otherwise. */
  async function take(f) {
    const type = typeOf(f.name);
    if (!type && !f.type.startsWith("video/")) return choose(t("watch.notVideo"));
    mount(box, h("p", { class: "muted", role: "status" }, t("watch.opening")));
    const r = await ctx.api.post("/api/videos/find", { name: f.name, size: f.size }).catch(() => null);
    if (r?.file) return start(r.file);
    link = URL.createObjectURL(f.slice(0, f.size, type ?? f.type));
    start({ id: null, name: f.name, at: new Date(f.lastModified).toISOString(), len: null });
  }

  function start(f) {
    if (!f) return;
    job?.abort();
    const mine = job = new AbortController(), src = f.id ? `/api/videos/${f.id}` : link, view = h("video", { controls: true, playsinline: true, preload: "auto", src }), word = h("span", { role: "status" }), bar = h("i", {}), rows = h("ul", { class: "wt-rows" }), film = h("div", { class: "wt-film" }), stage = h("div", {}, view);
    const cancel = h("button", { type: "button", class: "btn-small", onClick: () => mine.abort() }, t("watch.stop")), state = h("div", { class: "fm-reading" }, h("div", { class: "between" }, word, cancel), h("div", { class: "fm-bar" }, bar));
    // A file that is not in the folders SPLATS looks at: what is read is kept, not the video.
    const away = f.id ? null : h("p", { class: "muted small-note" }, t("watch.lost"));
    let moved = false, shown = null, art = new Map(), said = {};
    view.addEventListener("seeking", () => (moved ||= view.currentTime > 0.5 && !view.dataset.set));
    view.play().catch(() => {});
    mount(box, h("div", { class: "wt-now" }, h("div", { class: "wt-name" }, h("strong", {}, f.name), h("button", { type: "button", class: "btn-small", onClick: () => {
      quit();
      again();
    } }, t("watch.other"))), stage, state, away, rows), film);
    const names = (l) => h("div", { class: "wt-weapons" }, [0, 4].map((s) => h("span", {}, l.slice(s, s + 4).map((id) => {
      const w = art.get(id);
      return weaponIcon(w?.weaponImg, w?.weaponName ?? "?", 30);
    }))));
    const name = (x) => [t(`rulesShort.${x.rule}`), x.stage, fmtDateTime(x.playedAt, L())].join(" · ");
    // What the first pictures said of a match still being read: the mode and the map.
    const maps = new Map(), early = (m) => [m.rule ? t(`rulesShort.${m.rule}`) : null, maps.get(m.stage) ?? null].filter(Boolean).join(" · ");
    stagesWithPlan(ctx).then((l) => l.forEach((s) => maps.set(stageNo(s.id), s.name))).catch(() => {});

    // Where the match itself starts: before the recording, when its beginning is missing. A recording cut in the middle of it goes by stretches (1.9.7).
    const zeroOf = (m) => m.start ?? m.from, whole = (m) => !(m.r?.segs?.length > 1), last = (m) => (whole(m) ? zeroOf(m) + (m.r?.len ?? 0) : m.r.segs.at(-1)[1]);
    /** The second of the match on the picture, and the second of the recording that shows one: the nearest it has. */
    const matchAt = (m, s) => {
      if (whole(m)) return s - zeroOf(m);
      const [a, , from] = m.r.segs.findLast(([a]) => s >= a) ?? m.r.segs[0];
      return s - a + from;
    }, fileAt = (m, s) => {
      if (whole(m)) return zeroOf(m) + s;
      const [a, b, from] = m.r.segs.findLast((x) => s >= x[2]) ?? m.r.segs[0];
      return Math.min(b, a + s - from);
    };
    /** The film of a match under its line; its recording goes on from where the first player was. */
    function open(m, go = false) {
      shown = m.key;
      openFilm(m.key);
      const at = view.isConnected ? matchAt(m, view.currentTime) : 0, inIt = view.isConnected && view.currentTime > m.from - 20 && at < (m.r?.len ?? 0) + 5, play = inIt && !view.paused;
      block?.stop();
      const x = m.r?.found?.find((y) => y.key === m.key), page = h("a", { class: "btn-small", href: m.own ? `#/match/${encodeURIComponent(m.key)}` : `#/watch/${m.key}` }, t(m.own ? "film.openMatch" : "watch.page"));
      // The numbers of the match right under its recording, whichever player shows it (1.9.7).
      const stats = matchStats(ctx, { key: m.key, own: !!m.own, page });
      block = filmBlock(ctx, { key: m.key, stageName: x?.stage ?? t("watch.match"), rule: x?.rule ?? "zones" }, { at: inIt ? Math.max(0, at) : 0, play: play || go, tape: f.id ? null : { now: () => matchAt(m, view.currentTime), go: (s) => (view.currentTime = fileAt(m, s)), pause: () => view.pause() }, under: f.id ? stats.el : null, onData: stats.set });
      // The film has its own player, with the drawings, the plan and the moments: one is enough.
      if (f.id) view.pause(), stage.hidden = true;
      else follow(m, block);
      mount(film, f.id ? null : stats.el, block.el);
      draw();
    }
    /** Without a player of its own, the film goes along with the recording above it: into the next match as well, its numbers with it (1.9.7). */
    function follow(m, one) {
      let was = false;
      const on = (x) => view.currentTime >= x.from - 1 && view.currentTime <= last(x) + 2, tick = () => {
        if (block !== one || !view.isConnected) return;
        if (on(m)) was = true;
        else if (was) {
          const other = said.list?.find((x) => x !== m && x.state === "kept" && !x.gone && on(x));
          if (other) return open(other);
        }
        if (!view.paused || view.seeking) one.time(matchAt(m, view.currentTime));
        requestAnimationFrame(tick);
      };
      tick();
    }
    const act = (m) => {
      if (m.state === "reading") return h("span", { class: "muted num" }, t("film.reading", { p: Math.round(m.share * 100) }));
      if (m.state === "keeping") return h("span", { class: "muted" }, t("watch.keeping"));
      if (m.state === "failed") return h("span", { class: "error" }, failure(t, m.code));
      const pick = async (o) => {
        m.state = "keeping";
        draw();
        await keep(src, m, f, { name: of.value.trim(), ...o }).catch((e) => Object.assign(m, { state: "failed", code: e?.code ?? String(e?.message ?? e) }));
        if (m.state === "kept") open(m, true);
        draw();
      };
      if (m.state === "ask") return [h("p", { class: "muted" }, t("watch.which")), m.r.found.slice(0, 4).map((x) => h("button", { type: "button", class: "btn-small", onClick: () => pick({ chosen: x.key }) }, name(x))), h("button", { type: "button", class: "btn-small", onClick: () => pick({ chosen: "", place: m.r.who }) }, t("watch.none"))];
      if (m.state === "whose") {
        const c = cast(m.d), whose = h("select", { class: "input", "aria-label": t("film.whose"), onChange: async () => {
          if (!whose.value) return;
          await placeView(m, whose.value === "top" ? "top" : Number(whose.value)).catch(() => {});
          open(m, true);
        } }, h("option", { value: "" }, t("film.whose")), m.d.players.map((x) => h("option", { value: String(x.ord) }, `${c.name(x.ord)} · ${x.weaponName}`)), h("option", { value: "top" }, t("film.top")));
        return whose;
      }
      return [shown === m.key ? h("span", { class: "tag-pill win" }, t("watch.below")) : h("button", { type: "button", class: "btn-small primary", onClick: () => open(m, true) }, t("film.open")), h("button", { type: "button", class: "btn-small", title: t("watch.drop"), "aria-label": t("watch.drop"), onClick: async (e) => {
        const b = e.currentTarget;
        if (!b.dataset.sure) return void (b.dataset.sure = "1", b.textContent = t("watch.dropSure"));
        await ctx.api.del(m.own ? `/api/film/${encodeURIComponent(m.key)}` : `/api/watched/${m.key}`).catch(() => {});
        if (shown === m.key) block?.stop(), block = null, shown = null, mount(film), stage.hidden = false;
        m.gone = true;
        draw();
      } }, t("watch.drop"))];
    };
    const draw = () => {
      const { step, list = [], t: at = 0, total = 0 } = said, on = list.at(-1);
      const { short = 0 } = said;
      word.textContent = step === "done" ? (list.length ? [t("watch.foundN", { n: list.length }), short ? t("watch.someShort", { n: short }) : null].filter(Boolean).join(" · ") : short ? t("watch.onlyShort", { n: short, sec: PIECE }) : t("watch.nothing")) : step === "read" ? t("watch.readTo", { n: on?.n ?? 1, p: Math.round((on?.share ?? 0) * 100) }) : t(list.length ? "watch.nextOne" : "watch.firstOne", { at: fmtDuration(at) });
      bar.style.width = `${step === "done" ? 100 : total ? Math.round((at / total) * 100) : 0}%`;
      cancel.hidden = step === "done";
      if (away) away.hidden = step === "done" && !list.length;
      if (step === "done" && list.length && of.value.trim() && !state.querySelector("a")) state.append(h("a", { class: "btn-small", href: proLink("p", of.value.trim()) }, t("pro.page")));
      const live = document.activeElement?.closest?.("select, button");
      if (live && rows.contains(live)) return;
      mount(rows, list.filter((m) => !m.gone).map((m) => {
        const x = m.own ? m.r.found.find((y) => y.key === m.key) : null;
        return h("li", { class: shown && shown === m.key ? "on" : null }, h("b", { class: "num" }, fmtDuration(m.from)), h("div", { class: "wt-what" }, m.r?.weapons ?? m.weapons ? names(m.r?.weapons ?? m.weapons) : null, x ? [h("strong", {}, name(x)), replayLine(x)] : [early(m) ? h("strong", {}, early(m)) : null, h("span", { class: "muted" }, m.r ? t(m.state === "ask" ? "watch.maybe" : "watch.unknown") : t("watch.matchN", { n: m.n }))]), h("div", { class: "wt-act" }, act(m)));
      }));
    };
    draw();
    import("../film_scan.js").then(({ armoury }) => armoury()).then((a) => (art = new Map(a.weapons.map((w) => [w.weaponId, w])))).catch(() => {});
    sweep(src, { file: f, of: () => of.value, signal: mine.signal, onState: (s) => {
      if (job !== mine) return;
      const first = s.list[0], had = said.first;
      said = { ...s, first: first?.state };
      // The recording is put at the start of its first match, unless somebody already moved in it.
      if (first && !had && !moved && view.isConnected && view.currentTime < first.from - 1) {
        view.dataset.set = "1";
        view.currentTime = first.from;
        setTimeout(() => delete view.dataset.set, 800);
      }
      // The match on the picture or the one to come; the first one when the recording was watched faster than it was read.
      const kept = s.list.filter((m) => m.state === "kept" && !m.gone), now = kept.find((m) => view.currentTime < last(m) + 5) ?? (s.step === "done" ? kept[0] : null);
      if (!shown && now) open(now);
      draw();
    } }).catch((e) => {
      if (job !== mine) return;
      cancel.hidden = true;
      word.textContent = e?.code === "stopped" ? t("watch.stopped") : "";
      if (e?.code !== "stopped") state.append(h("p", { class: "error", role: "alert" }, failure(t, e?.code ?? String(e?.message ?? e))));
    });
  }
  choose();
}

/** Seconds a match that was deleted can still be taken back. */
const REGRET = 7000;
/** The matches watched, each with its cross; several at once with the boxes. One that is deleted goes for good a few seconds later, or when the page is left. */
function watchedList(ctx, el, items) {
  let list = items, picking = false, picked = new Set(), going = null;
  const pc = !ctx.status?.readOnly;
  const really = () => {
    if (!going) return;
    clearTimeout(going.timer);
    const { gone } = going;
    going = null;
    return Promise.all(gone.map((x) => ctx.api.del(`/api/watched/${x.key}`).catch(() => {})));
  };
  const drop = (gone) => {
    really();
    const before = list;
    list = list.filter((x) => !gone.includes(x));
    picking = false, picked = new Set();
    going = { gone, before, timer: setTimeout(() => really().then(draw), REGRET) };
    draw();
  };
  const leave = stop;
  stop = () => (leave(), really());
  function draw() {
    if (!list.length && !going) return mount(el);
    mount(el, h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, t("watch.kept")), pc && list.length > 1 ? h("div", { class: "wt-tools" },
      picking ? [h("button", { type: "button", class: "btn-small", onClick: () => (picked = picked.size === list.length ? new Set() : new Set(list), draw()) }, t("watch.every")), h("button", { type: "button", class: "btn-small primary", disabled: !picked.size, onClick: () => drop([...picked]) }, t("watch.dropN", { n: picked.size }))] : null,
      h("button", { type: "button", class: "btn-small", "aria-pressed": String(picking), onClick: () => (picking = !picking, picked = new Set(), draw()) }, t(picking ? "common.cancel" : "watch.several"))) : null),
      going ? h("div", { class: "wt-undo", role: "status" }, h("span", {}, t("watch.droppedN", { n: going.gone.length })), h("button", { type: "button", class: "btn-small", onClick: () => {
        clearTimeout(going.timer);
        list = going.before;
        going = null;
        draw();
      } }, t("film.t.undo"))) : null,
      h("ul", { class: "wt-kept" }, list.map((x) => {
        const what = x.title || t("watch.match"), box = picking ? h("input", { type: "checkbox", checked: picked.has(x), "aria-label": what, onChange: () => (picked.has(x) ? picked.delete(x) : picked.add(x), draw()) }) : null;
        return h("li", { class: picked.has(x) ? "picked" : null }, h("a", { href: `#/watch/${x.key}`, onClick: (e) => picking && (e.preventDefault(), picked.has(x) ? picked.delete(x) : picked.add(x), draw()) },
          h("div", { class: "wt-weapons" }, [0, 4].map((s) => h("span", {}, x.weapons.slice(s, s + 4).map((w) => weaponIcon(w?.img, w?.name ?? "?", 26))))),
          h("strong", {}, what), h("span", { class: "muted" }, [t(`rulesShort.${x.rule}`), fmtDuration(x.duration), fmtDateTime(x.at, L())].join(" · "))),
          box ?? (pc ? h("button", { type: "button", class: "wt-x", title: t("watch.drop"), "aria-label": `${t("watch.drop")} : ${what}`, onClick: () => drop([x]) }, "×") : null));
      }))));
  }
  draw();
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
  const names = d.set ? (d.set.flip ? [d.set.b, d.set.a] : [d.set.a, d.set.b]) : [], stats = matchStats(ctx, { key, own: false, names: names[0] && names[1] ? /** @type {[string, string]} */ (names) : null }), plays = !!d.video?.plays;
  const block = filmBlock(ctx, { key, stageName: map?.name ?? (d.title || t("watch.match")), rule: d.rule }, { under: plays ? stats.el : null, onData: stats.set });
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
    pick(t("watch.winner"), d.outcome, [["win", t("watch.left")], ["loss", t("watch.right")], ["draw", t("watch.nobody")]], (outcome) => save({ outcome })), pc ? drop : null), plays ? null : stats.el, block.el);
  return () => block.stop();
}
