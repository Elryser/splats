import { assertEquals } from "./_assert.ts";
import { cleanLine, deepCutTalks, newsText } from "../app/news/deepcut.ts";

// Made-up lines with the game text's tags: the real ones are read from the game data at run time.
const TEXT = {
  "EventFlowMsg/News_LeagueBeingHeld": { "000": "Line one\nwraps", "001": "Line two" },
  "EventFlowMsg/News_SeasonLoop": {
    "000": "A", "001": "B", "002": "Ay! [group=0004 type=0005 params=](words)[/group=0004 type=0005]", "003": "C", "004": "D", "005": "Ay!",
  },
  "EventFlowMsg/News_SeasonEndBonus": { "000": "E", "001": "Ay?", "002": "F", "003": "G" },
};

Deno.test("cleanLine drops ruby readings and tags and joins lines", () => {
  assertEquals(cleanLine('[ruby="だい"]大[/ruby]きな\nこえ'), "大きな こえ");
  assertEquals(cleanLine("Ay! [group=0004 type=0005 params=](words)[/group=0004 type=0005]"), "Ay! (words)");
});

Deno.test("Deep Cut speak on a Challenge, the first days and the last week of a season", () => {
  const news = newsText(TEXT);
  // 5 Dec 2026: day 5 of the Chill Season (1 Dec), no Challenge → nothing.
  assertEquals(deepCutTalks(news, new Date("2026-12-05T12:00:00Z"), { challengeOn: false }), []);
  const ch = deepCutTalks(news, new Date("2026-12-05T12:00:00Z"), { challengeOn: true });
  assertEquals(ch.map((t) => t.kind), ["challenge"]);
  assertEquals(ch[0].lines, [{ who: "shiver", text: "Line one wraps" }, { who: "frye", text: "Line two" }]);
  const start = deepCutTalks(news, new Date("2026-12-02T08:00:00Z"), { challengeOn: false });
  assertEquals(start[0].kind, "seasonStart");
  assertEquals(start[0].lines.map((l) => l.who), ["shiver", "frye", "bigman", "shiver", "frye", "bigman"]);
  assertEquals(start[0].lines[2].text, "Ay! (words)");
  const end = deepCutTalks(news, new Date("2027-02-26T08:00:00Z"), { challengeOn: false });
  assertEquals(end.map((t) => t.kind), ["seasonEnd"]);
  assertEquals(deepCutTalks(null, new Date(), { challengeOn: true }), []);
});
