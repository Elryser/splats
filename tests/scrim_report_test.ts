import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { reportOf, shows, toReview, usualOf, weakPoints } from "../app/team/scrim_report.ts";
import { setPayload } from "../app/team/team_api.ts";
import { Localizer } from "../app/lexicon/localize.ts";
import { digest } from "../app/film/store.ts";
import type { TeamRow } from "../app/analyze/performance.ts";
import type { Film } from "../app/ui/js/vision/facts.js";

const row = (key: string, o: Partial<TeamRow>): TeamRow => ({ key, outcome: "win", rule: "zones", mode: "private", durationSec: 300, playedAt: "2026-12-20T20:00:00Z", team: "mine", isSelf: false, uid: "a", name: "A", nameId: "1", weaponId: "40", weaponName: "Shot", specialId: null, specialName: null, kills: 8, assists: 1, deaths: 6, specials: 3, paint: 900, ...o });

Deno.test("each player next to what they usually do: per match, in matches as long, and only a plain gap is pointed at", () => {
  const before = Array.from({ length: 20 }, (_, i) => row(`b${i}`, {})), rows = [...before, row("s1", { deaths: 12, kills: 9, durationSec: 300 }), row("s2", { deaths: 11, kills: 8, durationSec: 300 }), row("s2", { uid: "b", name: "B", kills: 1 }), row("s2", { uid: "z", team: "other1" })];
  const u = usualOf(rows, { rows: rows.slice(20) }), a = u.get("a")!;
  assertEquals([a.deaths, a.kills.way, a.kills.now, a.kills.usual], [{ now: 11.5, usual: 6, way: "up" }, null, 8.5, 8]);
  // Never seen before: no usual, and nothing said. The other team is not in it.
  assertEquals([u.get("b")!.kills, [...u.keys()]], [{ now: 1, usual: null, way: null }, ["a", "b"]]);
  // A set of matches twice as long: what is usual is twice as much.
  assertEquals(usualOf([...before, row("l", { durationSec: 600, deaths: 12 })], { rows: [row("l", { durationSec: 600, deaths: 12 })] }).get("a")!.deaths, { now: 12, usual: 12, way: null });
});

Deno.test("two matches to look at again: a defeat that could have gone the other way first, never the same map and mode twice", () => {
  const m = (key: string, o: Record<string, unknown>) => ({ key, rule: "zones" as const, stageId: key, outcome: "loss" as const, knockout: null, myScore: 0, theirScore: 100, durationSec: 300, ...o }) as Parameters<typeof toReview>[0][number];
  const set = [m("w", { outcome: "win", myScore: 100, theirScore: 98 }), m("far", { myScore: 5, theirScore: 90 }), m("near", { myScore: 60, theirScore: 64 }), m("near2", { stageId: "near", myScore: 60, theirScore: 66 }), m("ko", { knockout: "loss", durationSec: 280 })];
  assertEquals(toReview(set, new Map()), [{ key: "near", why: { id: "close", n: 4 } }, { key: "ko", why: { id: "late", sec: 280 } }]);
  // Only wins: the narrowest one.
  assertEquals(toReview([set[0]], new Map()), [{ key: "w", why: { id: "won", n: 2 } }]);
  // A film says why, unless the score already does.
  const d = (id: string, w = 0.8) => ({ found: [{ id, good: false, w, you: false }] });
  assertEquals(toReview([m("far", { myScore: 5, theirScore: 90 }), m("ko", { knockout: "loss", durationSec: 280 })], new Map<string, unknown>([["far", d("wasted", 1.2)], ["ko", d("led")]])).map((x) => x.why), [{ id: "film", found: "led" }, { id: "film", found: "wasted" }]);
  assertEquals(toReview([], new Map()), []);
});

Deno.test("what the films keep showing: twice at least, once when there is a single film", () => {
  const f = (id: string, w: number) => ({ id, w });
  assertEquals(shows([[f("a", 0.3), f("b", 0.9)], [f("a", 0.3), f("c", 0.5)], [f("b", 0.2), f("a", 0.1)]], 3), [{ id: "a", n: 3 }, { id: "b", n: 2 }]);
  assertEquals([shows([[f("a", 0.3), f("b", 0.9)]], 1), shows([], 3)], [[{ id: "b", n: 1 }], []]);
});

Deno.test("the page of a set carries its report, with their faults once a film was read", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const acc = app.accountId!, loc = new Localizer(app.repo.lexicon(), "fr-FR"), last = app.repo.allMatches({ accountId: acc, modes: ["private"] }).at(-1)!;
  // Theirs fall one after the other and never regroup; ours stand.
  const film = { v: 1, len: last.durationSec, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: [[], [], [], [], ...[0, 1, 2, 3].map((k) => Array.from({ length: 5 }, (_, i) => [20 + k * 9 + i * 48, 28.5 + k * 9 + i * 48]))], ready: Array(8).fill([]), counts: null, hold: [[], []], blind: [], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 1 }, eyes: null } as unknown as Film;
  app.repo.saveFilm(acc, last.key, "file", film, digest(film, 0, last.outcome, app.repo.seats(acc, last.key)), "2026-12-28T00:00:00Z");
  const team = (await import("../app/team/sets.ts")).buildSets(app.repo.teamRows({ accountId: acc, modes: ["private"] })), set = team.find((s) => s.matches.some((m) => m.key === last.key))!, p = setPayload(app.repo, acc, set.id, loc)!;
  assertEquals(p.report.films, 1);
  assert_(p.report.review.length > 0 && Object.keys(p.report.usual).length >= 4);
  const weak = weakPoints(app.repo, acc, [last]);
  assertEquals([weak.films, p.report.theirs.map((x) => x.id)], [1, weak.found.map((x) => x.id)]);
  assert_(weak.found.length > 0);
  assertEquals(reportOf(app.repo, acc, [], { ...set, rows: [] }, []), { usual: {}, review: [], films: 0, work: [], well: [], theirs: [] });
  app.close();
});
