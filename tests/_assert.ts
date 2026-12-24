// Thin wrappers over node:assert so tests run without network access to jsr.io.
import assert from "node:assert/strict";

// The rows that Repo shares: changing one is an error here (db/repo.ts).
(globalThis as { splatsFreeze?: boolean }).splatsFreeze = true;

export function assertEquals<T>(actual: T, expected: T, msg?: string): void {
  assert.deepStrictEqual(actual, expected, msg);
}
export function assertNotEquals<T>(actual: T, expected: T, msg?: string): void {
  assert.notDeepStrictEqual(actual, expected, msg);
}
export function assert_(cond: unknown, msg?: string): asserts cond {
  assert.ok(cond, msg);
}
export function assertStringIncludes(actual: string, expected: string, msg?: string): void {
  assert.ok(actual.includes(expected), msg ?? `expected ${JSON.stringify(actual).slice(0, 200)} to include ${JSON.stringify(expected)}`);
}
export function assertAlmostEquals(actual: number, expected: number, tolerance = 1e-7, msg?: string): void {
  assert.ok(Math.abs(actual - expected) <= tolerance, msg ?? `expected ${actual} ≈ ${expected} (±${tolerance})`);
}
export function assertThrows(fn: () => unknown, ErrorClass?: new (...a: never[]) => Error): void {
  assert.throws(fn, ErrorClass as never);
}
export async function assertRejects(fn: () => Promise<unknown>, ErrorClass?: new (...a: never[]) => Error): Promise<void> {
  await assert.rejects(fn, ErrorClass as never);
}
