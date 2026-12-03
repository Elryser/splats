import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Archive } from "../app/collect/archive.ts";
import { recomputeXp } from "../app/collect/xp.ts";
import type { VsInfo } from "../app/collect/source.ts";

const fx = generateFixtures(42);
const xs = [...fx.battles.values()].filter((v) => v.detail.vsMode.mode === "X_MATCH");

async function setup(infos: VsInfo[]) {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000" });
  const archive = new Archive(await Deno.makeTempDir());
  for (const v of infos) {
    const m = normalizeVs(v, "acc");
    repo.insertMatch(m);
    await archive.write("acc", m.key, v);
  }
  return { repo, archive };
}

function zonesChain(): VsInfo[] {
  // three zones matches 1h apart, then one tower match in between
  const base = structuredClone(xs[10]);
  const mk = (i: number, xp: number, rule: "AREA" | "LOFT", initial = false): VsInfo => {
    const v = structuredClone(base);
    const ts = `2026112${i}T200000`;
    v.detail.id = btoa(`VsHistoryDetail-u-self:XMATCH:${ts}_0f8fad5b-d9cb-469f-a165-7086772895${i}e`.replace("95" + i + "e", "95" + i + "e"));
    v.detail.id = btoa(`VsHistoryDetail-u-self:XMATCH:${ts}_0f8fad5b-d9cb-469f-a165-70867728950${i}`);
    v.detail.playedTime = `2026-11-2${i}T20:00:00Z`;
    v.detail.vsRule.rule = rule;
    v.detail.xMatch = { lastXPower: xp };
    v.groupInfo = {
      bankaraMatchChallenge: null,
      xMatchMeasurement: {
        state: initial ? "INPROGRESS" : "COMPLETED", xPowerAfter: initial ? null : 2015.1, isInitial: initial,
        winCount: 3, loseCount: 2, maxInitialBattleCount: 5, maxWinCount: 5, maxLoseCount: 5,
        vsRule: { name: "", rule, id: "" },
      },
    };
    return v;
  };
  return [mk(1, 2000.0, "AREA"), mk(2, 1980.0, "LOFT"), mk(3, 2012.4, "AREA"), mk(4, 2003.5, "AREA")];
}

Deno.test("xp chains within a rule and ends on the measurement result", async () => {
  const { repo, archive } = await setup(zonesChain());
  await recomputeXp(repo, archive, "acc");
  const zones = repo.xMatchesByRule("acc", "zones").map((r) => [r.xpBefore, r.xpAfter]);
  assertEquals(zones, [[2000.0, 2012.4], [2012.4, 2003.5], [2003.5, 2015.1]]);
});

Deno.test("tower does not chain into zones", async () => {
  const { repo, archive } = await setup(zonesChain());
  await recomputeXp(repo, archive, "acc");
  assertEquals(repo.xMatchesByRule("acc", "tower").map((r) => r.xpAfter), [2015.1]);
});

Deno.test("initial measurement keeps xpAfter null", async () => {
  const chain = zonesChain();
  for (const v of chain) {
    v.groupInfo!.xMatchMeasurement!.isInitial = true;
    v.groupInfo!.xMatchMeasurement!.state = "INPROGRESS";
    v.groupInfo!.xMatchMeasurement!.xPowerAfter = null;
  }
  const { repo, archive } = await setup(chain);
  await recomputeXp(repo, archive, "acc");
  assertEquals(repo.xMatchesByRule("acc", "zones").map((r) => r.xpAfter), [null, null, null]);
});
