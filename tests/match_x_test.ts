import { assertEquals } from "./_assert.ts";
import { placeIn } from "../app/analyze/top500.ts";
import { parseXRankingChunk, parseXSeasons } from "../app/collect/records.ts";

Deno.test("place in a top 500: your rank by power, or how far below the 500th", () => {
  const powers = Array.from({ length: 500 }, (_, i) => 3000 - i); // 3000 … 2501
  assertEquals(placeIn(powers, 3100), { rank: 1, gap: null });
  assertEquals(placeIn(powers, 2950.5), { rank: 51, gap: null });
  assertEquals(placeIn(powers, 2501), { rank: 500, gap: null });
  assertEquals(placeIn(powers, 2480.4), { rank: null, gap: 20.6 });
  assertEquals(placeIn([], 2000), { rank: null, gap: null });
  assertEquals(placeIn(powers.slice(0, 300), 2600), { rank: null, gap: null }); // an incomplete list cannot place you outside it
});

Deno.test("weapon tops: the best player per weapon, from the same season node as the top 500", () => {
  const node = {
    weaponTopsAr: {
      edges: [
        { cursor: "c1", node: { rank: 3, name: "Aa", nameId: "1111", xPower: 3050.1, weaponTop: true, weapon: { id: "V2VhcG9uLTUw", name: ".52 Gal", image2dThumbnail: { url: "https://x/52.png" } } } },
        { cursor: "c2", node: { rank: 17, name: "Bb", nameId: "2222", xPower: 2990.4, weapon: { id: "V2VhcG9uLTQw", name: "Splattershot Pro" } } },
      ],
      pageInfo: { endCursor: "c2", hasNextPage: true },
    },
    xRankingAr: { edges: [] },
  };
  const c = parseXRankingChunk({ node }, "zones", "weaponTops");
  assertEquals(c.entries.map((e) => [e.rank, e.name, e.weaponName, e.power]), [[3, "Aa", ".52 Gal", 3050.1], [17, "Bb", "Splattershot Pro", 2990.4]]);
  assertEquals([c.endCursor, c.hasNext], ["c2", true]);
  assertEquals(parseXRankingChunk({ node }, "zones").entries, []); // the top 500 field stays separate
});

Deno.test("X seasons: the current one first, then the past ones", () => {
  const s = parseXSeasons({
    xRanking: {
      currentSeason: { id: "s12", name: "Saison du frimas 2026", startTime: "2026-12-01T00:00:00Z", endTime: "2027-03-01T00:00:00Z" },
      pastSeasons: { nodes: [{ id: "s11", name: "Automne 2026" }, { id: "s10", name: "Été 2026" }] },
    },
  });
  assertEquals(s.map((x) => [x.id, x.current]), [["s12", true], ["s11", false], ["s10", false]]);
  assertEquals(parseXSeasons({}), []);
});

Deno.test("meta of both divisions: counts added up weapon by weapon", async () => {
  const { mergeCounts } = await import("../app/analyze/top500.ts");
  const a = { at: "2026-12-07T10:00:00Z", seasonId: "a12", seasonName: "Chill", total: 500, weapons: [{ weaponId: "W1", weaponName: ".52", n: 40 }, { weaponId: "W2", weaponName: "Pro", n: 30 }] };
  const b = { at: "2026-12-07T09:00:00Z", seasonId: "p12", seasonName: "Chill", total: 500, weapons: [{ weaponId: "W2", weaponName: "Pro", n: 50 }, { weaponId: "W3", weaponName: "Jr", n: 10 }] };
  const m = mergeCounts(a, b);
  assertEquals([m.total, m.at], [1000, "2026-12-07T09:00:00Z"]); // the older of the two counts
  assertEquals(m.weapons.map((w) => [w.weaponId, w.n]), [["W2", 80], ["W1", 40], ["W3", 10]]);
});

Deno.test("Series in progress: found on the group that carries a challenge (groups have no mode field)", async () => {
  const { parseSeriesState } = await import("../app/collect/records.ts");
  const open = { bankaraMatchChallenge: null, xMatchMeasurement: null, historyDetails: { nodes: [{ id: "o1" }] } };
  const live = { bankaraMatchChallenge: { winCount: 2, loseCount: 1, maxWinCount: 5, maxLoseCount: 3, state: "INPROGRESS", isPromo: false }, historyDetails: { nodes: [{ id: "s1" }] } };
  const done = { bankaraMatchChallenge: { winCount: 5, loseCount: 2, maxWinCount: 5, maxLoseCount: 3, state: "SUCCEEDED", isPromo: true }, historyDetails: { nodes: [] } };
  const wrap = (nodes: unknown[]) => ({ bankaraBattleHistories: { historyGroups: { nodes } } });
  assertEquals(parseSeriesState(wrap([open, live, done])), { wins: 2, losses: 1, maxWins: 5, maxLosses: 3, promo: false });
  assertEquals(parseSeriesState(wrap([done, open])), null); // the newest series is over
  assertEquals(parseSeriesState(wrap([])), null);
  assertEquals(parseSeriesState(null), null);
});
