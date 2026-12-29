// Through whose eyes (1.9.5): the eight of a match in one line, those a recording shows, the views side by side, and the panel that
// finds the match in one more recording: a teammate's, or the game's own replay filmed with OBS.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { L } from "./common.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { nameTag } from "../name_tag.js";
import { failure } from "../film_queue.js";
import { nameView, readMatch, readView } from "../film_reader.js";
import { at, cast, mains } from "./film_parts.js";

/** The eight as buttons, yours first. `wall`: null when there is one view at most. */
const ROLES = ["aggro", "mid", "support", "back"];
export function eyesBar(d, who, { onWho, onWall, wall, onAdd, adding, onRole, onName, onPlan = null, plan = false }) {
  const c = cast(d), role = c.player(who)?.role, style = c.player(who)?.style, filmed = new Set((d.views ?? []).map((v) => v.who)), own = !!d.video?.plays;
  const one = (ord) => {
    const p = c.player(ord), seen = ord === c.me ? own : filmed.has(ord);
    return h("button", { type: "button", class: ["fm-eye", seen ? "seen" : null], "aria-pressed": String(ord === who), title: `${c.name(ord)}${seen ? ` · ${t("film.filmed")}` : ""}`, onClick: () => onWho(ord) },
      weaponIcon(p?.weaponImg, p?.weaponName ?? "?", 34), h("span", { class: "sr-only" }, c.name(ord)));
  };
  const side = (team) => h("div", { class: ["fm-eyes4", team], role: "group", "aria-label": t(team === "us" ? "film.yourTeam" : "film.theirTeam") }, d.players.filter((p) => p.team === team).map((p) => one(p.ord)));
  return h("div", { class: "fm-eyes" }, h("span", { class: "muted" }, t("film.eyes")), side("us"), side("them"),
    // The name as the game writes it, next to where the player can say what it reads: from then on it is known everywhere.
    onName ? nameTag(c.player(who)?.tag, t("watch.player")) : null,
    onName ? h("input", { class: "input fm-role fm-namer", value: c.player(who)?.name ?? "", placeholder: c.name(who), maxlength: "24", "aria-label": t("watch.player"), onChange: (e) => onName(who, e.target.value) }) : h("strong", {}, c.name(who)),
    // The part this player has with this weapon: a starting point, corrected here for good.
    !role ? null : onRole ? h("select", { class: "input fm-role", "aria-label": t("film.role"), title: t("film.roleHelp"), onChange: (e) => onRole(who, e.target.value) }, ROLES.map((r) => h("option", { value: r, selected: r === role }, t(`role.${r}`)))) : h("span", { class: "muted" }, t(`role.${role}`)),
    // How this weapon and its kit are usually played, in a few words.
    style ? h("span", { class: "muted fm-style" }, t(`film.styles.${style}`)) : null,
    mains(c.player(who)?.gear, 28),
    h("div", { class: "fm-eyes-more" },
      onPlan ? h("button", { type: "button", class: "btn-small", "aria-pressed": String(plan), onClick: onPlan }, glyph("plan", 16), t("plan.onPlan")) : null,
      wall === null ? null : h("button", { type: "button", class: "btn-small", "aria-pressed": String(wall), onClick: onWall }, t("film.wall")),
      onAdd ? h("button", { type: "button", class: "btn-small", "aria-expanded": String(!!adding), onClick: onAdd }, t("film.addView")) : null));
}

