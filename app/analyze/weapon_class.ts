// Weapon class from the SplatNet weapon id ("Weapon-<n>", base64), by id range (spec §8).
export type WeaponClass =
  | "shooter" | "blaster" | "roller" | "brush" | "charger" | "slosher"
  | "splatling" | "dualies" | "brella" | "stringer" | "splatana" | "unknown";

export function weaponNumber(id: string): number | null {
  try {
    const m = /^Weapon-(\d+)$/.exec(atob(id));
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

export function weaponClass(id: string): WeaponClass {
  const n = weaponNumber(id);
  if (n == null) return "unknown";
  if (n < 200) return "shooter";
  if (n < 300) return "blaster";
  if (n < 1000) return "shooter"; // nozzlenoses 300s, squeezer 400s
  if (n < 1100) return "roller";
  if (n < 2000) return "brush";
  if (n < 3000) return "charger";
  if (n < 4000) return "slosher";
  if (n < 5000) return "splatling";
  if (n < 6000) return "dualies";
  if (n < 7000) return "brella";
  if (n < 8000) return "stringer";
  if (n < 9000) return "splatana";
  return "unknown";
}

/** Chargers, stringers and splatlings except the Mini Splatling. A rough tag, not a role table. */
export function isBackline(id: string): boolean {
  const c = weaponClass(id);
  if (c === "charger" || c === "stringer") return true;
  if (c === "splatling") return Math.floor(weaponNumber(id)! / 10) !== 400;
  return false;
}

/** Long-range weapons that usually hold the anchor spot. Variants share the base id's tens. */
const ANCHORS = new Set([2010, 2020, 2030, 2040, 4010, 4020, 7010]);
export function isAnchor(id: string): boolean {
  const n = weaponNumber(id);
  return n != null && ANCHORS.has(Math.floor(n / 10) * 10);
}
