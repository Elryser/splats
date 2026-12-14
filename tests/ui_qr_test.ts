import { assertEquals } from "./_assert.ts";
import { qrModules } from "../app/ui/js/qr.js";

// 1.3.15: the phone link as a QR code in the settings (no website involved: drawn on the page).
Deno.test("the phone link becomes a QR code: a square of 4n + 17 modules with its three finder squares", () => {
  const m = qrModules("http://192.168.1.23:47322/?k=abcdefghjk");
  const n = m.length;
  assertEquals(n >= 21 && (n - 17) % 4 === 0 && m.every((row) => row.length === n), true);
  // The finder squares: a dark 7×7 ring with a light ring inside, top left, top right and bottom left.
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let i = 0; i < 7; i++) {
      assertEquals([m[r0][c0 + i], m[r0 + 6][c0 + i], m[r0 + i][c0], m[r0 + i][c0 + 6]], [true, true, true, true]);
    }
    for (let i = 1; i < 6; i++) assertEquals([m[r0 + 1][c0 + i], m[r0 + 5][c0 + i]], [false, false]);
    assertEquals(m[r0 + 3][c0 + 3], true);
  }
  // Another link, another code.
  assertEquals(JSON.stringify(qrModules("http://192.168.1.23:47322/?k=zzzzzzzzzz")) === JSON.stringify(m), false);
});
