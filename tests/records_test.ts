import { assertEquals } from "./_assert.ts";
import {
  parseProfileExtras,
  parseStageRecords,
  keyPaths,
  parseWeaponRecords,
  parseXRankingChunk,
  parseXRankingSeason,
} from "../app/collect/records.ts";

Deno.test("parseProfileExtras reads trophies, badges, weapon power and X ranks", () => {
  const e = parseProfileExtras({
    winCountTotal: 17637,
    bankaraMatchOpenPlayHistory: { attend: 751, gold: 24, silver: 133, bronze: 334 },
    leagueMatchPlayHistory: { attend: 30, gold: 1, silver: 5, bronze: 12 },
    allBadges: [
      { id: "QmFkZ2UtMQ==", image: { url: "https://x/badge1.png" }, description: "Top 500" },
      { id: "QmFkZ2UtMQ==", image: { url: "https://x/badge1.png" } },
      { id: "QmFkZ2UtMg==", image: { url: "https://x/badge2.png" } },
    ],
    weaponPowerMeasureNum: 1,
    maxWeaponPowerTotal: 2137.5,
    xMatchRankAr: null,
    xMatchRankLf: 812,
    xMatchMaxAr: { power: 2142.5, rank: 23760, rankUpdateSeasonName: "Sizzle Season 2024", powerUpdateTime: "2026-09-06T10:00:00Z" },
    seasonHistories: {
      edges: [{ node: { seasonName: "Drizzle Season 2026", xMatchHistory: { powerAr: 2100.2, rankAr: 30111, powerCl: null, rankCl: null } } }],
    },
  });
  assertEquals(e.trophies.open, { attend: 751, gold: 24, silver: 133, bronze: 334 });
  assertEquals(e.trophies.challenge, { attend: 30, gold: 1, silver: 5, bronze: 12 });
  assertEquals(e.badges.length, 2);
  assertEquals(e.badges[0], { id: "QmFkZ2UtMQ==", img: "https://x/badge1.png", desc: "Top 500" });
  assertEquals(e.weaponPower, { measured: 1, max: 2137.5 });
  assertEquals(e.xRankNow.zones, null);
  assertEquals(e.xRankNow.tower, 812);
  assertEquals(e.xMaxDates.zones, "2026-09-06T10:00:00Z");
  assertEquals(e.xSeasons, [{ season: "Drizzle Season 2026", rules: { zones: { power: 2100.2, rank: 30111 } } }]);
});

Deno.test("parseProfileExtras leaves blanks when the fields are missing", () => {
  const e = parseProfileExtras({});
  assertEquals(e.trophies, { open: null, challenge: null });
  assertEquals(e.badges, []);
  assertEquals(e.weaponPower, { measured: null, max: null });
  assertEquals(e.xSeasons, []);
});

Deno.test("parseWeaponRecords keeps stars, wins, paint, vibes and Series Weapon Power", () => {
  const r = parseWeaponRecords({
    weaponRecords: {
      nodes: [{
        weaponId: 50,
        name: "Calibre 2000",
        image2d: { url: "https://x/w50.png" },
        weaponCategory: { name: "Lanceurs", weaponCategoryId: 0 },
        subWeapon: { name: "Mur d'encre", image: { url: "https://x/s.png" } },
        specialWeapon: { name: "Ultra-tamponneur", image: { url: "https://x/sp.png" } },
        stats: {
          level: 10, expToLevelUp: 0, win: 11759, paint: 16942253, vibes: 5.5, lastUsedTime: "2026-12-04T20:00:00Z",
          currentWeaponPowerOrder: null, maxWeaponPower: 2137.5,
        },
      }, { weaponId: 1010, name: "Never used", stats: { level: 0, win: 0, paint: 0, vibes: null, lastUsedTime: null } }],
    },
  });
  assertEquals(r.length, 2);
  assertEquals(r[0].id, btoa("Weapon-50"));
  assertEquals(r[0].level, 10);
  assertEquals(r[0].win, 11759);
  assertEquals(r[0].vibes, 5.5);
  assertEquals(r[0].powerNow, null);
  assertEquals(r[0].powerMax, 2137.5);
  assertEquals(r[0].category, "Lanceurs");
  assertEquals(r[1].powerMax, null);
});

