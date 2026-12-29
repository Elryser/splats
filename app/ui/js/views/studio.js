// The studio (1.6): what goes on air, from one page. A set (score, maps, casters, sentences to say) or a stream alone.
// The picture itself is onair.html, given to OBS; this page changes the show and follows it live, and OBS when it is
// linked. Four tabs (1.7): what one does live, what one prepares, how it looks, and OBS. The phone shows the first one,
// as a remote when the player allowed it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { copyText, L, tintPage } from "./common.js";
import { chapterLines, stamp } from "../studio_view.js";
import { paint, tagOf } from "../onair_view.js";
import { fmtDuration } from "../format.js";
import { weaponIcon } from "../img.js";
import { input, mapPhoto, S, SCENES, scenesOf, select } from "./studio_parts.js";
import { prepTab } from "./studio_prep.js";
import { lookTab } from "./studio_look.js";
import { obsTab } from "./studio_obs.js";

const WAITS = [0, 2, 5, 10, 15, 30], TABS = ["live", "prep", "look", "obs"];
const ERRORS = ["obs_off", "obs_refused", "replay_off", "replay_started", "replay_failed", "no_browser", "lan_off", "read_only", "no_result", "known_result", "no_place", "counted"];

export async function render(root, ctx, arg) {
  tintPage("private");
  let d = await ctx.api.get("/api/studio"), wait = 5, closed = false;
  const msg = h("p", { class: "st-msg", role: "status" });
  let msgTimer = 0;
  const say = (text, bad = false) => {
    mount(msg, text);
    msg.classList.toggle("bad", bad);
    clearTimeout(msgTimer);
    if (text) msgTimer = setTimeout(() => mount(msg), 9000);
  };
  const act = async (path, body = {}, done = null) => {
    try {
      d = await ctx.api.post(`/api/studio${path}`, body);
      draw();
      say(done ?? "");
      return true;
    } catch (e) {
      say(ERRORS.includes(e.code) ? S(`err.${e.code}`) : t("common.error", { msg: e.message }), true);
      return false;
    }
  };

  // What the player is typing stays: these are made once.
  const box = (cls) => h("section", { class: ["card", cls] });
  const head = h("div", { class: "page-head st-head" }), tabs = h("div"), old = h("div", { class: "st-slot", role: "status" }), link = h("div"), scenes = h("div"), scoreCard = box("st-score"), readCard = box("st-read"), setCard = box(), tableCard = h("div"), sayList = h("div", { class: "st-says" }), chapterCard = box("st-chap");
  const frame = h("iframe", { class: "st-frame", src: "onair.html?preview=1", title: S("preview"), tabindex: "-1", scrolling: "no" });
  const own = { value: input("", { maxlength: 14, placeholder: S("ownValue"), "aria-label": S("ownValue") }), text: input("", { maxlength: 160, placeholder: S("ownText"), "aria-label": S("ownText") }), pin: h("input", { type: "checkbox" }) };
  const ownForm = h("form", { class: "st-own", onSubmit: async (e) => {
    e.preventDefault();
    if (own.value.value.trim() || own.text.value.trim()) await act("/card", { value: own.value.value, text: own.text.value, pin: own.pin.checked });
  } }, own.value, own.text, h("div", { class: "st-own-foot" }, h("label", { class: "check" }, own.pin, S("pin")), h("button", { type: "submit", class: "btn-small primary" }, S("show"))));
  const markText = input("", { maxlength: 80, placeholder: S("markText"), "aria-label": S("markText") });

  // ---------------------------------------------------------------- a caster who watches (1.8)
  const watching = () => d.show.kind === "set" && (!d.show.own || d.show.watch);
  const RESULT = /SPLATS1:/, pasteNote = h("p", { class: "st-msg" }), ask = h("div", { class: "st-slot", role: "status" });
  let noteTimer = 0;
  const give = async (text) => {
    const ok = await act("/result", { text }, S("resultDone"));
    if (ok && d.pending) say(""); // the question is on the page
    // Said beside the field too: the top of the page can be out of sight.
    mount(pasteNote, ok ? (d.pending ? null : S("resultDone")) : msg.textContent);
    pasteNote.classList.toggle("bad", !ok);
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => mount(pasteNote), 9000);
  };
  const paste = input("", { class: "input st-paste", placeholder: S("resultPaste"), "aria-label": S("resultPaste"), autocomplete: "off", onPaste: (e) => {
    const text = e.clipboardData?.getData("text/plain") ?? "";
    e.preventDefault();
    give(text);
  }, onChange: () => {
    // Typed or dropped rather than pasted (the panel in OBS, a phone).
    if (paste.value.trim()) give(paste.value);
    paste.value = "";
  } });
  /** A result needs its two teams: SPLATS asks only when no name tells it. */
  const askTeams = () => h("section", { class: "card st-ask" }, h("p", {}, S("resultWho", { names: new Intl.ListFormat(L(), { type: "conjunction" }).format(d.pending.teams[0]) })),
    h("div", { class: "st-inline" }, ["a", "b"].map((k) => h("button", { type: "button", class: "btn-small st-team-btn", style: paint(d.show[k]), onClick: () => act("/result", { side: k }, S("resultDone")) }, teamName(k))),
      h("button", { type: "button", class: "link-btn", onClick: () => act("/result", { cancel: true }) }, S("resultSkip"))));

  const lit = (id) => d.show.card && d.show.card.id === id && (!d.show.card.until || Date.parse(d.show.card.until) > Date.now());
  const teamName = (k) => d.show[k].shown;
  const mapText = (g) => [g.rule ? t(`rulesShort.${g.rule}`) : null, d.stages.find((s) => s.id === g.stageId)?.name].filter(Boolean).join(" · ");
  const mark = async () => {
    if (await act("/mark", { text: markText.value }, S("marked"))) markText.value = "";
  };
  const replay = () => act("/replay", {}, "");
  const scene = (x) => act("/scene", { scene: x, min: ["live", "end", "hide", "teams"].includes(x) ? 0 : wait });

  // ---------------------------------------------------------------- the head
  function drawHead() {
    const o = d.obs, x = o.health, on = d.show.onAir;
    const pill = (text, cls = null) => h("span", { class: ["st-pill", cls] }, h("i"), text);
    const kinds = h("div", { class: "mx-tabs", role: "group", "aria-label": S("kind") }, ["set", "solo"].map((k) => h("button", { type: "button", class: "mx-tab", "aria-pressed": String(d.show.kind === k), disabled: !d.canDrive || d.onPhone, onClick: () => d.show.kind !== k && act("", { kind: k }) }, S(`kind_${k}`))));
    mount(head,
      h("div", { class: "st-title" }, h("h1", { class: "page-title" }, S("title")),
        h("div", { class: "st-pills" }, o.enabled && o.state !== "on" ? pill(S(o.state === "connecting" ? "obsWait" : "obsLost"), "off") : null,
          x?.streaming ? pill(S("streaming", { time: stamp(x.streamMs) }), "live") : null, x?.recording ? pill(S("recording", { time: stamp(x.recordMs) }), "live") : null,
          x?.streaming && x.lost !== null && x.lost > 0.005 ? pill(S("lost", { rate: x.lost.toLocaleString(L(), { style: "percent", maximumFractionDigits: 1 }) }), "bad") : null)),
      h("div", { class: "head-side" }, kinds, !d.canDrive ? null : on
        ? [h("span", { class: "st-air" }, S("onAir")), d.onPhone ? null : h("button", { type: "button", class: "btn-small", onClick: () => act("/off") }, S("stop"))]
        : h("button", { type: "button", class: "btn-small primary st-go", onClick: () => scene(d.show.scene === "end" ? "start" : d.show.scene) }, S("go"))));
  }

  // ---------------------------------------------------------------- the tabs
  function drawTabs() {
    const o = d.obs;
    mount(tabs, d.onPhone ? null : h("div", { class: "mx-tabs st-tabs", role: "tablist", "aria-label": S("title") }, TABS.map((k) => h("button", { type: "button", role: "tab", class: "mx-tab", "aria-selected": String(k === tab), onClick: () => go(k) }, k === "obs" ? ["OBS", h("i", { class: ["st-dot", o.state === "on" ? "ok" : o.enabled ? "bad" : null] })] : S(`tab_${k}`)))));
    // OBS kept the page it opened before the update: what is on air is not what this page shows.
    mount(old, d.obs.old && !d.onPhone ? h("section", { class: "card st-lost st-old" }, h("p", {}, S("oldScreen"))) : null);
    mount(ask, d.pending && d.canDrive ? askTeams() : null);
    // On the live tab, one line about OBS, never the steps again.
    mount(link, d.onPhone ? (d.canDrive ? null : h("p", { class: "muted" }, S("phoneFollows"))) : o.state === "on" || o.state === "connecting" ? null
      : h("section", { class: "card st-lost" }, h("p", {}, S(o.enabled && o.state !== "bad_password" ? "unreachable" : o.enabled ? "badPassword" : "notLinked")), h("button", { type: "button", class: "btn-small", onClick: () => go("obs") }, S(o.enabled ? "seeObs" : "linkTitle"))));
  }

  // ---------------------------------------------------------------- the screen and its scenes
  function drawScenes() {
    const names = scenesOf(d.show.kind), x = d.obs.health;
    mount(scenes,
      h("div", { class: "st-scenes" }, names.map((k) => h("button", { type: "button", "aria-pressed": String(d.show.onAir && d.show.scene === k), disabled: !d.canDrive, onClick: () => scene(k) }, S(`scene_${k}`), h("kbd", {}, SCENES.indexOf(k) + 1)))),
      h("p", { class: "muted small-note" }, S("hideHelp")),
      d.canDrive ? h("div", { class: "st-inline st-wait" }, h("span", { class: "muted" }, S("countdown")), select(S("countdown"), WAITS.map((m) => [m, m ? S("min", { n: m }) : S("without")]), wait, (v) => (wait = Number(v)))) : null,
      h("div", { class: "st-two" },
        h("button", { type: "button", class: "btn-small", disabled: !d.canDrive || d.obs.state !== "on" || d.replaying, onClick: replay }, d.replaying ? S("replaying") : S("replay"), h("kbd", {}, "R")),
        h("button", { type: "button", class: "btn-small", disabled: !d.canDrive || !d.show.onAir, onClick: mark }, S("mark"), h("kbd", {}, "M")),
        d.obs.state === "on" && x && !d.onPhone ? [
          h("button", { type: "button", class: "btn-small", onClick: () => act("/obs/output", { what: "record", on: !x.recording }) }, S(x.recording ? "recStop" : "rec")),
          h("button", { type: "button", class: ["btn-small", x.streaming ? "danger" : null], onClick: () => confirm(S(x.streaming ? "liveStopSure" : "liveSure")) && act("/obs/output", { what: "stream", on: !x.streaming }) }, S(x.streaming ? "liveStop" : "live")),
        ] : null),
      d.obs.state !== "on" && !d.onPhone ? h("p", { class: "muted small-note" }, S("replayNeeds")) : null);
  }

  // ---------------------------------------------------------------- the set
  function drawSet() {
    const s = d.show, side = (k) => h("div", { class: "st-side", style: paint(s[k]) }, h("span", { class: ["st-crest", s[k].logo ? "pic" : null] }, s[k].logo ? h("img", { src: s[k].logo, alt: "" }) : tagOf(teamName(k))), h("strong", {}, teamName(k)),
      d.canDrive ? h("div", { class: "st-pm" },
        h("button", { type: "button", "aria-label": S("minus", { team: teamName(k) }), disabled: !d.score[k], onClick: () => act("/game", { side: k, undo: true }) }, "−"),
        h("button", { type: "button", "aria-label": S("plus", { team: teamName(k) }), disabled: d.current === null, onClick: () => act("/game", { side: k }) }, "+")) : null);
    mount(scoreCard, h("div", { class: "st-vs" }, side("a"), h("b", { class: "st-num num" }, `${d.score.a} – ${d.score.b}`), side("b")),
      d.canDrive ? h("div", { class: "st-swap" }, h("button", { type: "button", class: "btn-small", "aria-pressed": String(s.look.flip), title: S("swapHelp"), onClick: () => act("/swap", { what: "sides" }) }, S("swapSides"), h("kbd", {}, "X")), h("button", { type: "button", class: "btn-small", onClick: () => act("/swap", { what: "colors" }) }, S("swapColors"))) : null,
      d.winner ? h("p", { class: "st-over" }, S("air.wins", { team: teamName(d.winner), x: d.score[d.winner], y: d.score[d.winner === "a" ? "b" : "a"] })) : null);
    mount(setCard, h("div", { class: "between" }, h("h2", {}, [`BO${s.bo}`, s.round || s.title].filter(Boolean).join(" · ")), d.canDrive && !d.onPhone ? h("div", { class: "st-inline" },
      h("button", { type: "button", class: "btn-small", onClick: () => go("prep") }, S("prepare")),
      d.score.a + d.score.b ? h("button", { type: "button", class: "btn-small", onClick: () => confirm(S("newSure")) && act("/new") }, S("newSet")) : null) : null),
      s.games.some((g) => g.rule || g.stageId || g.winner) ? h("ol", { class: "st-maps" }, s.games.map((g, i) => {
        const at = d.stages.find((x) => x.id === g.stageId);
        return h("li", { class: [i === d.current ? "now" : null, !g.winner && d.winner ? "off" : null] }, h("span", { class: "st-thumb" }, mapPhoto(at?.img), h("i", { class: "num" }, i + 1)), h("div", {}, h("strong", {}, at?.name ?? "—"), h("small", {}, g.rule ? t(`rules.${g.rule}`) : S("ruleAny"))),
          g.winner ? h("b", { class: "num", style: paint(s[g.winner]) }, g.a !== null && g.b !== null ? (g.ko ? t("outcome.ko") : `${g.a} – ${g.b}`) : tagOf(teamName(g.winner))) : i === d.current ? h("span", { class: "st-best" }, S(s.onAir && s.scene === "live" ? "playing" : "air.next")) : null);
      })) : h("div", { class: "st-none" }, h("p", {}, S("nothing")), d.canDrive && !d.onPhone ? h("button", { type: "button", class: "btn-small primary", onClick: () => go("prep") }, S("prepare")) : null),
      watching() ? h("div", { class: "st-watch" }, d.read.on ? null : h("p", { class: "muted small-note" }, S("neutral")), d.canDrive ? [paste, pasteNote, h("p", { class: "muted small-note" }, S("resultHow"))] : null)
        : h("p", { class: "muted small-note" }, S(s.look.auto ? "autoOn" : "autoOff")));
    const tb = d.table, cols = ["kills", "assists", "deaths", "specials"];
    mount(tableCard, tb ? h("section", { class: "card" }, h("h2", {}, S("players", { n: tb.n })), h("div", { class: "st-tables" }, ["a", "b"].map((k) =>
      h("table", { class: "data st-table", style: { "--c": s[k].color } }, h("thead", {}, h("tr", {}, h("th", {}, teamName(k)), cols.map((c) => h("th", { class: "num" }, S(`air.${c}`))))),
        h("tbody", {}, tb[k].map((p) => h("tr", {}, h("td", {}, h("strong", {}, p.name), h("small", { class: "muted" }, p.weaponName)), cols.map((c) => h("td", { class: ["num", p[c].best ? "st-best" : null] }, p[c].v ?? "—"))))))))) : null);
  }

  // ---------------------------------------------------------------- the match on screen, counted by itself (1.9.6)
  const facts = h("div", { class: "st-says st-facts" });
  function drawRead() {
    const r = d.read, m = r.match, s = d.show, drive = d.canDrive;
    const four = (x) => h("div", { class: "st-side4", style: { "--c": s[x.side].color } }, h("strong", {}, teamName(x.side)),
      h("div", { class: "st-guns" }, x.weapons.map((w, k) => h("span", { title: x.names[k] || w?.name || null }, weaponIcon(w?.img, w?.name ?? "?", 36), x.names[k] ? h("small", {}, x.names[k]) : null))),
      h("p", {}, h("b", { class: "num" }, x.up), " ", S("readUp"), h("span", { class: "muted" }, S("readReady", { n: x.ready }))));
    const turn = drive ? h("button", { type: "button", class: "btn-small", onClick: () => act("/read", { turn: true }) }, S("readTurn")) : null;
    if (!r.on || d.obs.state !== "on") {
      return mount(readCard, h("h2", {}, S("readTitle")), h("p", { class: "muted set-help" }, S("readHelp")), d.obs.state !== "on" ? h("p", { class: "muted small-note" }, S("readNeeds")) : null,
        drive && !d.onPhone ? h("button", { type: "button", class: "btn-small primary", disabled: d.obs.state !== "on", onClick: () => act("/read", { on: true }) }, S("readOn")) : null);
    }
    const word = { no_picture: "readDark", no_obs: "readNeeds", play: "readPlay" }[r.mode] ?? "readWait", last = r.last, score = last && (last.ko ? t("outcome.ko") : last.a !== null && last.b !== null ? `${last.a} – ${last.b}` : "");
    mount(readCard, h("div", { class: "between" }, h("h2", {}, S("readTitle")), m ? h("span", { class: "tag-pill num" }, fmtDuration(m.t)) : null),
      m ? [h("p", { class: "st-what" }, [m.rule ? t(`rulesShort.${m.rule}`) : null, m.stageName].filter(Boolean).join(" · ") || "…"),
        h("div", { class: "st-duel" }, four(m.four[0]), h("div", { class: "st-counts num" }, m.four.map((x) => h("b", { style: { "--c": s[x.side].color } }, x.left ?? "–"))), four(m.four[1])),
        h("div", { class: "st-inline" }, turn), m.sure ? null : h("p", { class: "muted small-note" }, S("readUnsure"))]
        : r.asked ? h("div", { class: "st-askwin" }, h("p", {}, S("readAsk")), drive ? h("div", { class: "st-inline" }, ["a", "b"].map((k) => h("button", { type: "button", class: "btn-small st-team-btn", style: paint(s[k]), onClick: () => act("/read", { side: k }) }, teamName(k))),
          h("button", { type: "button", class: "link-btn", onClick: () => act("/read", { skip: true }) }, S("readSkip"))) : null)
        : h("p", { class: "st-wait1" }, S(word)),
      !m && !r.asked && last?.winner ? h("div", { class: "st-lastread" }, h("p", {}, S("readLast", { n: last.n, team: teamName(last.winner), score, time: fmtDuration(last.sec ?? 0) })), drive ? h("div", { class: "st-inline" }, turn, h("button", { type: "button", class: "btn-small", onClick: () => act("/game", { side: last.winner, undo: true }) }, S("readSkip"))) : null) : null,
      drive && !d.onPhone ? h("div", { class: "st-readfoot" }, watching() ? h("label", { class: "check" }, h("input", { type: "checkbox", checked: s.look.facts, onChange: (e) => act("", { look: { facts: e.target.checked } }) }), S("readFacts")) : null,
        h("button", { type: "button", class: "link-btn", onClick: () => act("/read", { on: false }) }, S("readOff"))) : null);
  }
  /** What the match on screen has just shown, each fact one touch away from the air. */
  function drawFacts() {
    const l = (d.read.on && d.show.kind === "set" ? d.read.facts : []).slice(0, 5);
    facts.hidden = !l.length;
    mount(facts, l.length ? h("h3", {}, S("factsTitle")) : null, l.map((f) => h("div", { class: ["st-say", lit(f.id) ? "on" : null], style: f.side ? { "--c": d.show[f.side].color } : null },
      h("div", {}, h("b", { class: "num" }, fmtDuration(f.t)), h("p", {}, f.text)), d.canDrive ? h("button", { type: "button", class: "btn-small", onClick: () => (lit(f.id) ? act("/card", { clear: true }) : act("/card", { id: f.id, text: f.text, pin: own.pin.checked })) }, S(lit(f.id) ? "hide" : "show")) : null)));
  }

  // ---------------------------------------------------------------- what to say
  function drawSay() {
    drawFacts();
    const c = d.show.card, onCard = c && (!c.until || Date.parse(c.until) > Date.now());
    const row = (p) => h("div", { class: ["st-say", lit(p.id) ? "on" : null] },
      h("div", {}, p.value ? h("b", { class: "num" }, p.value) : null, h("p", {}, p.text), p.n ? h("span", { class: ["tag-pill", p.sure ? "win" : null] }, p.sure ? t("rel.sure") : t("rel.unsure")) : null),
      ...[d.canDrive ? h("button", { type: "button", class: "btn-small", onClick: () => (lit(p.id) ? act("/card", { clear: true }) : act("/card", { id: p.id, value: p.value, text: p.text, pin: own.pin.checked })) }, S(lit(p.id) ? "hide" : "show")) : null]);
    mount(sayList, onCard && c.id !== "build" && !d.points.some((p) => p.id === c.id) && !d.read.facts.some((f) => f.id === c.id) ? row({ id: c.id, value: c.value, text: c.text }) : null,
      d.points.length ? d.points.map(row) : d.show.kind === "set" && facts.hidden ? h("p", { class: "muted" }, S("sayNone")) : null);
  }

  // ---------------------------------------------------------------- the gear, when someone asks
  const gearCard = box("st-gear");
  function drawGear() {
    const on = lit("build");
    mount(gearCard, d.gear ? [h("h2", {}, S("build")), h("p", { class: "muted set-help" }, S("buildHelp")), h("p", { class: "st-gear-text" }, d.gear), h("div", { class: "st-inline" },
      d.canDrive ? h("button", { type: "button", class: ["btn-small", on ? null : "primary"], onClick: () => (on ? act("/card", { clear: true }) : act("/card", { id: "build", text: d.gear })) }, S(on ? "hide" : "show")) : null,
      h("button", { type: "button", class: "btn-small", onClick: async (e) => {
        await copyText(d.gear);
        e.target.textContent = S("copied");
      } }, S("buildCopy")))] : null);
  }

  // ---------------------------------------------------------------- the moments
  const label = (c) => (c.kind === "start" ? S("m_start") : c.kind === "end" ? S(d.show.kind === "set" ? "m_end" : "scene_end") : c.kind === "map" ? [S("air.map", { n: c.n }), mapText(d.show.games[c.n - 1] ?? {})].filter(Boolean).join(" · ") : c.text || S("m_mark"));
  function drawChapters() {
    if (chapterCard.contains(document.activeElement) && document.activeElement === markText) {
      const ol = chapterCard.querySelector("ol");
      return void (ol && mount(ol, d.chapters.map((c) => h("li", {}, h("span", { class: "num" }, stamp(c.ms)), label(c)))));
    }
    mount(chapterCard, h("div", { class: "between" }, h("h2", {}, S("chapters")), d.chapters.length ? h("button", { type: "button", class: "btn-small", onClick: async (e) => {
      await copyText(chapterLines(d.chapters, label).join("\n"));
      e.target.textContent = S("copied");
    } }, S("copyChapters")) : null),
      d.chapters.length ? h("ol", { class: "st-chapters" }, d.chapters.map((c) => h("li", {}, h("span", { class: "num" }, stamp(c.ms)), label(c)))) : h("p", { class: "muted set-help" }, S("chaptersNone")),
      d.canDrive && d.show.onAir ? h("form", { class: "st-inline", onSubmit: (e) => { e.preventDefault(); mark(); } }, markText, h("button", { type: "submit", class: "btn-small" }, S("mark"))) : null);
  }

  // ---------------------------------------------------------------- the page
  const screenCard = h("section", { class: "card st-screen" }, h("h2", {}, S("preview")), h("div", { class: "st-view" }, frame), scenes);
  const sayTitle = h("h2", {});
  const sayCard = h("section", { class: "card st-saycard" }, sayTitle, facts, sayList, ownForm);
  const grid = h("div", { class: "st-grid" }), body = h("div", { class: "st-body" });
  const now = () => d, pages = d.onPhone ? {} : { prep: prepTab(now, act), look: lookTab(now, act), obs: obsTab(now, act, ctx) };
  let kind = null, tab = d.onPhone ? "live" : ctx.studioSet ? "prep" : TABS.includes(arg) ? arg : "live", open = null;
  ctx.studioSet = null;
  function go(k) {
    tab = k;
    // The address says which tab, without opening the page again.
    history.replaceState(null, "", k === "live" ? "#/studio" : `#/studio/${k}`);
    draw();
    scrollTo({ top: 0 });
  }
  function draw() {
    if (closed) return;
    drawHead();
    drawTabs();
    if (open !== tab) {
      open = tab;
      mount(body, tab === "live" ? [link, grid] : pages[tab].el);
    }
    if (tab !== "live") return pages[tab].draw();
    if (kind !== d.show.kind) {
      kind = d.show.kind;
      grid.classList.toggle("solo", kind === "solo");
      mount(grid, h("div", {}, screenCard, chapterCard), kind === "set" ? h("div", {}, scoreCard, readCard, setCard, tableCard) : null, h("div", {}, sayCard, gearCard));
    }
    ownForm.hidden = !d.canDrive;
    mount(sayTitle, S(d.show.kind === "set" ? "sayTitle" : "soloSay"));
    drawScenes();
    if (kind === "set") {
      drawSet();
      drawRead();
    }
    drawSay();
    drawGear();
    drawChapters();
  }
  mount(root, head, tabs, old, ask, msg, body);
  draw();

  // ---------------------------------------------------------------- live
  const live = new EventSource("/api/studio/live");
  let reading = false, again = false;
  const read = async () => {
    if (reading) return void (again = true);
    reading = true;
    try {
      const next = await ctx.api.get("/api/studio");
      if (next.v >= d.v || next.v < 5) d = next;
      draw();
    } catch { /* SPLATS restarting: the next message reads again */ }
    reading = false;
    if (again) {
      again = false;
      read();
    }
  };
  live.addEventListener("message", (e) => Number(e.data) !== d.v && read());
  const slow = setInterval(async () => {
    // OBS's times and health, without the rest.
    if (d.obs.state !== "on") return;
    const o = await ctx.api.get("/api/studio/obs").catch(() => null);
    if (!o || closed) return;
    d.obs = { ...d.obs, state: o.state, health: o.health };
    drawHead();
    if (tab === "live") drawSay();
  }, 3000);
  // The match on screen, once a second while it is read.
  let asking = false, shown = "";
  const follow = setInterval(async () => {
    if (asking || closed || document.hidden || tab !== "live" || d.show.kind !== "set" || !d.show.onAir || !d.read.on) return;
    asking = true;
    const r = await ctx.api.get("/api/studio/read").catch(() => null), key = r && JSON.stringify(r);
    asking = false;
    if (!r || closed || key === shown) return;
    shown = key;
    d.read = r;
    drawRead();
    drawFacts();
  }, 1000);
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !d.canDrive || tab !== "live" || e.target.closest?.("input, select, textarea, [role=dialog]") || document.body.classList.contains("modal-open")) return;
    const k = e.key.toLowerCase();
    if (/^[1-7]$/.test(k) && scenesOf(d.show.kind).includes(SCENES[k - 1])) scene(SCENES[k - 1]);
    else if (k === "x" && d.show.kind === "set") act("/swap", { what: "sides" });
    else if (k === "r" && d.obs.state === "on") replay();
    else if (k === "m" && d.show.onAir) mark();
    else return;
    e.preventDefault();
  };
  document.addEventListener("keydown", onKey);
  // Ctrl+V anywhere on the page: the text of a result is recognized by itself.
  const onPaste = (e) => {
    const text = e.clipboardData?.getData("text/plain") ?? "";
    if (!d.canDrive || d.show.kind !== "set" || !RESULT.test(text) || e.target.closest?.("input, textarea")) return;
    e.preventDefault();
    give(text);
  };
  document.addEventListener("paste", onPaste);
  return () => {
    closed = true;
    pages.look?.stop();
    live.close();
    clearInterval(slow);
    clearInterval(follow);
    clearTimeout(msgTimer);
    clearTimeout(noteTimer);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("paste", onPaste);
  };
}
