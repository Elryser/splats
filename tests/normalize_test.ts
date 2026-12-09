import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { parseBattleId, playerUidFromId } from "../app/collect/match_key.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import type { VsInfo } from "../app/collect/source.ts";

const fx = generateFixtures(42);
const all = [...fx.battles.values()];
const find = (pred: (v: VsInfo) => boolean) => structuredClone(all.find(pred)!);

Deno.test("same match from two lists gets one key", () => {
  const recent = fx.lists.latest[0];
  const typed = [...fx.battles.keys()].find((id) => parseBattleId(id).key === parseBattleId(recent).key)!;
  assertEquals(parseBattleId(recent).list, "RECENT");
  assertEquals(parseBattleId(typed).list === "RECENT", false);
  assertEquals(parseBattleId(recent).key, parseBattleId(typed).key);
  assertEquals(parseBattleId(typed).time instanceof Date, true);
});

Deno.test("player uid comes from the trailing u- part", () => {
  const p = all[0].detail.myTeam.players[1];
  assertEquals(playerUidFromId(p.id)?.length, 20);
  assertEquals(playerUidFromId("not-base64!"), null);
});

Deno.test("kills exclude assists", () => {
  const v = find((v) => v.detail.vsMode.mode === "X_MATCH");
  const me = v.detail.myTeam.players.find((p) => p.isMyself)!;
  me.result = { kill: 9, death: 4, assist: 3, special: 2, noroshiTry: null };
  const m = normalizeVs(v, "acc");
  assertEquals([m.self.kills, m.self.assists, m.self.deaths, m.self.specials], [6, 3, 4, 2]);
});

Deno.test("outcome mapping", () => {
  const base = find((v) => v.detail.vsMode.mode === "X_MATCH");
  const out = (j: VsInfo["detail"]["judgement"]) => {
    const v = structuredClone(base);
    v.detail.judgement = j;
    return normalizeVs(v, "acc").outcome;
  };
  assertEquals([out("WIN"), out("LOSE"), out("DEEMED_LOSE"), out("EXEMPTED_LOSE"), out("DRAW")], ["win", "loss", "loss", "excluded", "excluded"]);
});

Deno.test("mode and rule mapping", () => {
  const v = find((v) => v.detail.vsMode.mode === "BANKARA");
  v.detail.bankaraMatch!.mode = "CHALLENGE";
  v.detail.vsRule.rule = "LOFT";
  const m = normalizeVs(v, "acc");
  assertEquals([m.mode, m.rule], ["anarchy_series", "tower"]);
  const x = find((v) => v.detail.vsMode.mode === "X_MATCH");
  x.detail.vsRule.rule = "CLAM";
  assertEquals([normalizeVs(x, "acc").mode, normalizeVs(x, "acc").rule], ["x", "clams"]);
  const t = find((v) => v.detail.vsMode.mode === "REGULAR");
  assertEquals([normalizeVs(t, "acc").mode, normalizeVs(t, "acc").rule], ["turf", "turf"]);
});

Deno.test("disconnected player with null result", () => {
  const v = find((v) => v.detail.myTeam.players.some((p) => p.result === null));
  const m = normalizeVs(v, "acc");
  const p = m.players.find((p) => p.kills === null)!;
  assertEquals([p.kills, p.assists, p.deaths, p.specials], [null, null, null, null]);
  assertEquals(m.players.length, 8);
});

Deno.test("tricolor three teams", () => {
  const v = find((v) => v.detail.vsRule.rule === "TRI_COLOR");
  const m = normalizeVs(v, "acc");
  assertEquals(m.players.length, 8);
  assertEquals([...new Set(m.players.map((p) => p.team))].sort(), ["mine", "other1", "other2"]);
  assertEquals([m.mode, m.rule], ["fest", "tricolor"]);
});

Deno.test("x match without xMatch block", () => {
  const v = find((v) => v.detail.vsMode.mode === "X_MATCH");
  v.detail.xMatch = null;
  const m = normalizeVs(v, "acc");
  assertEquals(m.xpBefore, null);
});

Deno.test("anarchy fields from listNode and bankaraMatch", () => {
  const v = find((v) => v.detail.vsMode.mode === "BANKARA");
  v.listNode = { id: v.detail.id, udemae: "S+42", judgement: "WIN", bankaraMatch: { earnedUdemaePoint: 8 } };
  v.detail.bankaraMatch = { mode: "OPEN", earnedUdemaePoint: 8, bankaraPower: { power: 1912.4 } };
  const m = normalizeVs(v, "acc");
  assertEquals([m.anarchyRank, m.anarchyPointsDelta, m.anarchyPower], ["S+42", 8, 1912.4]);
});

