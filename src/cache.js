/**
 * 단순 TTL 메모리 캐시.
 * @param {number} ttlMs
 * @param {() => number} [now]
 */
export function createCache(ttlMs, now = Date.now) {
  const store = new Map();
  return {
    get(key) {
      const hit = store.get(key);
      if (!hit) return undefined;
      if (now() - hit.at > ttlMs) {
        store.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
      store.set(key, { value, at: now() });
    },
  };
}
