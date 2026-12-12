import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path, { join, resolve } from "node:path";
import {
  auditContentQuality,
  type ContentQualityOptions,
  type ContentQualityPage,
  type ContentQualityReport,
} from "./content-quality.js";

export const WORKERS_STATIC_MAX_FILES = 20_000;
export const WORKERS_STATIC_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const DEFAULT_REQUIRED_OUT_FILES = ["llms.txt", "sitemap.xml", "_headers"] as const;

export type StaticExportIssueCode =
  | "OUT_DIR_MISSING"
  | "FILE_COUNT_EXCEEDED"
  | "FILE_SIZE_EXCEEDED"
  | "PRIVATE_FILE_LEAKED"
  | "MISSING_REQUIRED_FILE"
  | "INVALID_HEADERS"
  | "INSECURE_INTERNAL_LINK"
  | "SITEMAP_BROKEN_LOC"
  | "BROKEN_INTERNAL_LINK"
  | "INVALID_STRUCTURED_DATA"
  | "THIN_CONTENT"
  | "NEAR_DUPLICATE_CONTENT";

export interface StaticExportIssue {
  readonly code: StaticExportIssueCode;
  readonly severity: "error" | "warning";
  readonly filePath: string;
  readonly message: string;
  readonly targetUrl?: string;
}

export interface BrokenLinkEntry {
  readonly sourceFile: string;
  readonly hrefOrSrc: string;
  readonly resolvedPath: string;
}

export interface VerifyStaticExportOptions {
  readonly siteUrl?: string;
  readonly maxFiles?: number;
  readonly maxFileBytes?: number;
  readonly requiredFiles?: readonly string[];
  readonly contentQuality?: ContentQualityOptions;
}

export interface VerifyStaticExportReport {
  readonly ok: boolean;
  readonly outDir: string;
  readonly totalFiles: number;
  readonly htmlFilesCount: number;
  readonly maxFileBytesObserved: number;
  readonly checkedInternalLinks: number;
  readonly brokenLinks: readonly BrokenLinkEntry[];
  readonly errors: readonly StaticExportIssue[];
  readonly warnings: readonly StaticExportIssue[];
  /** Templated pages checked by the content quality gate and the worst same-template similarity seen. */
  readonly contentQuality?: Pick<ContentQualityReport, "checkedPages" | "maxSimilarityByTemplate">;
}

interface ScannedFile {
  readonly relativePath: string;
  readonly bytes: number;
}

type HtmlReferenceKind = "route" | "asset";

interface ExtractedHtmlReference {
  readonly kind: HtmlReferenceKind;
  readonly rawUrl: string;
}

const PRIVATE_ARTIFACT_PATTERNS = [
  /\.(sqlite3?|db)(-wal|-shm|-journal)?$/i,
  /(^|\/)\.env(\.|$)/i,
  /(^|\/)(inbox|backups?)\//i,
];

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00A0",
};

function decodeCodePointEntity(codePoint: number, originalMatch: string): string {
  if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
    return originalMatch;
  }
  if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
    return originalMatch;
  }
  return String.fromCodePoint(codePoint);
}

/**
 * 完整解码命名实体（&amp; / &apos; 等）以及十进制（&#39;）与十六进制（&#x27;）HTML/XML 数字字符实体。
 * 必须在截取 # 锚点之前执行，防止将 &#x27; 里的 # 误判为 URL fragment 截断路径。
 */
export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(?:#([0-9]+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z0-9]+));/g, (fullMatch, dec, hex, named) => {
    if (typeof dec === "string") {
      return decodeCodePointEntity(Number.parseInt(dec, 10), fullMatch);
    }
    if (typeof hex === "string") {
      return decodeCodePointEntity(Number.parseInt(hex, 16), fullMatch);
    }
    if (typeof named === "string") {
      return NAMED_HTML_ENTITIES[named.toLowerCase()] ?? fullMatch;
    }
    return fullMatch;
  });
}

function safeDecodeUriPath(urlPath: string): string {
  try {
    return decodeURIComponent(urlPath);
  } catch {
    return urlPath;
  }
}

