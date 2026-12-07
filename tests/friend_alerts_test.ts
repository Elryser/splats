import { assertEquals } from "./_assert.ts";
import { friendAlert, friendArrivals } from "../app/coach/friend_alerts.ts";
import type { RawFriend } from "../app/collect/records.ts";

const f = (id: string, state: RawFriend["state"], mode: RawFriend["mode"] = null): RawFriend => ({ id, name: id.toUpperCase(), nickname: null, state, mode, img: null });

Deno.test("friend alerts: only a watched friend who was offline and is now on", () => {
  const prev = new Map<string, RawFriend["state"]>([["kai", "offline"], ["mia", "online"], ["zed", "offline"]]);
  const now = [f("kai", "playing", "x"), f("mia", "playing", "x"), f("zed", "online"), f("new", "online")];
  assertEquals(friendArrivals(prev, now, ["kai", "mia", "new"]).map((x) => x.id), ["kai", "new"]); // zed is not watched; mia was already on
  assertEquals(friendArrivals(null, now, ["kai"]), []); // the first look after start says nothing
  assertEquals(friendArrivals(prev, [f("kai", "offline")], ["kai"]), []);
});

Deno.test("friend alerts: what the notification says, once per arrival", () => {
  const at = new Date("2026-12-07T19:03:20Z");
  const a = friendAlert(f("kai", "playing", "x"), "fr-FR", at);
  assertEquals(a.title, "KAI est en ligne");
  assertEquals(a.body, "En match · Match X");
  assertEquals(a.key, "friend:kai:2026-12-07T19:03");
  assertEquals(friendAlert(f("kai", "online"), "en-US", at).body, "Online");
});
