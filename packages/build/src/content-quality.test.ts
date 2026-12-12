import { describe, expect, it } from "vitest";
import {
  auditContentQuality,
  buildShingles,
  extractMainText,
  jaccardSimilarity,
  readPageTemplate,
  tokenizeWords,
} from "./content-quality.js";

function page(template: string | null, body: string): string {
  const attr = template !== null ? ` data-page-template="${template}"` : "";
  return `<html><body><header>Site nav</header><main${attr} class="x">${body}</main><footer>Footer</footer></body></html>`;
}

function words(count: number, prefix: string): string {
  return Array.from({ length: count }, (_, index) => `${prefix}${String(index)}`).join(" ");
}

describe("content quality helpers", () => {
  it("reads the template marker and main text only", () => {
    const html = page(
      "hub",
      `<h1>Ceiling &amp; Room</h1><script>var x = 1;</script><svg><text>9 ft</text></svg><p>Don&#x27;t guess</p>`,
    );
    expect(readPageTemplate(html)).toBe("hub");
    expect(extractMainText(html)).toBe("Ceiling & Room Don't guess");
    expect(readPageTemplate(page(null, "<p>x</p>"))).toBeNull();
  });

  it("keeps measurements as single tokens", () => {
    expect(tokenizeWords("Needs 2.74 m and 9'0 ceiling")).toEqual(["needs", "2.74", "m", "and", "9'0", "ceiling"]);
  });

  it("scores identical shingle sets as 1 and disjoint ones as 0", () => {
    const a = buildShingles(tokenizeWords("one two three four five six"));
    const b = buildShingles(tokenizeWords("seven eight nine ten eleven twelve"));
    expect(jaccardSimilarity(a, a)).toBe(1);
    expect(jaccardSimilarity(a, b)).toBe(0);
  });
});

describe("auditContentQuality", () => {
  it("flags thin pages and near-duplicates within a template, ignoring unmarked pages", () => {
    const shared = words(200, "shared");
    const report = auditContentQuality([
      { filePath: "a.html", html: page("space-requirements", `<p>${shared} ${words(5, "a")}</p>`) },
      { filePath: "b.html", html: page("space-requirements", `<p>${shared} ${words(5, "b")}</p>`) },
      { filePath: "c.html", html: page("hub", `<p>${words(40, "c")}</p>`) },
      { filePath: "d.html", html: page(null, `<p>${words(10, "d")}</p>`) },
    ]);
    expect(report.checkedPages).toBe(3);
    expect(report.findings).toContainEqual({ kind: "thin", filePath: "c.html", template: "hub", uniqueWords: 40 });
    const duplicate = report.findings.find((finding) => finding.kind === "near_duplicate");
    expect(duplicate).toMatchObject({ filePath: "a.html", otherFilePath: "b.html", template: "space-requirements" });
    expect(report.maxSimilarityByTemplate["space-requirements"]).toBeGreaterThan(0.9);
  });

  it("passes distinct, substantial pages", () => {
    const report = auditContentQuality([
      { filePath: "a.html", html: page("vs", `<p>${words(180, "a")}</p>`) },
      { filePath: "b.html", html: page("vs", `<p>${words(180, "b")}</p>`) },
    ]);
    expect(report.findings).toEqual([]);
  });
});