async function scanDirectoryFiles(rootDir: string): Promise<ScannedFile[]> {
  const collected: ScannedFile[] = [];

  const walk = async (currentDir: string, prefix: string): Promise<void> => {
    const entries = await readdir(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, rel);
      } else if (entry.isFile()) {
        const fileStat = await stat(fullPath);
        collected.push({ relativePath: rel, bytes: fileStat.size });
      }
    }
  };

  await walk(rootDir, "");
  return collected;
}

function detectOriginFromSitemap(sitemapXml: string): string | undefined {
  const firstLoc = /<loc>([^<]+)<\/loc>/.exec(sitemapXml)?.[1];
  if (firstLoc === undefined) {
    return undefined;
  }
  try {
    return new URL(decodeHtmlEntities(firstLoc.trim())).origin;
  } catch {
    return undefined;
  }
}

function parseSrcsetUrls(decodedSrcset: string): string[] {
  const trimmed = decodedSrcset.trim();
  if (trimmed === "" || trimmed.toLowerCase().startsWith("data:")) {
    return [];
  }
  const candidates: string[] = [];
  for (const part of trimmed.split(",")) {
    const firstToken = part.trim().split(/\s+/)[0];
    if (firstToken !== undefined && firstToken.length > 0) {
      candidates.push(firstToken);
    }
  }
  return candidates;
}

/**
 * 提取 HTML 标签上的路由引用（href）与静态资源引用（src / srcset）。
 * 清除内联 <script> 与 <style> 正文的同时保留 <script src="..."> 标签本身的属性。
 */
function extractHtmlReferences(html: string): ExtractedHtmlReference[] {
  const sanitized = html
    .replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, "<script$1></script>")
    .replace(/<style\b([^>]*)>[\s\S]*?<\/style>/gi, "<style$1></style>");

  const refs: ExtractedHtmlReference[] = [];
  const attrPattern = /\b(href|src|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

  for (const match of sanitized.matchAll(attrPattern)) {
    const attrName = (match[1] ?? "").toLowerCase();
    const rawAttrValue = match[2] ?? match[3] ?? "";
    const decoded = decodeHtmlEntities(rawAttrValue).trim();

    if (attrName === "href") {
      refs.push({ kind: "route", rawUrl: decoded });
    } else if (attrName === "src") {
      refs.push({ kind: "asset", rawUrl: decoded });
    } else if (attrName === "srcset") {
      for (const candidateUrl of parseSrcsetUrls(decoded)) {
        refs.push({ kind: "asset", rawUrl: candidateUrl });
      }
    }
  }

  return refs;
}

const JSON_LD_SCRIPT_PATTERN = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

function hasSchemaType(node: Record<string, unknown>, typeName: string): boolean {
  const rawType = node["@type"];
  return Array.isArray(rawType) ? rawType.includes(typeName) : rawType === typeName;
}

function collectSchemaNodesOfType(value: unknown, typeName: string, found: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectSchemaNodesOfType(item, typeName, found);
    }
    return;
  }
  if (typeof value !== "object" || value === null) {
    return;
  }
  const node = value as Record<string, unknown>;
  if (hasSchemaType(node, typeName)) {
    found.push(node);
  }
  for (const child of Object.values(node)) {
    collectSchemaNodesOfType(child, typeName, found);
  }
}

function isValidPositiveOffer(offer: unknown): boolean {
  if (typeof offer !== "object" || offer === null) {
    return false;
  }
  const record = offer as Record<string, unknown>;
  const rawPrice = record["price"] ?? record["lowPrice"];
  const price = typeof rawPrice === "string" ? Number(rawPrice) : rawPrice;
  const currency = record["priceCurrency"];
  return (
    typeof price === "number" &&
    Number.isFinite(price) &&
    price > 0 &&
    typeof currency === "string" &&
    currency.trim().length > 0
  );
}

