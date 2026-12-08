import { assert_, assertEquals } from "./_assert.ts";
import { CHATS, eligibleChats, pickChat } from "../app/ui/js/deepcut_chats.js";

const ids = (d: Date) => eligibleChats(d).map((c: { id: string }) => c.id);
const local = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min);

Deno.test("about 100 conversations, ids unique, each line said by Shiver, Frye or Big Man", () => {
  assertEquals(CHATS.length >= 95, true);
  assertEquals(new Set(CHATS.map((c: { id: string }) => c.id)).size, CHATS.length);
  for (const c of CHATS) {
    assertEquals(c.who.length >= 2 && c.who.length <= 4, true);
    for (const w of c.who) assertEquals(["shiver", "frye", "bigman"].includes(w), true);
  }
});

Deno.test("a Monday morning of New Year: the year, Monday, the morning and the anytime ones", () => {
  const got = ids(local(2029, 1, 1, 9)); // Monday 1 January 2029, 9:00
  for (const p of ["ny", "mon", "m", "g"]) assertEquals(got.some((id: string) => id.startsWith(p) && /\d$/.test(id)), true);
  assertEquals(got.some((id: string) => id.startsWith("xmas") || id.startsWith("hal") || id.startsWith("sum")), false);
  assertEquals(got.some((id: string) => /^[nl]\d/.test(id)), false); // not the night ones
});

Deno.test("late at night only the night lines of the hour, and Halloween in its week", () => {
  const got = ids(local(2027, 10, 30, 3)); // Saturday 30 October 2027, 3:00
  assertEquals(got.some((id: string) => /^l\d/.test(id)), true);
  assertEquals(got.some((id: string) => /^m\d/.test(id)), false);
  assertEquals(got.some((id: string) => id.startsWith("hal")), true);
});

Deno.test("pickChat leaves out the recent ones and prefers the ones of the moment", () => {
  const d = local(2027, 12, 24, 20); // Christmas Eve, Friday evening
  const all = ids(d);
  const recent = all.filter((id: string) => id !== all[0]);
  assertEquals(pickChat(d, recent, () => 0.5), all[0]);
  const seen = new Map<string, number>();
  for (let i = 0; i < 400; i++) {
    const id = pickChat(d, [], () => i / 400);
    seen.set(id.replace(/\d+$/, ""), (seen.get(id.replace(/\d+$/, "")) ?? 0) + 1);
  }
  assertEquals((seen.get("xmas") ?? 0) > (seen.get("g") ?? 0) / 4, true);
  assertEquals(pickChat(d, all, () => 0) !== "", true); // all recent: starts over
});

Deno.test("every line of every conversation exists in every language", async () => {
  for (const lang of ["fr", "en", "es", "de", "it", "nl", "ru", "ja", "ko", "zh-CN", "zh-TW"]) {
    const dict = JSON.parse(await Deno.readTextFile(new URL(`../app/ui/i18n/${lang}.json`, import.meta.url)));
    for (const c of CHATS) {
      for (let i = 1; i <= c.who.length; i++) {
        const v = dict.deepcut?.[c.id]?.[String(i)];
        assertEquals(typeof v === "string" && v.length > 0, true, `${lang} deepcut.${c.id}.${i}`);
      }
      assertEquals(dict.deepcut?.[c.id]?.[String(c.who.length + 1)], undefined, `${lang} deepcut.${c.id} has too many lines`);
    }
  }
});

Deno.test("the conversations of the moment come out more often than the anytime ones", () => {
  // What share of the draw each kind gets, with nothing played recently.
  const share = (d: Date) => {
    const n = { moment: 0, any: 0 };
    const draws = 4000;
    for (let i = 0; i < draws; i++) {
      const id = pickChat(d, [], () => (i + 0.5) / draws);
      if (id.startsWith("g")) n.any++;
      else if (/^(m|d|a|e|n|l)\d/.test(id)) n.moment++;
    }
    return { moment: n.moment / draws, any: n.any / draws };
  };
  for (const at of ["2026-12-08T23:10:00", "2026-12-08T08:30:00", "2026-07-14T15:00:00", "2026-10-06T20:00:00"]) {
    const s = share(new Date(at)); // local time, as on the player's PC
    assert_(s.moment >= 0.45, `${at}: the moment's conversations get ${Math.round(s.moment * 100)} %`);
    assert_(s.moment > 1.8 * s.any, `${at}: ${Math.round(s.moment * 100)} % moment vs ${Math.round(s.any * 100)} % anytime`);
  }
});

Deno.test("on an ordinary weekday, three draws in four are of the hour and one in ten is anytime", () => {
  const share = (d: Date) => {
    const n = { hour: 0, any: 0 };
    const draws = 4000;
    for (let i = 0; i < draws; i++) {
      const id = pickChat(d, [], () => (i + 0.5) / draws);
      if (id.startsWith("g")) n.any++;
      else if (/^(m|d|a|e|n|l)\d/.test(id)) n.hour++;
    }
    return { hour: n.hour / draws, any: n.any / draws };
  };
  // Tuesdays with no event, in winter, summer and autumn.
  for (const at of ["2026-12-08T23:30:00", "2026-12-08T08:30:00", "2026-07-14T15:00:00", "2026-10-06T20:00:00"]) {
    const s = share(new Date(at));
    const pc = (x: number) => Math.round(x * 100);
    assert_(s.hour >= 0.70 && s.hour <= 0.80, `${at}: hour ${pc(s.hour)} %`);
    assert_(s.any >= 0.07 && s.any <= 0.13, `${at}: anytime ${pc(s.any)} %`);
  }
});
