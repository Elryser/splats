/** Adds to the list kept under a key. The list grows in place: copying it at each addition took seconds on a long history (1.9.4). */
export function put<K, T>(m: Map<K, T[]>, key: K, x: T): void {
  const l = m.get(key);
  if (l) l.push(x);
  else m.set(key, [x]);
}
