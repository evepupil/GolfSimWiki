/**
 * 增量 IndexNow 推送：对比线上旧 sitemap 与本次构建的新 sitemap，只挑出新增或更新日期变化的网址。
 * IndexNow 约定只推送新增、更新或删除的页面；每次发布都整站重推会被视为噪音。
 */

export interface SitemapEntry {
  readonly url: string;
  /** `<lastmod>` 原文（YYYY-MM-DD），缺失时为 null */
  readonly lastmod: string | null;
}

export interface ChangedSitemapUrls {
  /** 旧 sitemap 中不存在的网址 */
  readonly added: readonly string[];
  /** 两边都有、但新 lastmod 晚于旧值（或旧值缺失）的网址 */
  readonly updated: readonly string[];
}

const XML_ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

function unescapeXml(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity] ?? entity);
}

/** 解析 `<urlset>` 内每个 `<url>` 的 `<loc>` 与 `<lastmod>`；无法识别的片段直接跳过。 */
export function parseSitemapEntries(xml: string): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  for (const match of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const block = match[1] ?? "";
    const loc = /<loc>\s*([^<]+?)\s*<\/loc>/.exec(block)?.[1];
    if (loc === undefined) {
      continue;
    }
    const lastmod = /<lastmod>\s*([^<]+?)\s*<\/lastmod>/.exec(block)?.[1];
    entries.push({ url: unescapeXml(loc), lastmod: lastmod !== undefined ? unescapeXml(lastmod) : null });
  }
  return entries;
}

/** 按网址比对新旧 sitemap，返回新增与更新的网址（保持新 sitemap 中的顺序）。 */
export function selectChangedSitemapUrls(
  previous: readonly SitemapEntry[],
  current: readonly SitemapEntry[],
): ChangedSitemapUrls {
  const previousLastmod = new Map(previous.map((entry) => [entry.url, entry.lastmod]));
  const added: string[] = [];
  const updated: string[] = [];
  const seen = new Set<string>();
  for (const entry of current) {
    if (seen.has(entry.url)) {
      continue;
    }
    seen.add(entry.url);
    if (!previousLastmod.has(entry.url)) {
      added.push(entry.url);
      continue;
    }
    const before = previousLastmod.get(entry.url) ?? null;
    if (entry.lastmod !== null && (before === null || entry.lastmod > before)) {
      updated.push(entry.url);
    }
  }
  return { added, updated };
}

export interface FetchSitemapOptions {
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}

/** 拉取线上 sitemap 并解析；网络失败、非 200 或内容不是 sitemap 时返回 null，由调用方决定回退策略。 */
export async function fetchSitemapEntries(
  sitemapUrl: string,
  options: FetchSitemapOptions = {},
): Promise<SitemapEntry[] | null> {
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(sitemapUrl, { signal: AbortSignal.timeout(options.timeoutMs ?? 15_000) });
    if (!response.ok) {
      return null;
    }
    const xml = await response.text();
    if (!xml.includes("<urlset")) {
      return null;
    }
    return parseSitemapEntries(xml);
  } catch {
    return null;
  }
}
