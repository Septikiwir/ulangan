export interface CoalescedCache<K, V> {
  getOrLoad: (key: K, loader: () => Promise<V>) => Promise<V>;
  invalidate: (key: K) => void;
  invalidateAll: () => void;
}

export function createCoalescedCache<K, V>(ttlMs: number): CoalescedCache<K, V> {
  const entries = new Map<K, { value: V; expiresAt: number }>();
  const inflight = new Map<K, Promise<V>>();

  return {
    async getOrLoad(key: K, loader: () => Promise<V>): Promise<V> {
      const now = Date.now();
      const cached = entries.get(key);
      if (cached && cached.expiresAt > now) {
        return cached.value;
      }

      const existing = inflight.get(key);
      if (existing) {
        return existing;
      }

      const promise = (async () => {
        try {
          const val = await loader();
          entries.set(key, { value: val, expiresAt: Date.now() + ttlMs });
          return val;
        } finally {
          inflight.delete(key);
        }
      })();

      inflight.set(key, promise);
      return promise;
    },

    invalidate(key: K) {
      entries.delete(key);
    },

    invalidateAll() {
      entries.clear();
    },
  };
}
