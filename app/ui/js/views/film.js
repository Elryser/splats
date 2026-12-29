// The film of a match (1.9.5), on the match's page: who stood on each side second by second, the deaths, the specials, the counters
// and the moment the match turned, seen by any of the eight; next to the recordings when there are some, the player's own and those
// of the others (film_player.js, film_views.js). Read in a video by film_reader.js, or by the engine through OBS. Every figure is
// checked against SplatNet first (vision/settle.js).
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { copyText } from "./common.js";
import { fmtDuration } from "../format.js";
import { placeOf, unseen } from "../vision/facts.js";
import { partly, trusted } from "../vision/settle.js";
import { glyph } from "../glyphs.js";
import { createPlayer } from "../film_player.js";
import { footage } from "../footage.js";
import { videoSetup } from "./video_setup.js";
import { failure, followReading, readFilms, reading, stopReading } from "../film_queue.js";
import { at, cast, clipMaker, deathItems, eight, fightItems, figures, killItems, momentList, moments, phaseRows, placeRow, runItems, seen, sitItems, specialItems, timeline, workOn } from "./film_parts.js";
import { eyesBar, viewPanel } from "./film_views.js";
import { twinPanel } from "./film_twins.js";
import { filmPlan, hasPlan, stagesWithPlan } from "./film_plan.js";
import { planOf, stageNo } from "../plans.js";

const NO_KEY = "splats.noVideos";
const declined = () => {
  try {
    return localStorage.getItem(NO_KEY) === "1";
  } catch {
    return true;
  }
};
const decline = () => {
  try {
    localStorage.setItem(NO_KEY, "1");
  } catch { /* private window: it asks again */ }
};
const LISTS = ["all", "sits", "deaths", "kills", "fights", "runs", "specials", "notes"];

/** The films opened since the page was loaded: coming back to a match, or to one just read, finds its film as it was left. */
const opened = new Set();
export const openFilm = (key) => void opened.add(key);

/**
 * The whole block of the match's page. Empty when there is neither a recording nor a film.
 * @param {{ key: string, stageName: string, rule: string }} m @param {{ folded?: boolean, at?: number, play?: boolean, tape?: { now: () => number, go: (sec: number) => void, pause: () => void } | null, under?: Node | null, onData?: ((d: any) => void) | null }} [o] `folded`: one line until it is opened (1.9.6), for a page
 * that has more to say; `at`, `play`: where the recording was, for one that goes on from another player; `tape`: the page has the recording itself, and tells `time` where it is
 * `under`: what goes right under the recording and its strip of time; `onData`: what is known of the match, each time it changes (1.9.7)
 */
