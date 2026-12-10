import { describe, it, expect, vi } from "vitest";
import { createCoalescedCache } from "./cache";

describe("createCoalescedCache (TTL + in-flight deduplication + invalidation)", () => {
  it("deduplicates concurrent in-flight computations and caches result within TTL", async () => {
    let calls = 0;
    const cache = createCoalescedCache<string, number>(5000);

    const loader = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 20));
      return calls;
    };

    const [a, b, c] = await Promise.all([
      cache.getOrLoad("k1", loader),
      cache.getOrLoad("k1", loader),
      cache.getOrLoad("k1", loader),
    ]);

    expect(a).toBe(1);
    expect(b).toBe(1);
    expect(c).toBe(1);
    expect(calls).toBe(1);

    const d = await cache.getOrLoad("k1", loader);
    expect(d).toBe(1);
    expect(calls).toBe(1);
  });

  it("recomputes immediately after invalidation", async () => {
    let calls = 0;
    const cache = createCoalescedCache<string, number>(5000);
    const loader = vi.fn(async () => ++calls);

    expect(await cache.getOrLoad("k1", loader)).toBe(1);
    cache.invalidate("k1");
    expect(await cache.getOrLoad("k1", loader)).toBe(2);
    cache.invalidateAll();
    expect(await cache.getOrLoad("k1", loader)).toBe(3);
  });
});