Deno.test("parseWeaponRecords reads the 10.0 weapon page whatever its wrapper, power by key name", () => {
  const r = parseWeaponRecords({
    bestNine: { weapons: [{ weaponId: 50, name: "Calibre 2000", seriesWeaponPower: 2050.2 }] },
    weapons: {
      edges: [
        {
          node: {
            weaponId: 50, name: "Calibre 2000", image2d: { url: "https://x/w50.png" },
            subWeapon: { id: "U3ViV2VhcG9uLTE=", name: "Mur d'encre" },
            stats: { level: 10, win: 12, paint: 100, seriesWeaponPower: { current: 2050.2, highest: 2101.5 } },
          },
        },
        {
          node: {
            id: btoa("Weapon-40"), name: ".52 Gal",
            stats: { level: 3, win: 2, paint: 10, currentWeaponPowerOrder: { order: 812, weaponPower: 1890 }, maxWeaponPower: 1990 },
          },
        },
      ],
    },
  });
  assertEquals(r.length, 2);
  const cal = r.find((w) => w.id === btoa("Weapon-50"))!;
  assertEquals([cal.level, cal.win, cal.powerNow, cal.powerMax, cal.img, cal.subName], [10, 12, 2050.2, 2101.5, "https://x/w50.png", "Mur d'encre"]);
  const gal = r.find((w) => w.id === btoa("Weapon-40"))!;
  assertEquals([gal.name, gal.powerNow, gal.powerMax], [".52 Gal", 1890, 1990]);
});

Deno.test("parseWeaponRecords finds nothing in a page without weapons", () => {
  assertEquals(parseWeaponRecords({ currentPlayer: { name: "x", weaponCategory: { weaponCategoryId: 2 } } }), []);
});

Deno.test("parseStageRecords gives Nintendo's lifetime win rate per rule", () => {
  const r = parseStageRecords({
    stageRecords: {
      nodes: [{
        vsStageId: 13,
        name: "Chaland Flétan",
        originalImage: { url: "https://x/st.png" },
        stats: { lastPlayedTime: "2026-12-01T00:00:00Z", winRateAr: 0.586, winRateLf: null, winRateGl: 0.5, winRateCl: 0.61, winRateTw: 0.4 },
      }],
    },
  });
  assertEquals(r[0].id, btoa("VsStage-13"));
  assertEquals(r[0].rates, { turf: 0.4, zones: 0.586, tower: null, rainmaker: 0.5, clams: 0.61 });
});

Deno.test("X Ranking: current season, then one rule's holders with cursor", () => {
  assertEquals(
    parseXRankingSeason({ xRanking: { currentSeason: { id: "WFJhbmtpbmdTZWFzb24tcDo1", name: "Chill 2026", startTime: "a", endTime: "b", lastUpdateTime: "c" } } }),
    { id: "WFJhbmtpbmdTZWFzb24tcDo1", name: "Chill 2026", start: "a", end: "b", updated: "c" },
  );
  assertEquals(parseXRankingSeason({ xRanking: { currentSeason: null, pastSeasons: { nodes: [{ id: "old", name: "Fall" }] } } })?.id, "old");
  const c = parseXRankingChunk({
    xRanking: {
      xRankingAr: {
        edges: [{ node: { rank: 1, xPower: 3412.1, name: "Melon", nameId: "1234", byname: "Pro", weapon: { id: "w", name: ".52", image2d: { url: "u" } }, nameplate: { background: { image: { url: "bg" }, textColor: { r: 1, g: 1, b: 1 } }, badges: [null, { image: { url: "b" } }] } } }],
        pageInfo: { endCursor: "C25", hasNextPage: true },
      },
    },
  }, "zones");
  assertEquals(c.entries[0].rank, 1);
  assertEquals(c.entries[0].power, 3412.1);
  assertEquals(c.entries[0].nameplate, { bg: "bg", text: "#ffffff", badges: [null, "b", null] });
  assertEquals(c.endCursor, "C25");
  assertEquals(c.hasNext, true);
  assertEquals(parseXRankingChunk({ node: {} }, "clams"), { entries: [], endCursor: null, hasNext: false });
});

Deno.test("keyPaths describes a page's shape without its values, for the log", () => {
  assertEquals(keyPaths({ a: { b: 1, c: [{ d: "x" }] }, e: null }), ["a", "a.b", "a.c[]", "a.c[].d", "e"]);
});
