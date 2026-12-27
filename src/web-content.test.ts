import { describe, expect, it } from "vitest";
import { BENCHMARK_METRICS, DOC_ITEMS } from "../web/src/data/content";

describe("web/ marketing & docs data integrity", () => {
  it("contains unique doc article IDs and non-empty summaries", () => {
    const ids = new Set<string>();
    for (const article of DOC_ITEMS) {
      expect(ids.has(article.id), `duplicate doc id: ${article.id}`).toBe(false);
      ids.add(article.id);
      expect(article.title.trim().length).toBeGreaterThan(0);
      expect(article.summary.trim().length).toBeGreaterThan(10);
    }
  });

  it("includes synced docs for security gateway, omnichannel reply, and desktop console", () => {
    const ids = DOC_ITEMS.map((a) => a.id);
    expect(ids).toContain("security-gateway");
    expect(ids).toContain("omnichannel-reply");
    expect(ids).toContain("desktop-console-cloud");

    const desktopDoc = DOC_ITEMS.find((a) => a.id === "desktop-console-cloud");
    expect(desktopDoc?.tableRows?.length).toBeGreaterThanOrEqual(6);
  });

  it("keeps verified benchmark metrics within valid 0..100 percentages", () => {
    expect(BENCHMARK_METRICS.length).toBeGreaterThanOrEqual(5);
    for (const m of BENCHMARK_METRICS) {
      expect(m.baseline).toBeGreaterThanOrEqual(0);
      expect(m.baseline).toBeLessThanOrEqual(100);
      expect(m.invaria).toBeGreaterThanOrEqual(0);
      expect(m.invaria).toBeLessThanOrEqual(100);
    }
  });
});