/**
 * Google 产品摘要的硬门槛：每个 Product 都必须带价格大于 0、写明币种的 offers。
 * 目录缺价时生成器漏掉 offers、免费软件写出 0 元报价，都会在 Search Console 里记成严重问题，构建期就拦下。
 */
export function auditProductStructuredData(html: string): string[] {
  const problems: string[] = [];
  for (const match of html.matchAll(JSON_LD_SCRIPT_PATTERN)) {
    const rawJson = (match[1] ?? "").trim();
    if (rawJson === "") {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      problems.push("JSON-LD block is not valid JSON");
      continue;
    }
    const products: Record<string, unknown>[] = [];
    collectSchemaNodesOfType(parsed, "Product", products);
    for (const product of products) {
      const name = typeof product["name"] === "string" ? product["name"] : "(unnamed)";
      const offers = product["offers"];
      if (offers === undefined || offers === null) {
        problems.push(`Product "${name}" has no offers`);
        continue;
      }
      const offerList: unknown[] = Array.isArray(offers) ? offers : [offers];
      if (!offerList.some(isValidPositiveOffer)) {
        problems.push(`Product "${name}" has no offer with a positive price and priceCurrency`);
      }
    }
  }
  return problems;
}

function pageUrlDirectoryOf(relativeHtmlPath: string): string {
  if (relativeHtmlPath === "index.html") {
    return "/";
  }
  if (relativeHtmlPath.endsWith("/index.html")) {
    return `/${relativeHtmlPath.slice(0, -"index.html".length)}`;
  }
  const dir = path.posix.dirname(`/${relativeHtmlPath}`);
  return dir.endsWith("/") ? dir : `${dir}/`;
}

type ParsedInternalUrlResult =
  | { readonly status: "skip" }
  | { readonly status: "insecure_same_site"; readonly resolvedPath: string }
  | { readonly status: "internal"; readonly resolvedPath: string };

