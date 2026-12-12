import { describe, expect, it } from "vitest";
import { fetchSitemapEntries, parseSitemapEntries, selectChangedSitemapUrls } from "./indexnow-diff.js";

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/</loc>
    <lastmod>2026-12-08</lastmod>
  </url>
  <url>
    <loc>https://example.com/search/?a=1&amp;b=2</loc>
  </url>
</urlset>
`;

describe("parseSitemapEntries", () => {
  it("reads loc and lastmod, decoding XML entities and tolerating a missing lastmod", () => {
    expect(parseSitemapEntries(SITEMAP)).toEqual([
      { url: "https://example.com/", lastmod: "2026-12-08" },
      { url: "https://example.com/search/?a=1&b=2", lastmod: null },
    ]);
  });
});

describe("selectChangedSitemapUrls", () => {
  it("splits new URLs from URLs whose lastmod moved forward", () => {
    const previous = [
      { url: "https://example.com/", lastmod: "2026-12-08" },
      { url: "https://example.com/vs/a-vs-b/", lastmod: "2026-12-08" },
      { url: "https://example.com/guides/x/", lastmod: null },
      { url: "https://example.com/gone/", lastmod: "2026-12-08" },
    ];
    const current = [
      { url: "https://example.com/", lastmod: "2026-12-08" },
      { url: "https://example.com/vs/a-vs-b/", lastmod: "2026-12-12" },
      { url: "https://example.com/guides/x/", lastmod: "2026-12-12" },
      { url: "https://example.com/guides/new/", lastmod: "2026-12-12" },
      { url: "https://example.com/guides/new/", lastmod: "2026-12-12" },
    ];
    expect(selectChangedSitemapUrls(previous, current)).toEqual({
      added: ["https://example.com/guides/new/"],
      updated: ["https://example.com/vs/a-vs-b/", "https://example.com/guides/x/"],
    });
  });

  it("ignores unchanged and older dates", () => {
    const previous = [{ url: "https://example.com/", lastmod: "2026-12-12" }];
    const current = [{ url: "https://example.com/", lastmod: "2026-12-08" }];
    expect(selectChangedSitemapUrls(previous, current)).toEqual({ added: [], updated: [] });
  });
});

describe("fetchSitemapEntries", () => {
  it("parses a live sitemap", async () => {
    const fetchImpl: typeof fetch = () => Promise.resolve(new Response(SITEMAP, { status: 200 }));
    expect(await fetchSitemapEntries("https://example.com/sitemap.xml", { fetchImpl })).toHaveLength(2);
  });

  it("returns null on HTTP errors, non-sitemap bodies and network failures", async () => {
    const notFound: typeof fetch = () => Promise.resolve(new Response("missing", { status: 404 }));
    const html: typeof fetch = () => Promise.resolve(new Response("<html></html>", { status: 200 }));
    const offline: typeof fetch = () => Promise.reject(new Error("offline"));
    expect(await fetchSitemapEntries("https://example.com/sitemap.xml", { fetchImpl: notFound })).toBeNull();
    expect(await fetchSitemapEntries("https://example.com/sitemap.xml", { fetchImpl: html })).toBeNull();
    expect(await fetchSitemapEntries("https://example.com/sitemap.xml", { fetchImpl: offline })).toBeNull();
  });
});