Deno.test("self player, gear and scores", () => {
  const v = find((v) => v.detail.vsMode.mode === "X_MATCH" && v.detail.knockout === "NEITHER");
  const m = normalizeVs(v, "acc");
  assertEquals(m.self.isSelf, true);
  assertEquals(m.self.weaponName, ".52 Gal");
  assertEquals(m.self.gear.head.main.name, "Opening Gambit");
  assertEquals(m.self.gear.head.subs.length, 3);
  assertEquals(typeof m.myScore, "number");
  assertEquals(m.key, parseBattleId(v.detail.id).key);
});

Deno.test("Series: the weapon's Series power after the match and the set position after it", () => {
  const v = find((x) => x.detail.bankaraMatch?.mode === "CHALLENGE");
  v.detail.bankaraMatch = { ...v.detail.bankaraMatch!, weaponPower: 2034.5 } as never;
  v.challengeProgress = { index: 1, winCount: 3, loseCount: 1 };
  v.groupInfo = {
    bankaraMatchChallenge: {
      winCount: 4, loseCount: 1, maxWinCount: 5, maxLoseCount: 3, state: "INPROGRESS", isPromo: false, isUdemaeUp: null,
      udemaeAfter: null, earnedUdemaePoint: null,
    },
    xMatchMeasurement: null,
  };
  const m = normalizeVs(v, "acc");
  assertEquals(m.seriesPower, 2034.5);
  assertEquals(m.set, { wins: 3, losses: 1, maxWins: 5, maxLosses: 3, placement: false });
});

Deno.test("X: the set position after the match, placement matches flagged", () => {
  const v = find((x) => x.detail.vsMode?.mode === "X_MATCH");
  v.challengeProgress = { index: 0, winCount: 2, loseCount: 2 };
  v.groupInfo = {
    bankaraMatchChallenge: null,
    xMatchMeasurement: {
      state: "COMPLETED", xPowerAfter: 2100, isInitial: false, winCount: 2, loseCount: 3, maxInitialBattleCount: 5,
      maxWinCount: 3, maxLoseCount: 3, vsRule: { name: "Zones", rule: "AREA", id: "r" },
    },
  };
  assertEquals(normalizeVs(v, "acc").set, { wins: 2, losses: 2, maxWins: 3, maxLosses: 3, placement: false });
  v.groupInfo.xMatchMeasurement!.isInitial = true;
  assertEquals(normalizeVs(v, "acc").set?.placement, true);
  v.challengeProgress = null;
  assertEquals(normalizeVs(v, "acc").set, null);
  assertEquals(normalizeVs(v, "acc").seriesPower, null);
});

Deno.test("medals: name and gold or silver, as SplatNet gives them", () => {
  const v = find((v) => v.detail.vsMode.mode === "X_MATCH");
  v.detail.awards = [{ name: "First Splat!", rank: "GOLD" }, { name: "#2 Splat Zone Guard", rank: "SILVER" }];
  assertEquals(normalizeVs(v, "acc").awards, [{ name: "First Splat!", gold: true }, { name: "#2 Splat Zone Guard", gold: false }]);
});

Deno.test("Series: how it ended, as SplatNet tells it on the group (points, promotion, rank after); null elsewhere", () => {
  const v = find((x) => x.detail.bankaraMatch?.mode === "CHALLENGE");
  v.challengeProgress = { index: 0, winCount: 5, loseCount: 1 };
  v.groupInfo = {
    bankaraMatchChallenge: {
      winCount: 5, loseCount: 1, maxWinCount: 5, maxLoseCount: 3, state: "SUCCEEDED", isPromo: true, isUdemaeUp: true,
      udemaeAfter: "S+1", earnedUdemaePoint: 250,
    },
    xMatchMeasurement: null,
  };
  assertEquals(normalizeVs(v, "acc").seriesEnd, { state: "SUCCEEDED", promo: true, rankUp: true, rankAfter: "S+1", points: 250 });
  v.groupInfo.bankaraMatchChallenge = { ...v.groupInfo.bankaraMatchChallenge!, state: "INPROGRESS", isUdemaeUp: null, udemaeAfter: null, earnedUdemaePoint: null };
  assertEquals(normalizeVs(v, "acc").seriesEnd, { state: "INPROGRESS", promo: true, rankUp: null, rankAfter: null, points: null });
  assertEquals(normalizeVs(find((x) => x.detail.vsMode?.mode === "X_MATCH"), "acc").seriesEnd, null);
});
