import { assertEquals } from "./_assert.ts";
import { parseFest } from "../app/schedules/schedules.ts";

const node = (id: string, start: string, end: string) => ({
  __splatoon3ink_id: id, id: `RmVzdC0${id}`, title: "Which is best?", startTime: start, endTime: end, state: "SCHEDULED",
  image: { url: "https://splatoon3.ink/assets/splatnet/v1/fest_img/abc_0.png" },
  teams: [
    { id: "t1", teamName: "Shiver", color: { r: 0.2, g: 0.4, b: 1, a: 1 }, image: { url: "https://splatoon3.ink/assets/splatnet/v1/fest_team_img/a_0.png" } },
    { id: "t2", teamName: "Frye", color: { r: 1, g: 0.8, b: 0, a: 1 }, image: null },
    { id: "t3", teamName: "Big Man", color: { r: 0.5, g: 0.5, b: 0.5, a: 1 }, image: null },
  ],
});
const FESTS = {
  US: { data: { festRecords: { nodes: [node("U-1", "2026-12-12T00:00:00Z", "2026-12-14T00:00:00Z")] } } },
  EU: { data: { festRecords: { nodes: [node("JUEA-9", "2026-12-12T00:00:00Z", "2026-12-14T00:00:00Z"), node("JUEA-8", "2026-10-01T00:00:00Z", "2026-10-03T00:00:00Z")] } } },
};
const LOCALE = { festivals: { "JUEA-9": { title: "Le meilleur ?", teams: [{ teamName: "Pyro" }, { teamName: "Mako" }, { teamName: "Ange" }] } } };

Deno.test("the festival of the week is found and named in the app language", () => {
  const f = parseFest(FESTS, LOCALE, new Date("2026-12-12T10:00:00Z"))!;
  assertEquals([f.status, f.title, f.teams.map((t) => t.name).join(",")], ["active", "Le meilleur ?", "Pyro,Mako,Ange"]);
  assertEquals(f.teams[0].color, "#3366ff");
  assertEquals(f.teams[0].img, "https://splatoon3.ink/assets/splatnet/v1/fest_team_img/a_0.png");
  assertEquals(parseFest(FESTS, LOCALE, new Date("2026-12-08T10:00:00Z"))!.status, "upcoming");
  assertEquals(parseFest(FESTS, LOCALE, new Date("2026-12-01T10:00:00Z")), null); // more than a week ahead
  assertEquals(parseFest(FESTS, {}, new Date("2026-12-13T10:00:00Z"))!.title, "Which is best?"); // no translation: SplatNet's
  assertEquals(parseFest({}, {}, new Date()), null);
});