export function filmBlock(ctx, m, o = {}) {
  const path = `/api/film/${encodeURIComponent(m.key)}`, pc = !ctx.status?.readOnly;
  const head = h("div", { class: "between fm-head" }), warn = h("p", { class: "fm-warn", hidden: true }), eyes = h("div", {}), extra = h("div", {}), side = h("div", { class: "fm-side" }), time = h("div", { class: "fm-under-video" }), more = h("div", { class: "fm-more" });
  const body = h("div", { class: "fm-body" }, side, time), box = h("section", { class: "card fm", id: "film", hidden: true }, head, warn, eyes, extra, body, o.under ?? null, more);
  const clips = clipMaker([m.stageName, t(`rulesShort.${m.rule}`)].join(" "));
  let d = null, tape = null, player = null, line = null, panel = null, twin = null, plan = null, mapped = false, gone = false, who = null, what = "all", wall = false, shown = null, noteWho = null, started = false;

  const keep = async (notes) => {
    const r = await ctx.api.post(`${path}/notes`, { notes }).catch(() => null);
    if (r) draw({ ...d, notes: r.notes });
  };
  const same = (a, b) => a.t === b.t && a.text === b.text;
  function draw(next) {
    d = next;
    o.onData?.(d);
    const { film } = d, c = cast(d), notes = d.notes ?? [];
    tape = footage(d, { me: c.me, name: (w) => (w === "top" ? t("film.top") : c.name(w)) });
    if (d.film && d.ground === undefined && Object.keys(d.trails ?? {}).length) ground(d);
    const { all, long } = tape;
    if (!d.readable || (!film && !all.length && !panel)) return invite();
    box.hidden = false;
    box.classList.remove("asks");
    const shut = !!o.folded && !opened.has(m.key);
    box.classList.toggle("shut", shut);
    for (const e of [eyes, extra, body, more]) e.hidden = shut;
    who ??= c.me;
    const ok = film && trusted(film);
    mount(head, h("h2", {}, t("film.title")), shut && !film ? h("span", { class: "muted" }, t("film.askTitle")) : null, film && d.own !== false ? h("span", { class: ["tag-pill", ok ? "win" : "loss"], title: t("film.checkHelp") }, t("film.check", { n: film.check.seen, of: film.check.of }), film.check.kills?.[1] ? ` · ${t("film.checkKills", { n: Math.min(...film.check.kills), of: film.check.kills[1] })}` : null) : null,
      o.folded ? h("button", { type: "button", class: "btn-small fm-fold", "aria-expanded": String(!shut), "aria-controls": "film", onClick: fold }, t(shut ? "film.open" : "film.shut")) : null);
    if (shut) return void (warn.hidden = true);
    // Opened, a recording nobody read yet is read at once.
    if (!film && d.video?.plays && pc && !started && !reading().failed.has(m.key)) started = true, readFilms([m.key]);
    warn.hidden = !film || ok;
    const part = !!film && partly(film);
    warn.classList.toggle("muted", part);
    warn.textContent = part ? t("film.partly", { seen: fmtDuration(film.len - unseen(film, 0, film.len)) }) : t("film.unsure");
    mount(eyes, film || long.length > 1 || panel ? eyesBar(d, who, { onWho: look, wall: long.length > 1 ? wall : null, onWall: () => {
      wall = !wall;
      draw(d);
    }, adding: panel, onAdd: pc && d.videos ? add : null, plan: !!plan, onPlan: film && mapped ? above : null, onRole: pc ? async (ord, role) => {
      const r = await ctx.api.post(`${path}/role`, { who: ord, role }).catch(() => null);
      if (r) draw(r);
    } : null, onName: pc && d.own === false ? async (ord, name) => {
      await ctx.api.post(`/api/watched/${m.key}`, { names: d.players.map((p) => (p.ord === ord ? name : p.name)) }).catch(() => null);
      const r = await ctx.api.get(path).catch(() => null);
      if (r) draw(r);
    } : null }) : null);
    mount(extra, panel?.el, twin?.el);
    line = film ? timeline(d, who, { notes, onWho: look, onPick: all.length ? pickTime : o.tape?.go ?? null }) : null;

    const lists = film ? { all: moments(d, who), sits: sitItems(d), deaths: deathItems(d, who), kills: killItems(d, who), fights: fightItems(d), runs: runItems(d), specials: specialItems(d, who) } : { all: [] };
    lists.notes = notes.map((n) => ({ t: n.t, kind: "note", text: n.text || t("film.drawing"), tags: [["", (n.who ?? null) === null ? t("film.forAll") : c.name(n.who)]], note: n }));
    lists.all = [...lists.all, ...lists.notes].sort((a, b) => a.t - b.t);
    if (!lists[what]?.length) what = "all";
    if (all.length) show(all, lists);
    layout();
    drawSide(lists, c);
    mount(time, line);
    mount(more, film ? [workOn(d, who, player ? (parts) => {
      const list = parts.flatMap((p) => part(p) ?? []);
      return !list.length ? null : { n: list.length, go() {
        player.run(list);
        player.scrollIntoView({ block: "nearest", behavior: "smooth" });
      } };
    } : null), figures(who === c.me ? d.digest : seatFigures(d, who)), phaseRows(d.digest.phases), placeRow(d, who), eight(d, who, look)] : null, film && d.own !== false && film.sure[0] === false && placeOf(film, c.me) !== null ? whoAmI() : null,
      film && d.own !== false && d.video?.plays && pc ? h("p", { class: "fm-again" }, h("button", { type: "button", class: "btn-small", onClick: () => readFilms([m.key]) }, t("film.readAgain")), progress()) : null,
      film && d.own !== false && pc ? h("p", { class: "fm-again" }, dropFilm()) : null);
  }

  /** The two starts of the map: with them, the way of whoever films says where they were, and what to do about it (1.9.6). */
  function ground(x) {
    x.ground = null;
    planOf(stageNo(x.stageId)).then((info) => {
      const r = info?.rules[x.rule];
      if (!r) return;
      x.ground = { base: r.base, line: info.line };
      if (d === x) draw(x);
    }).catch(() => {});
  }

  /** One line, or everything. Shut, the recording stops and the plan goes away. */
  function fold() {
    if (opened.has(m.key)) {
      opened.delete(m.key);
      player?.stop();
      player?.remove();
      plan?.stop();
      plan?.el.remove();
      panel?.stop();
      player = plan = panel = twin = shown = null;
    } else opened.add(m.key);
    draw(d);
  }

  const layout = () => (body.className = ["fm-body", player ? "video" : null, plan ? "with-plan" : null].filter(Boolean).join(" "));
  /** The map from above, next to the recording. */
  function above() {
    const was = plan;
    plan?.stop();
    plan?.el.remove();
    plan = was ? null : filmPlan(ctx, d, { stageName: m.stageName, onClose: above, onStage: async (stage) => {
      await ctx.api.post(`/api/watched/${m.key}`, { stage }).catch(() => null);
      const [r, name] = await Promise.all([ctx.api.get(path).catch(() => null), stagesWithPlan(ctx).then((l) => l.find((s) => s.id === stage)?.name).catch(() => null)]);
      if (!r || gone) return;
      if (name) m.stageName = name;
      above();
      draw(r);
      above();
    }, ...(player ? { now: () => player.now(), pause: () => player.pause(), go: (s) => pickTime(s) } : o.tape ?? {}) });
    if (plan) time.before(plan.el);
    draw(d);
  }

  /** The film of a match goes, the match stays. Asked twice. */
  const dropFilm = () => {
    const b = h("button", { type: "button", class: "btn-small", onClick: async () => {
      if (!b.dataset.sure) return void (b.dataset.sure = "1", b.textContent = t("film.dropSure"));
      const r = await ctx.api.del(path).catch(() => null);
      if (r) opened.delete(m.key), plan && above(), draw(r);
    } }, t("film.drop"));
    return b;
  };

  /** No recording and no film: one line to link the recordings, once, or to add one of this match. */
  function invite() {
    const ask = pc && d.readable && d.own !== false && (d.videos || (!d.asked && !declined()));
    box.hidden = !ask;
    box.classList.toggle("asks", !!ask);
    if (!ask) return;
    if (d.videos) return mount(head, h("button", { type: "button", class: "btn-small", onClick: add }, glyph("zoom", 16), t("film.addOne")));
    const link = h("button", { type: "button", class: "btn-small", onClick: async () => {
      link.disabled = true;
      const set = await ctx.api.get("/api/videos").catch(() => null);
      if (set) mount(extra, h("p", { class: "muted" }, t("videos.help")), videoSetup(ctx, set, async () => {
        const next = await ctx.api.get(path).catch(() => null);
        if (next?.video || next?.film) {
          mount(extra);
          draw(next);
        }
      }));
    } }, t("videos.link"));
    mount(head, h("p", {}, h("strong", {}, t("film.invite")), " ", h("span", { class: "muted" }, t("film.inviteHelp"))), h("div", { class: "fm-invite" }, link, h("button", { type: "button", class: "btn-small", onClick: () => {
      decline();
      box.hidden = true;
    } }, t("film.inviteNo"))));
  }

  /** The view of the player chosen when there is one, else the one being watched, else the first. */
  function show(all, lists) {
    player ??= createPlayer({
      onTime: (s) => {
        line?.cursor(s);
        plan?.time(s);
      },
      onPart: (i) => side.querySelectorAll(".fm-reel[aria-pressed]").forEach((b) => b.setAttribute("aria-pressed", String(i !== null))),
      noteFor: (old) => {
        const c = cast(d);
        noteWho = h("select", { class: "input", "aria-label": t("film.noteFor") }, h("option", { value: "" }, t("film.forAll")), d.players.filter((p) => p.team === "us").map((p) => h("option", { value: String(p.ord) }, c.name(p.ord))));
        noteWho.value = old ? String(old.who ?? "") : who === c.me ? "" : String(who);
        if (noteWho.selectedIndex < 0) noteWho.value = "";
        return noteWho;
      },
      onNote: pc ? (n, old) => keep([...(d.notes ?? []).filter((x) => !old || !same(x, old)), { ...n, who: noteWho?.value ? Number(noteWho.value) : null }]) : null,
    });
    if (!player.isConnected) {
      body.prepend(player);
      player.keysFrom(box);
    }
    const { long } = tape, list = long.length ? long : all, v = list.find((x) => x.who === who) ?? list.find((x) => x.who === shown?.who) ?? list[0], first = !shown, moved = shown && (shown.clip.id !== v.clip.id || shown.clip.start !== v.clip.start || shown.who !== v.who), now = first ? o.at ?? 0 : player.now(), paused = player.paused();
    shown = v;
    player.load({ ...v.clip, marks: lists.all.map((x) => ({ t: x.t, kind: x.kind, text: x.note?.text, draw: x.note?.draw })) });
    if (first || moved) player.go(v.short ? v.clip.segs[0][2] : Math.max(0, now), first ? !!o.play : !paused);
    const key = wall ? long.map((x) => `${x.who}|${x.clip.id}`).join() + v.who : "";
    if (player.dataset.wall !== key) {
      player.dataset.wall = key;
      player.side(wall ? long.filter((x) => x !== v).map((x) => ({ clip: x.clip, name: x.clip.name, onPick: () => (x.who === "top" ? swap(x) : look(x.who)) })) : []);
    }
  }
  /** The view from above belongs to nobody: it takes the big place, and the page stays with the player chosen. */
  function swap(v) {
    const s = player.now(), paused = player.paused();
    shown = v;
    player.dataset.wall = "";
    player.load({ ...v.clip, marks: [] }).then(() => player.go(s, !paused));
  }
  /** The page from the side of one of the eight, and the picture as well when somebody filmed it. */
  function look(ord) {
    who = ord;
    if (what === "kills") what = "all";
    draw(d);
  }

  const at1 = (s) => tape.at(s, shown), part = (p, marks) => tape.part(p, { now: shown, marks });
  async function pickTime(s) {
    const clip = at1(s);
    if (!clip) return;
    if (clip.id !== player.clip()?.id) await player.load(clip);
    player.go(s);
  }
  function drawSide(lists, c) {
    const film = d.film, now = lists[what], clip = shown?.clip, marks = lists.all.map((y) => ({ t: y.t, kind: y.kind })), filmed = player ? now.flatMap((x) => part(seen(x), marks) ?? []) : [], playable = filmed.length > 1 && what !== "notes";
    mount(side,
      film ? h("div", { class: "fm-kinds", role: "group", "aria-label": t("film.kinds") }, LISTS.filter((k) => lists[k]?.length).map((k) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(k === what), onClick: () => {
        player?.leave();
        what = k;
        drawSide(lists, c);
      } }, t(`film.l.${k}`), k === "all" ? null : [" ", h("b", { class: "num" }, lists[k].length)]))) : null,
      playable ? h("button", { type: "button", class: "btn-small fm-reel", "aria-pressed": "false", onClick: () => (player.running() ? player.leave() : player.run(filmed)) }, t("film.reelAll")) : null,
      what === "notes" ? h("button", { type: "button", class: "btn-small", onClick: async (e) => {
        const button = e.target;
        button.textContent = t(await copyText(notesText()) ? "studio.copied" : "studio.notCopied");
      } }, t("film.copyNotes")) : null,
      // The same list as one video, to send: the splats of a match, or the moments to talk about.
      clips && filmed.length && what !== "all" ? h("button", { type: "button", class: "btn-small fm-reel", onClick: () => toClip(now, t(`film.l.${what}`), lists) }, glyph("clip", 16), t("film.clipAll")) : null,
      clips?.el,
      now.length ? momentList(clip ? now.map((x) => ({ ...x, clip: at1(x.t) && { ...at1(x.t), marks: lists.all.map((y) => ({ t: y.t, kind: y.kind, text: y.note?.text, draw: y.note?.draw })) } })) : now, {
        player, line, onEdit: pc && player ? (n) => player.go(n.t, false).then(() => player.write(true, n)) : null, onDrop: (n) => keep((d.notes ?? []).filter((x) => !same(x, n))),
        onClip: clips && player ? (x) => toClip([x], at(x.t).replace(":", "-"), lists) : null, onTwin: (x) => {
          twin = twinPanel(ctx, path, x, { onPlay: (part) => {
            player.run([part]);
            player.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }, onClose: () => {
            twin = null;
            draw(d);
          } });
          mount(extra, panel?.el, twin.el);
          extra.scrollIntoView({ block: "nearest", behavior: "smooth" });
        },
      }) : null,
      film || !d.video ? null : unread());
  }
  function toClip(list, name, lists) {
    const marks = lists.notes.map((y) => ({ t: y.t, kind: y.kind, draw: y.note?.draw }));
    clips.make(list.flatMap((x) => part(x.kind === "note" ? { from: Math.max(0, x.t - 3), to: x.t + 4 } : seen(x), marks) ?? []), name);
  }
  /** The notes as a message: the match, then a line per note, with who it is for. */
  function notesText() {
    const c = cast(d);
    return [`**${[m.stageName, t(`rulesShort.${d.rule}`), t(`outcome.${d.outcome}Long`)].join(" · ")}**`, ...(d.notes ?? []).map((n) => `\`${at(n.t)}\` ${(n.who ?? null) === null ? "" : `**${c.name(n.who)}** : `}${n.text || t("film.drawing")}`)].join("\n");
  }

  function add() {
    if (panel) {
      panel.stop();
      panel = null;
    } else {
      panel = viewPanel(ctx, d, path, { onClose: add, onDone: (next, ord) => {
        panel?.stop();
        panel = null;
        if (ord !== "top") who = ord;
        draw(next);
      } });
    }
    draw(d);
  }

  /** While a match is read, here or from another page. */
  const progress = () => {
    const word = h("span", { role: "status" }), bar = h("i", {}), el = h("div", { class: "fm-reading", hidden: true }, h("div", { class: "between" }, word, h("button", { type: "button", class: "btn-small", onClick: stopReading }, t("common.cancel"))), h("div", { class: "fm-bar" }, bar));
    el.follow = (s) => {
      const mine = s.now === m.key || s.waiting.includes(m.key);
      el.hidden = !mine;
      if (!mine) return;
      word.textContent = s.now !== m.key ? t("film.waiting") : s.step === "read" ? t("film.reading", { p: Math.round(s.part * 100) }) : t("film.searching");
      bar.style.width = `${s.now === m.key && s.step === "read" ? Math.round(s.part * 100) : 0}%`;
    };
    el.follow(reading());
    return el;
  };
  /** The recording is there and nobody read it yet. */
  function unread() {
    const s = reading(), failed = s.failed.get(m.key), busy = s.now === m.key || s.waiting.includes(m.key);
    if (!d.video.plays) return h("p", { class: "muted" }, t("film.flv"));
    if (!pc) return h("p", { class: "muted" }, t("film.onPc"));
    return h("div", { class: "fm-ask" }, h("strong", {}, t("film.askTitle")), h("p", { class: "muted" }, t("film.readHelp")),
      failed ? h("p", { class: "error", role: "alert" }, failure(t, failed)) : null,
      busy ? null : h("button", { type: "button", class: "btn-small primary", onClick: () => readFilms([m.key]) }, t(failed ? "common.retry" : "film.read")), progress());
  }

  /** Two teammates with the same weapon and as many deaths: only the player knows which icon is theirs. */
  function whoAmI() {
    const film = d.film, me = cast(d).me, mine = placeOf(film, me);
    const pick = async (k) => {
      const seats = [...film.who];
      [seats[mine], seats[k]] = [seats[k], seats[mine]];
      const r = await ctx.api.post(path, { film: { ...film, who: seats, sure: [true, film.sure[1]] } }).catch(() => null);
      if (r) draw(r);
    };
    return h("p", { class: "fm-who muted small-note" }, t("film.whoami"), " ",
      [0, 1, 2, 3].filter((k) => film.who[k] !== null).map((k) => h("button", { type: "button", class: "btn-small num", "aria-pressed": String(k === mine), disabled: !pc, onClick: () => k !== mine && pick(k) }, String(k + 1))));
  }

  const leave = followReading((s) => {
    if (gone || !d) return;
    if (s.saved?.key === m.key) return void hasPlan(s.saved.stageId).then((yes) => {
      mapped = yes;
      if (!gone) draw(s.saved);
    });
    if (s.failed.has(m.key) && !d.film && !side.querySelector(".error")) return draw(d);
    if (s.now === m.key && !d.film && side.querySelector(".fm-ask .primary")) return draw(d);
    box.querySelectorAll(".fm-reading").forEach((e) => e.follow?.(s));
  });
  ctx.api.get(path).then(async (x) => {
    mapped = !!x.film && (await hasPlan(x.stageId) || (pc && x.own === false && !x.stageId));
    if (!gone) draw(x);
  }).catch(() => {});
  return { el: box,
    /** The recording of the page is at this second. @param {number} s */
    time: (s) => (line?.cursor(s), plan?.time(s)),
    /** From the page: one more recording of this match. */
    add: () => {
      opened.add(m.key);
      if (d && !panel) add();
      box.scrollIntoView({ block: "start", behavior: "smooth" });
    },
    stop() {
      gone = true;
      leave();
      panel?.stop();
      plan?.stop();
      clips?.stop();
      player?.stop();
    } };
}

/** The figures of one of the others, from their own side. */
function seatFigures(d, ord) {
  const s = d.digest.seats?.find((x) => x.ord === ord), k = placeOf(d.film, ord), flip = k !== null && k > 3, x = d.digest;
  const turn = ([a, b, c]) => (flip ? [b, a, c] : [a, b, c]), side = ([a, b, c]) => (flip ? [c, b, a] : [a, b, c]);
  const kept = s ? s.specials - s.lost : 0;
  return { fights: turn(x.fights), balance: side(x.balance), first: s?.first ?? 0, group: s?.group ?? 0, specials: s?.specials ?? 0, lost: s?.lost ?? 0, held: kept > 0 ? s.held / kept : null };
}
