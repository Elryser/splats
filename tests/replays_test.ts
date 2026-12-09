import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { attachReplays } from "../app/collect/replays.ts";
import { matchKey } from "../app/collect/match_key.ts";

const fx = generateFixtures(42);
const ids = [...fx.battles.keys()];
const NOW = new Date("2026-12-04T08:00:00Z");

function repoWith(n: number) {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000", level: 600 });
  for (const id of ids.slice(0, n)) repo.insertMatch(normalizeVs(fx.battles.get(id)!, "acc"));
  return repo;
}

function code(repo: Repo, key: string) {
  return repo.getMatch("acc", key)?.replayCode ?? null;
}

Deno.test("replay attaches by battle id", () => {
  const repo = repoWith(3);
  const r = attachReplays(repo, "acc", [{ code: "RAAAABBBBCCCCDDDD", battleId: ids[1], playedTime: null }], NOW);
  assertEquals(r.listed, 1);
  assertEquals(r.attached, 1);
  assertEquals(r.unmatched, []);
  assertEquals(code(repo, matchKey(ids[1])), "RAAAABBBBCCCCDDDD");
});

Deno.test("replay attaches by played time when the id does not match", () => {
  const repo = repoWith(3);
  const m = repo.getMatch("acc", matchKey(ids[2]))!;
  const other = btoa(atob(ids[2]).replace(/_[0-9a-f-]{36}/, "_00000000-0000-0000-0000-000000000000"));
  const played = new Date(Date.parse(m.playedAt) + 1000).toISOString();
  const r = attachReplays(repo, "acc", [{ code: "RTIME", battleId: other, playedTime: played }], NOW);
  assertEquals(r.attached, 1);
  assertEquals(code(repo, m.key), "RTIME");
});

Deno.test("unparsable replay id is reported as unknown_id", () => {
  const repo = repoWith(1);
  const r = attachReplays(repo, "acc", [{ code: "RBAD", battleId: "not-base64!", playedTime: "2020-01-01T00:00:00Z" }], NOW);
  assertEquals(r.attached, 0);
  assertEquals(r.unmatched.map((u) => [u.reason, u.playedTime]), [["unknown_id", "2020-01-01T00:00:00Z"]]);
});

Deno.test("replay of a match not stored is reported as not_stored", () => {
  const repo = repoWith(1);
  const r = attachReplays(repo, "acc", [{ code: "RMISS", battleId: ids[5], playedTime: null }], NOW);
  assertEquals(r.attached, 0);
  assertEquals(r.unmatched.map((u) => u.reason), ["not_stored"]);
});

Deno.test("replay without id and without time is reported as no_id", () => {
  const repo = repoWith(1);
  const r = attachReplays(repo, "acc", [{ code: "RNONE", battleId: null, playedTime: null }], NOW);
  assertEquals(r.unmatched.map((u) => [u.reason, u.playedTime, u.nearestSec]), [["no_id", null, null]]);
  assertEquals(r.at, NOW.toISOString());
});

Deno.test("replay attaches by the timestamp inside an unusual id", () => {
  const repo = repoWith(3);
  const m = repo.getMatch("acc", matchKey(ids[0]))!;
  const ts = m.key.split("_")[0];
  const odd = btoa(`ReplayHistoryDetail-u-someone:${ts}`).replace(/=+$/, "");
  const r = attachReplays(repo, "acc", [{ code: "RODD", battleId: odd, playedTime: null }], NOW);
  assertEquals(r.attached, 1);
  assertEquals(code(repo, m.key), "RODD");
});

Deno.test("replay attaches to the nearest match within a minute", () => {
  const repo = repoWith(3);
  const m = repo.getMatch("acc", matchKey(ids[1]))!;
  const played = new Date(Date.parse(m.playedAt) + 40_000).toISOString();
  const r = attachReplays(repo, "acc", [{ code: "RNEAR", battleId: "%%%", playedTime: played }], NOW);
  assertEquals(r.attached, 1);
  assertEquals(code(repo, m.key), "RNEAR");
});

Deno.test("a miss reports the id shape and the distance to the nearest match", () => {
  const repo = repoWith(1);
  const m = repo.getMatch("acc", matchKey(ids[0]))!;
  const far = new Date(Date.parse(m.playedAt) - 3 * 3600_000).toISOString();
  const id = btoa("Something-u-abcdef123456:LIST:x_12345678-1234-1234-1234-123456789abc");
  const r = attachReplays(repo, "acc", [{ code: "RFAR", battleId: id, playedTime: far }], NOW);
  assertEquals(r.attached, 0);
  assertEquals(r.unmatched[0].idShape, "Something-u-*:LIST:x_<uuid>");
  assertEquals(r.unmatched[0].nearestSec, 3 * 3600);
});

Deno.test("a code keeps the time SPLATS first saw it: the closest to its upload SplatNet lets us know", () => {
  const repo = repoWith(3);
  const key = matchKey(ids[1]);
  const seen = (at: string, c: string) => attachReplays(repo, "acc", [{ code: c, battleId: ids[1], playedTime: null }], new Date(at));
  seen("2026-12-04T08:00:00Z", "RAAAABBBBCCCCDDDD");
  seen("2026-12-05T08:00:00Z", "RAAAABBBBCCCCDDDD");
  assertEquals(repo.getMatch("acc", key)!.replayAt, "2026-12-04T08:00:00.000Z");
  seen("2026-12-06T08:00:00Z", "RZZZZYYYYXXXXWWWW"); // uploaded again: a new code, a new date
  assertEquals(repo.getMatch("acc", key)!.replayAt, "2026-12-06T08:00:00.000Z");
});
