import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

const MASCOT_FILES = [
  { file: "beka-tidy.svg", prefix: "bt-" },
  { file: "beka-prep.svg", prefix: "bp-" },
  { file: "beka-exam.svg", prefix: "be-" },
  { file: "beka-read.svg", prefix: "br-" },
  { file: "beka-rest.svg", prefix: "bz-" },
] as const;

describe("Beka SVG Mascot Assets & Caching", () => {
  it("keeps all 5 Beka animated SVGs lightweight, valid, safe, and scoped", () => {
    for (const { file, prefix } of MASCOT_FILES) {
      const fullPath = resolve(process.cwd(), "public/mascots", file);
      const size = statSync(fullPath).size;
      const svg = readFileSync(fullPath, "utf8");

      expect(size).toBeGreaterThan(2000);
      expect(size).toBeLessThan(20 * 1024);
      expect(svg).toContain("<svg");
      expect(svg).toContain("@keyframes");
      expect(svg).toContain("infinite");
      expect(svg).toContain("prefers-reduced-motion:reduce");
      expect(svg.toLowerCase()).not.toContain("<script");
      expect(svg).toContain(`id="${prefix}fur"`);
    }
  });

  it("configures long-lived browser Cache-Control headers for /mascots assets", async () => {
    const headerRules = await nextConfig.headers?.();
    const mascotRule = headerRules?.find((r) => r.source === "/mascots/:path*");
    expect(mascotRule).toBeDefined();
    const cacheHeader = mascotRule?.headers.find(
      (h) => h.key.toLowerCase() === "cache-control"
    );
    expect(cacheHeader?.value).toContain("public");
    expect(cacheHeader?.value).toContain("immutable");
  });
});