function classifyHtmlUrl(
  decodedUrl: string,
  htmlPageUrlDir: string,
  originUrl: URL | undefined,
): ParsedInternalUrlResult {
  if (decodedUrl === "") {
    return { status: "skip" };
  }
  const lower = decodedUrl.toLowerCase();
  if (
    decodedUrl.startsWith("#") ||
    decodedUrl.startsWith("//") ||
    lower.startsWith("mailto:") ||
    lower.startsWith("tel:") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("blob:")
  ) {
    return { status: "skip" };
  }

  let candidate = decodedUrl;
  if (lower.startsWith("https://") || lower.startsWith("http://")) {
    let parsedTarget: URL;
    try {
      parsedTarget = new URL(decodedUrl);
    } catch {
      return { status: "skip" };
    }

    if (originUrl?.host.toLowerCase() !== parsedTarget.host.toLowerCase()) {
      return { status: "skip" };
    }

    const targetPath = parsedTarget.pathname || "/";
    if (originUrl.protocol === "https:" && parsedTarget.protocol === "http:") {
      return { status: "insecure_same_site", resolvedPath: targetPath };
    }

    candidate = targetPath;
  }

  const withoutQueryOrHash = candidate.replace(/[?#].*$/, "");
  if (withoutQueryOrHash === "") {
    return { status: "skip" };
  }

  const resolvedPath = withoutQueryOrHash.startsWith("/")
    ? path.posix.normalize(withoutQueryOrHash)
    : path.posix.resolve(htmlPageUrlDir, withoutQueryOrHash);

  const preserveTrailingSlash = withoutQueryOrHash.endsWith("/") && !resolvedPath.endsWith("/");
  const finalPath = preserveTrailingSlash ? `${resolvedPath}/` : resolvedPath;

  if (finalPath.startsWith("/cdn-cgi/")) {
    return { status: "skip" };
  }

  return { status: "internal", resolvedPath: finalPath };
}

function resolvesToRouteOrFile(urlPath: string, filesSet: ReadonlySet<string>): boolean {
  const decoded = safeDecodeUriPath(urlPath).replace(/^\/+/, "");
  if (decoded === "") {
    return filesSet.has("index.html");
  }
  if (decoded.endsWith("/")) {
    const trimmed = decoded.replace(/\/+$/, "");
    return filesSet.has(`${trimmed}/index.html`) || filesSet.has(`${trimmed}.html`);
  }
  return filesSet.has(decoded) || filesSet.has(`${decoded}/index.html`) || filesSet.has(`${decoded}.html`);
}

function resolvesToExactAssetFile(urlPath: string, filesSet: ReadonlySet<string>): boolean {
  const decoded = safeDecodeUriPath(urlPath).replace(/^\/+/, "");
  if (decoded === "" || decoded.endsWith("/")) {
    return false;
  }
  return filesSet.has(decoded);
}

function resolvesToExportedHtmlPage(urlPath: string, filesSet: ReadonlySet<string>): boolean {
  const decoded = safeDecodeUriPath(urlPath).replace(/^\/+/, "");
  if (decoded === "") {
    return filesSet.has("index.html");
  }
  if (decoded.endsWith("/")) {
    const trimmed = decoded.replace(/\/+$/, "");
    return filesSet.has(`${trimmed}/index.html`) || filesSet.has(`${trimmed}.html`);
  }
  if (decoded.endsWith(".html")) {
    return filesSet.has(decoded);
  }
  return filesSet.has(`${decoded}/index.html`) || filesSet.has(`${decoded}.html`);
}

/**
 * 校验静态构建导出目录（如 apps/site/out）：
 * 1. 总文件数 < 20,000，单文件体积 < 25 MiB，无本机数据库或私钥文件泄露；
 * 2. 必需文件（llms.txt、sitemap.xml、_headers）齐全且 _headers 配置了预览域名防收录；
 * 3. 解析 sitemap.xml 全部 <loc>，核验均为同站安全链接且对应导出 HTML 真实存在；
 * 4. 完整解码 HTML 数字/命名实体后，分开校验页面路由 href 与精确静态资源 src / srcset，并拦截同站 http:// 链接。
 */
export async function verifyStaticExportDir(
  outDir: string,
  options?: VerifyStaticExportOptions,
): Promise<VerifyStaticExportReport> {
  const resolvedOutDir = resolve(outDir);
  const maxFiles = options?.maxFiles ?? WORKERS_STATIC_MAX_FILES;
  const maxFileBytes = options?.maxFileBytes ?? WORKERS_STATIC_MAX_FILE_BYTES;
  const requiredFiles = options?.requiredFiles ?? DEFAULT_REQUIRED_OUT_FILES;

  if (!existsSync(resolvedOutDir)) {
    const missingIssue: StaticExportIssue = {
      code: "OUT_DIR_MISSING",
      severity: "error",
      filePath: resolvedOutDir,
      message: `Static export directory does not exist: ${resolvedOutDir}`,
    };
    return {
      ok: false,
      outDir: resolvedOutDir,
      totalFiles: 0,
      htmlFilesCount: 0,
      maxFileBytesObserved: 0,
      checkedInternalLinks: 0,
      brokenLinks: [],
      errors: [missingIssue],
      warnings: [],
    };
  }

  const files = await scanDirectoryFiles(resolvedOutDir);
  const filesSet = new Set(files.map((f) => f.relativePath));
  const errors: StaticExportIssue[] = [];
  const warnings: StaticExportIssue[] = [];
  const brokenLinks: BrokenLinkEntry[] = [];
  let checkedInternalLinks = 0;

  if (files.length >= maxFiles) {
    errors.push({
      code: "FILE_COUNT_EXCEEDED",
      severity: "error",
      filePath: "",
      message: `Export contains ${String(files.length)} files, reaching or exceeding Cloudflare Workers limit (${String(maxFiles)})`,
    });
  }

  let maxFileBytesObserved = 0;
  for (const file of files) {
    if (file.bytes > maxFileBytesObserved) {
      maxFileBytesObserved = file.bytes;
    }
    if (file.bytes >= maxFileBytes) {
      const mib = (file.bytes / (1024 * 1024)).toFixed(2);
      errors.push({
        code: "FILE_SIZE_EXCEEDED",
        severity: "error",
        filePath: file.relativePath,
        message: `File size ${mib} MiB reaches or exceeds Cloudflare Workers 25 MiB single-file limit`,
      });
    }
    if (PRIVATE_ARTIFACT_PATTERNS.some((pattern) => pattern.test(file.relativePath))) {
      errors.push({
        code: "PRIVATE_FILE_LEAKED",
        severity: "error",
        filePath: file.relativePath,
        message: `Private local file must not be included in public static export: ${file.relativePath}`,
      });
    }
  }

  for (const requiredFile of requiredFiles) {
    if (!filesSet.has(requiredFile)) {
      errors.push({
        code: "MISSING_REQUIRED_FILE",
        severity: "error",
        filePath: requiredFile,
        message: `Required export artifact is missing: ${requiredFile}`,
      });
    }
  }

  if (filesSet.has("_headers")) {
    const headersText = await readFile(join(resolvedOutDir, "_headers"), "utf8");
    if (!/X-Robots-Tag:\s*noindex/i.test(headersText)) {
      warnings.push({
        code: "INVALID_HEADERS",
        severity: "warning",
        filePath: "_headers",
        message: "_headers does not contain an X-Robots-Tag: noindex rule for workers.dev preview domains",
      });
    }
  }

  let sitemapText: string | undefined;
  if (filesSet.has("sitemap.xml")) {
    sitemapText = await readFile(join(resolvedOutDir, "sitemap.xml"), "utf8");
  }

  const rawOrigin =
    options?.siteUrl !== undefined
      ? options.siteUrl.trim().replace(/\/+$/, "")
      : sitemapText !== undefined
        ? detectOriginFromSitemap(sitemapText)
        : undefined;

  let originUrl: URL | undefined;
  if (rawOrigin !== undefined) {
    try {
      originUrl = new URL(rawOrigin);
    } catch {
      originUrl = undefined;
    }
  }

  // 校验 sitemap.xml 中所有 <loc> 均对应真实已导出 HTML 文件
  if (sitemapText !== undefined) {
    for (const locMatch of sitemapText.matchAll(/<loc>([^<]*)<\/loc>/gi)) {
      const rawLoc = decodeHtmlEntities((locMatch[1] ?? "").trim());
      checkedInternalLinks += 1;

      let parsedLoc: URL | undefined;
      try {
        parsedLoc = new URL(rawLoc);
      } catch {
        parsedLoc = undefined;
      }

      if (parsedLoc === undefined) {
        brokenLinks.push({ sourceFile: "sitemap.xml", hrefOrSrc: rawLoc, resolvedPath: rawLoc });
        errors.push({
          code: "SITEMAP_BROKEN_LOC",
          severity: "error",
          filePath: "sitemap.xml",
          targetUrl: rawLoc,
          message: `Invalid <loc> URL "${rawLoc}" in sitemap.xml`,
        });
        continue;
      }

      if (parsedLoc.protocol === "http:") {
        const locPath = parsedLoc.pathname || "/";
        brokenLinks.push({ sourceFile: "sitemap.xml", hrefOrSrc: rawLoc, resolvedPath: locPath });
        errors.push({
          code: "INSECURE_INTERNAL_LINK",
          severity: "error",
          filePath: "sitemap.xml",
          targetUrl: rawLoc,
          message: `Insecure http:// <loc> "${rawLoc}" in sitemap.xml`,
        });
        continue;
      }

      if (originUrl !== undefined && parsedLoc.host.toLowerCase() !== originUrl.host.toLowerCase()) {
        const locPath = parsedLoc.pathname || "/";
        brokenLinks.push({ sourceFile: "sitemap.xml", hrefOrSrc: rawLoc, resolvedPath: locPath });
        errors.push({
          code: "SITEMAP_BROKEN_LOC",
          severity: "error",
          filePath: "sitemap.xml",
          targetUrl: rawLoc,
          message: `Sitemap <loc> "${rawLoc}" does not match site host "${originUrl.host}"`,
        });
        continue;
      }

      const locPathname = parsedLoc.pathname || "/";
      if (!resolvesToExportedHtmlPage(locPathname, filesSet)) {
        brokenLinks.push({ sourceFile: "sitemap.xml", hrefOrSrc: rawLoc, resolvedPath: locPathname });
        errors.push({
          code: "SITEMAP_BROKEN_LOC",
          severity: "error",
          filePath: "sitemap.xml",
          targetUrl: locPathname,
          message: `Sitemap <loc> "${rawLoc}" points to missing exported HTML page (${locPathname})`,
        });
      }
    }
  }

  const htmlFiles = files.filter((f) => f.relativePath.endsWith(".html"));
  const qualityPages: ContentQualityPage[] = [];

  for (const htmlFile of htmlFiles) {
    const htmlContent = await readFile(join(resolvedOutDir, ...htmlFile.relativePath.split("/")), "utf8");
    qualityPages.push({ filePath: htmlFile.relativePath, html: htmlContent });
    const pageUrlDir = pageUrlDirectoryOf(htmlFile.relativePath);
    const references = extractHtmlReferences(htmlContent);

    for (const problem of auditProductStructuredData(htmlContent)) {
      errors.push({
        code: "INVALID_STRUCTURED_DATA",
        severity: "error",
        filePath: htmlFile.relativePath,
        message: `${problem} in ${htmlFile.relativePath}; Google product snippets require offers with a price above 0`,
      });
    }

    for (const ref of references) {
      const classified = classifyHtmlUrl(ref.rawUrl, pageUrlDir, originUrl);
      if (classified.status === "skip") {
        continue;
      }

      checkedInternalLinks += 1;

      if (classified.status === "insecure_same_site") {
        brokenLinks.push({
          sourceFile: htmlFile.relativePath,
          hrefOrSrc: ref.rawUrl,
          resolvedPath: classified.resolvedPath,
        });
        errors.push({
          code: "INSECURE_INTERNAL_LINK",
          severity: "error",
          filePath: htmlFile.relativePath,
          targetUrl: ref.rawUrl,
          message: `Same-site insecure http:// link "${ref.rawUrl}" in ${htmlFile.relativePath}; must use https://`,
        });
        continue;
      }

      const exists =
        ref.kind === "asset"
          ? resolvesToExactAssetFile(classified.resolvedPath, filesSet)
          : resolvesToRouteOrFile(classified.resolvedPath, filesSet);

      if (!exists) {
        brokenLinks.push({
          sourceFile: htmlFile.relativePath,
          hrefOrSrc: ref.rawUrl,
          resolvedPath: classified.resolvedPath,
        });
        errors.push({
          code: "BROKEN_INTERNAL_LINK",
          severity: "error",
          filePath: htmlFile.relativePath,
          targetUrl: classified.resolvedPath,
          message: `Broken internal ${ref.kind} reference "${ref.rawUrl}" (resolved to "${classified.resolvedPath}") in ${htmlFile.relativePath}`,
        });
      }
    }
  }

  const quality = auditContentQuality(qualityPages, options?.contentQuality);
  for (const finding of quality.findings) {
    if (finding.kind === "thin") {
      errors.push({
        code: "THIN_CONTENT",
        severity: "error",
        filePath: finding.filePath,
        message: `"${finding.template}" page has only ${String(finding.uniqueWords)} distinct words in its main content`,
      });
    } else {
      errors.push({
        code: "NEAR_DUPLICATE_CONTENT",
        severity: "error",
        filePath: finding.filePath,
        message: `"${finding.template}" page is ${String(finding.similarity)} similar to ${finding.otherFilePath}`,
      });
    }
  }

  return {
    ok: errors.length === 0,
    contentQuality: { checkedPages: quality.checkedPages, maxSimilarityByTemplate: quality.maxSimilarityByTemplate },
    outDir: resolvedOutDir,
    totalFiles: files.length,
    htmlFilesCount: htmlFiles.length,
    maxFileBytesObserved,
    checkedInternalLinks,
    brokenLinks,
    errors,
    warnings,
  };
}
