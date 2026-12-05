import { assertEquals } from "./_assert.ts";
import { parseSchedules, Schedules } from "../app/schedules/schedules.ts";

const sample = JSON.parse(Deno.readTextFileSync(new URL("./fixtures/schedules.sample.json", import.meta.url)));
const fr = JSON.parse(Deno.readTextFileSync(new URL("./fixtures/locale-fr.sample.json", import.meta.url)));
const AT = new Date("2026-12-03T19:00:00Z");

Deno.test("parse slots for every mode with localized stage names", () => {
  const slots = parseSchedules(sample, fr);
  const x = slots.filter((s) => s.mode === "x");
  assertEquals(x.length, 2); // the Splatfest slot without xMatchSetting is skipped
  assertEquals(x[0].rule, "zones");
  assertEquals(x[0].stages.map((s) => s.name), ["Allée salée", "Marché Grefin"]);
  assertEquals(x[0].stages[0].id, "VnNTdGFnZS0y");
  assertEquals(slots.filter((s) => s.mode === "anarchy_series")[0].rule, "clams");
  assertEquals(slots.filter((s) => s.mode === "anarchy_open")[0].rule, "tower");
  assertEquals(slots.filter((s) => s.mode === "turf")[0].stages[1].name, "Crableg Capital");
});

Deno.test("current and upcoming", async () => {
  const dir = await Deno.makeTempDir();
  const s = new Schedules(dir, (url) => Promise.resolve(url.includes("locale") ? fr : sample), "fr-FR");
  await s.refresh(AT.getTime());
  assertEquals(s.current(AT).map((x) => x.mode).sort(), ["anarchy_open", "anarchy_series", "turf", "x"]);
  const up = s.upcoming(AT, "x", 3);
  assertEquals(up.map((u) => u.rule), ["clams"]);
});

Deno.test("network failure keeps the cached copy", async () => {
  const dir = await Deno.makeTempDir();
  const ok = new Schedules(dir, (url) => Promise.resolve(url.includes("locale") ? fr : sample), "fr-FR");
  await ok.refresh(AT.getTime());
  const broken = new Schedules(dir, () => Promise.reject(new TypeError("network down")), "fr-FR");
  await broken.refresh(AT.getTime() + 3600_000);
  assertEquals(broken.current(AT).length, 4);
});

Deno.test("demo schedules parse into a current X slot", async () => {
  const { demoSchedulesJson } = await import("../app/demo/fixtures.ts");
  const now = new Date("2026-12-03T19:30:00Z");
  const slots = parseSchedules(demoSchedulesJson(now), {});
  const cur = slots.filter((s) => s.mode === "x" && s.start <= now.toISOString() && now.toISOString() < s.end);
  assertEquals(cur.length, 1);
  assertEquals(cur[0].stages.length, 2);
  assertEquals(slots.some((s) => s.mode === "anarchy_series") && slots.some((s) => s.mode === "turf"), true);
});

Deno.test("a failed refresh is not retried for 5 minutes", async () => {
  let calls = 0;
  const s = new Schedules(await Deno.makeTempDir(), () => {
    calls++;
    return Promise.reject(new TypeError("offline"));
  }, "fr-FR");
  const t0 = Date.UTC(2026, 11, 3, 18);
  await s.refresh(t0);
  await s.refresh(t0 + 60_000);
  assertEquals(calls, 2); // schedules + locale fetched in parallel on the first attempt only
  await s.refresh(t0 + 6 * 60_000);
  assertEquals(calls, 4);
});

const stage = (n: number, name: string) => ({
  vsStageId: n, name, id: btoa(`VsStage-${n}`),
  image: { url: `https://splatoon3.ink/assets/splatnet/v2/stage_img/icon/low_resolution/${"ab".repeat(32)}_0.png` },
});
const extra = {
  data: {
    eventSchedules: {
      nodes: [{
        leagueMatchSetting: {
          leagueMatchEvent: { name: "Tableturf Team Battle", desc: "Teams of three", id: "TGVhZ3VlTWF0Y2hFdmVudC0x" },
          vsStages: [stage(1, "Scorch Gorge"), stage(2, "Eeltail Alley")],
          vsRule: { rule: "AREA" },
        },
        timePeriods: [
          { startTime: "2026-12-05T10:00:00Z", endTime: "2026-12-05T12:00:00Z" },
          { startTime: "2026-12-05T14:00:00Z", endTime: "2026-12-05T16:00:00Z" },
        ],
      }],
    },
    festSchedules: {
      nodes: [{
        startTime: "2026-12-05T10:00:00Z", endTime: "2026-12-05T12:00:00Z",
        festMatchSettings: [
          { festMode: "CHALLENGE", vsStages: [stage(3, "Hagglefish Market")], vsRule: { rule: "TURF_WAR" } },
          { festMode: "REGULAR", vsStages: [stage(4, "Undertow Spillway")], vsRule: { rule: "TURF_WAR" } },
        ],
      }],
    },
    currentFest: {
      state: "SECOND_HALF", midtermTime: "2026-12-05T12:00:00Z", endTime: "2026-12-06T12:00:00Z",
      tricolorStages: [stage(5, "Mincemeat Metalworks")],
    },
  },
};

Deno.test("parseSchedules reads challenge events with their name", () => {
  const ch = parseSchedules(extra, {}).filter((s) => s.mode === "challenge");
  assertEquals(ch.length, 2);
  assertEquals(ch[0].event, { name: "Tableturf Team Battle", desc: "Teams of three" });
  assertEquals(ch[1].start, "2026-12-05T14:00:00Z");
  assertEquals(ch[0].rule, "zones");
  assertEquals(ch[0].stages[0].img?.includes("stage_img/icon"), true);
});

Deno.test("parseSchedules reads tricolor during a fest", () => {
  const fest = parseSchedules(extra, {}).filter((s) => s.mode === "fest");
  assertEquals(fest.map((s) => s.variant).sort(), ["open", "pro", "tricolor"]);
  const tri = fest.find((s) => s.variant === "tricolor")!;
  assertEquals([tri.rule, tri.start, tri.stages[0].name], ["tricolor", "2026-12-05T12:00:00Z", "Mincemeat Metalworks"]);
});