/** Finds the match in one more recording, says whose eyes it has, and keeps it. */
export function viewPanel(ctx, d, path, { onDone, onClose }) {
  const c = cast(d), box = h("section", { class: "fm-add" }), pick = h("select", { class: "input", "aria-label": t("film.whichVideo") }), body = h("div", { class: "fm-add-body" });
  let job = null, gone = false;
  const lens = new Map();
  ctx.api.get("/api/videos/list").then(({ files }) => {
    for (const f of files) lens.set(f.id, f.len);
    const mine = new Set([d.video?.id]), sure = d.others ?? [], rest = files.filter((f) => !mine.has(f.id) && !sure.some((x) => x.id === f.id));
    const option = (f) => h("option", { value: f.id }, f.at ? `${f.name} · ${fmtDateTime(f.at, L())}` : f.name);
    mount(pick, sure.length ? h("optgroup", { label: t("film.sameTime") }, sure.map(option)) : null, h("optgroup", { label: t("film.lastVideos") }, rest.map(option)));
    if (!sure.length && !rest.length) mount(body, h("p", { class: "muted" }, t("film.noVideo")));
  }).catch(() => {});

  const stop = () => job?.abort();
  async function look() {
    const id = pick.value, src = `/api/videos/${id}`, word = h("span", { role: "status" }, t("film.searching")), bar = h("i", {});
    if (!id) return;
    job = new AbortController();
    mount(body, h("div", { class: "fm-reading" }, h("div", { class: "between" }, word, h("button", { type: "button", class: "btn-small", onClick: stop }, t("common.cancel"))), h("div", { class: "fm-bar" }, bar)));
    let round = 0;
    const o = { signal: job.signal, length: lens.get(id) ?? null, onProgress: (p) => {
      word.textContent = p.step === "read" ? t("film.reading", { p: Math.round(p.part * 100) }) : t("film.searching");
      bar.style.width = `${Math.round(((round + (p.step === "read" ? 0.5 + p.part / 2 : p.part / 2)) / (d.film ? 1 : 2)) * 100)}%`;
    } };
    try {
      const views = await readView(src, d, o);
      // Nobody filmed the match itself: this recording gives the film as well.
      let film = d.film;
      if (!film) {
        round = 1;
        const [a, , m] = views[0].segs[0], start = a - m;
        film = (await readMatch({ ...d, video: { id, base: start, at: start, by: "name", found: true, ends: 0 }, near: [] }, { ...o, src, replay: true })).film;
        await ctx.api.post(path, { film });
      } else if (views.by) await ctx.api.post(path, { film: { ...film, by: views.by } }).catch(() => {});
      if (!gone) choose(id, views.map((v) => nameView(film, v)));
    } catch (e) {
      if (gone) return;
      mount(body, e?.code === "stopped" ? null : h("p", { class: "error", role: "alert" }, failure(t, e?.code ?? String(e?.message ?? e))));
    }
  }

  function choose(id, found) {
    const taken = new Set(), rows = found.map((v) => {
      const s = h("select", { class: "input", "aria-label": t("film.whose") }, h("option", { value: "" }, t("film.whose")), d.players.map((p) => h("option", { value: String(p.ord) }, `${c.name(p.ord)} · ${p.weaponName}`)), h("option", { value: "top" }, t("film.top")));
      const guess = v.who !== null && !taken.has(v.who) ? v.who : null;
      if (guess !== null) taken.add(guess);
      s.value = guess === null ? "" : String(guess);
      const len = v.segs.reduce((n, [a, b]) => n + b - a, 0);
      return { v, s, el: h("li", {}, h("span", {}, t("film.foundLen", { len: at(Math.min(len, d.duration)) }), guess === null ? null : h("span", { class: "muted" }, ` ${t("film.guess")}`)), s) };
    });
    const note = h("p", { class: "error", role: "alert", hidden: true });
    mount(body, h("p", {}, h("strong", {}, t(found.length > 1 ? "film.foundMany" : "film.foundOne", { n: found.length }))), h("ul", { class: "fm-found" }, rows.map((r) => r.el)), note,
      h("button", { type: "button", class: "btn-small primary", onClick: async (e) => {
        const chosen = rows.filter((r) => r.s.value !== "");
        note.hidden = chosen.length > 0;
        note.textContent = t("film.whoseFirst");
        if (!chosen.length) return;
        e.target.disabled = true;
        const add = chosen.map((r) => ({ id, who: r.s.value === "top" ? "top" : Number(r.s.value), segs: r.v.segs, eyes: r.v.eyes }));
        const next = await ctx.api.post(`${path}/views`, { views: [...add, ...(d.views ?? []).filter((x) => !add.some((y) => y.who === x.who))] }).catch(() => null);
        if (next) onDone(next, add[0].who);
        else e.target.disabled = false;
      } }, t("film.keepView")));
  }

  mount(box, h("div", { class: "between" }, h("h3", {}, t("film.addView")), h("button", { type: "button", class: "vp-b", "aria-label": t("common.close"), onClick: onClose }, "×")),
    h("p", { class: "muted" }, t("film.addHelp")), h("p", { class: "muted" }, t("film.addReplay")),
    h("div", { class: "fm-add-row" }, pick, h("button", { type: "button", class: "btn-small primary", onClick: look }, glyph("zoom", 16), t("film.look"))), body);
  return { el: box, stop() {
    gone = true;
    stop();
  } };
}
