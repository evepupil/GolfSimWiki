/**
 * Content quality gate for templated pages (topic hubs, scenario guides, model space pages, head-to-heads).
 *
 * Each page marks its template with `data-page-template` on <main>. For every marked page the gate checks
 * that the visible main text has enough distinct words, and that no two pages of the same template are
 * near-duplicates (5-word shingle Jaccard similarity). Both rules guard against thin programmatic pages.
 */

export const PAGE_TEMPLATE_ATTRIBUTE = "data-page-template";
export const DEFAULT_MIN_UNIQUE_WORDS = 150;
export const DEFAULT_MAX_TEMPLATE_SIMILARITY = 0.6;
const SHINGLE_SIZE = 5;

export interface ContentQualityPage {
  readonly filePath: string;
  readonly html: string;
}

export interface ContentQualityOptions {
  readonly minUniqueWords?: number;
  readonly maxTemplateSimilarity?: number;
}

export interface ThinContentFinding {
  readonly kind: "thin";
  readonly filePath: string;
  readonly template: string;
  readonly uniqueWords: number;
}

export interface NearDuplicateFinding {
  readonly kind: "near_duplicate";
  readonly filePath: string;
  readonly otherFilePath: string;
  readonly template: string;
  readonly similarity: number;
}

export type ContentQualityFinding = ThinContentFinding | NearDuplicateFinding;

export interface ContentQualityReport {
  readonly checkedPages: number;
  readonly findings: readonly ContentQualityFinding[];
  /** Highest same-template similarity per template, for logging trends. */
  readonly maxSimilarityByTemplate: Readonly<Record<string, number>>;
}

const MAIN_PATTERN = /<main\b([^>]*)>([\s\S]*?)<\/main>/i;
const TEMPLATE_PATTERN = new RegExp(`${PAGE_TEMPLATE_ATTRIBUTE}="([a-z0-9-]+)"`, "i");
const ENTITY_MAP: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&quot;": '"',
  "&#x27;": "'",
  "&#39;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
};

/** Template id declared on the page's <main>, or null for pages outside the gate. */
export function readPageTemplate(html: string): string | null {
  const main = MAIN_PATTERN.exec(html);
  if (main === null) {
    return null;
  }
  const template = TEMPLATE_PATTERN.exec(main[1] ?? "");
  return template?.[1] ?? null;
}

/** Visible text inside <main>, without scripts, styles, inline SVG or markup. */
export function extractMainText(html: string): string {
  const main = MAIN_PATTERN.exec(html);
  const body = main?.[2] ?? "";
  return body
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|quot|#x27|#39|lt|gt|nbsp);/g, (entity) => ENTITY_MAP[entity] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+(?:['.][\p{L}\p{N}]+)*/gu) ?? []).filter(Boolean);
}

export function countUniqueWords(tokens: readonly string[]): number {
  return new Set(tokens).size;
}

export function buildShingles(tokens: readonly string[], size = SHINGLE_SIZE): Set<string> {
  const shingles = new Set<string>();
  for (let index = 0; index + size <= tokens.length; index += 1) {
    shingles.add(tokens.slice(index, index + size).join(" "));
  }
  return shingles;
}

export function jaccardSimilarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) {
    return 0;
  }
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const item of small) {
    if (large.has(item)) {
      shared += 1;
    }
  }
  return shared / (a.size + b.size - shared);
}

interface AnalyzedPage {
  readonly filePath: string;
  readonly template: string;
  readonly uniqueWords: number;
  readonly shingles: Set<string>;
}

export function auditContentQuality(
  pages: readonly ContentQualityPage[],
  options: ContentQualityOptions = {},
): ContentQualityReport {
  const minUniqueWords = options.minUniqueWords ?? DEFAULT_MIN_UNIQUE_WORDS;
  const maxSimilarity = options.maxTemplateSimilarity ?? DEFAULT_MAX_TEMPLATE_SIMILARITY;
  const findings: ContentQualityFinding[] = [];
  const byTemplate = new Map<string, AnalyzedPage[]>();

  for (const page of pages) {
    const template = readPageTemplate(page.html);
    if (template === null) {
      continue;
    }
    const tokens = tokenizeWords(extractMainText(page.html));
    const analyzed: AnalyzedPage = {
      filePath: page.filePath,
      template,
      uniqueWords: countUniqueWords(tokens),
      shingles: buildShingles(tokens),
    };
    if (analyzed.uniqueWords < minUniqueWords) {
      findings.push({ kind: "thin", filePath: page.filePath, template, uniqueWords: analyzed.uniqueWords });
    }
    const group = byTemplate.get(template) ?? [];
    group.push(analyzed);
    byTemplate.set(template, group);
  }

  const maxSimilarityByTemplate: Record<string, number> = {};
  let checkedPages = 0;
  for (const [template, group] of byTemplate) {
    checkedPages += group.length;
    let templateMax = 0;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const left = group[i];
        const right = group[j];
        if (left === undefined || right === undefined) {
          continue;
        }
        const similarity = jaccardSimilarity(left.shingles, right.shingles);
        templateMax = Math.max(templateMax, similarity);
        if (similarity >= maxSimilarity) {
          findings.push({
            kind: "near_duplicate",
            filePath: left.filePath,
            otherFilePath: right.filePath,
            template,
            similarity: Math.round(similarity * 1000) / 1000,
          });
        }
      }
    }
    maxSimilarityByTemplate[template] = Math.round(templateMax * 1000) / 1000;
  }

  return { checkedPages, findings, maxSimilarityByTemplate };
}
