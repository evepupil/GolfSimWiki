import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { CATEGORY_IDS, STANDARD_PARAM_KEYS, formatFullProductName } from "@golfsim/catalog";
import type {
  CatalogBundle,
  CatalogProduct,
  CategoryDefinition,
  CategoryId,
  CuratedVsPair,
  ParameterPrimitiveValue,
  ParameterValueRecord,
} from "@golfsim/catalog";
import type { SitemapEntry } from "./indexnow-diff.js";

export interface GenerateOpenDataOptions {
  readonly bundle: CatalogBundle;
  readonly siteUrl: string;
  readonly outDir: string;
  /** 预览构建模式：在 _headers 对全路径追加 X-Robots-Tag: noindex 防搜索引擎重复收录 */
  readonly previewMode?: boolean;
  /** 可选 IndexNow 密钥：提供时会在静态输出根目录写出 <key>.txt 供 Bing/Yandex/ChatGPT 搜索校验 */
  readonly indexNowKey?: string | undefined;
}

export interface GenerateOpenDataResult {
  readonly outDir: string;
  readonly writtenFiles: readonly string[];
  readonly sitemapUrlsCount: number;
  readonly sitemapUrls: readonly string[];
  /** 本次 sitemap 的网址与 lastmod，供发布时和线上旧 sitemap 比对做增量 IndexNow 推送 */
  readonly sitemapEntries: readonly SitemapEntry[];
  readonly indexNowKeyFile?: string;
}

export interface SubmitIndexNowOptions {
  readonly siteUrl: string;
  readonly indexNowKey: string;
  readonly urls: readonly string[];
  readonly fetchImpl?: typeof fetch;
}

export interface SubmitIndexNowResult {
  readonly submitted: boolean;
  readonly status?: number;
  readonly urlCount: number;
  readonly message: string;
}

const INDEXNOW_KEY_PATTERN = /^[a-zA-Z0-9-]{8,128}$/;

export function isValidIndexNowKey(key: string | undefined): key is string {
  return key !== undefined && INDEXNOW_KEY_PATTERN.test(key.trim());
}

const DEFAULT_CATEGORY_LABELS: Readonly<
  Record<CategoryId, { readonly name: string; readonly routeSlug: string; readonly blurb: string }>
> = {
  "launch-monitor": {
    name: "Launch Monitors",
    routeSlug: "launch-monitors",
    blurb:
      "Photometric, radar, and hybrid golf launch monitors with room dimension thresholds and unlock fee breakdowns.",
  },
  projector: {
    name: "Projectors",
    routeSlug: "projectors",
    blurb: "Short-throw and laser golf simulator projectors with throw ratios, lumens, and lens-shift capabilities.",
  },
  enclosure: {
    name: "Enclosures & Impact Screens",
    routeSlug: "enclosures",
    blurb:
      "Golf simulator enclosures, DIY frames, and retractable screens comparing outer footprint vs. viewable area.",
  },
  mat: {
    name: "Hitting Mats",
    routeSlug: "mats",
    blurb:
      "Hitting mats and replaceable turf strips with total thickness (ceiling deduction) and joint protection ratings.",
  },
  software: {
    name: "Simulator Software",
    routeSlug: "software",
    blurb: "Golf simulator course software with annual vs. lifetime billing, GPU requirements, and offset-aim support.",
  },
  accessory: {
    name: "Garage Space Accessories",
    routeSlug: "accessories",
    blurb: "Side-mount jackshaft garage door openers and ceiling baffles that clear overhead swing obstacles.",
  },
};

const CSV_FORMULA_INJECTION_PREFIX_REGEX = /^(?:[\t\r ]*[=+\-@]|[\t\r])/;

/**
 * 标准 RFC 4180 CSV 单元格转义 + 表格公式注入防护：
 * 字符串以 = / + / - / @（前可含空格/制表/回车）或直接以 \t / \r 开头时前置单引号 `'`；
 * 数值类型（包括合法负数）保持原样不加单引号；包含双引号、逗号、换行或制表符时以双引号包裹。
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = typeof value === "string" && CSV_FORMULA_INJECTION_PREFIX_REGEX.test(value) ? `'${value}` : String(value);
  if (/[",\r\n\t]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly (string | number | boolean | null | undefined)[])[],
): string {
  const lines = [
    headers.map((header) => escapeCsvCell(header)).join(","),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(",")),
  ];
  return `${lines.join("\n")}\n`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatMmWithImperial(mm: number): string {
  const totalInches = mm / 25.4;
  const wholeInches = Math.round(totalInches);
  const feet = Math.floor(wholeInches / 12);
  const inches = wholeInches % 12;
  if (feet === 0) {
    return `${String(mm)} mm (${String(inches)}")`;
  }
  return `${String(mm)} mm (${String(feet)}' ${String(inches)}")`;
}

function formatPrimitiveValue(paramKey: string, value: ParameterPrimitiveValue): string {
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  if (typeof value === "number" && paramKey.endsWith("_mm")) {
    return formatMmWithImperial(value);
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  return String(value);
}

function computeThreeYearStandaloneUsd(product: CatalogProduct): number | null {
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return 0;
    }
    if (product.softwareBillingMode === "one_time") {
      return product.softwareLifetimeUsd ?? product.msrpUsd;
    }
    if (product.softwareAnnualUsd !== undefined) {
      return product.softwareAnnualUsd * 3;
    }
    return product.softwareLifetimeUsd ?? product.msrpUsd;
  }
  if (product.msrpUsd === null) {
    return null;
  }
  return product.msrpUsd + product.baseVendorAnnualUsd * 3;
}

function resolveCategoryRouteSlug(
  categoryId: CategoryId,
  categoryMap: ReadonlyMap<CategoryId, CategoryDefinition>,
  outDir: string,
): string {
  const def = categoryMap.get(categoryId);
  const candidateSlug = def?.routeSlug ?? DEFAULT_CATEGORY_LABELS[categoryId].routeSlug;
  if (existsSync(join(outDir, categoryId, "index.html")) && !existsSync(join(outDir, candidateSlug, "index.html"))) {
    return categoryId;
  }
  return candidateSlug;
}

function filterActiveCuratedVsPairs(bundle: CatalogBundle): CuratedVsPair[] {
  const productSlugSet = new Set(bundle.products.map((p) => p.slug));
  return bundle.curatedVsPairs.filter(
    (pair) => productSlugSet.has(pair.productASlug) && productSlugSet.has(pair.productBSlug),
  );
}

function buildLlmsTxt(
  bundle: CatalogBundle,
  origin: string,
  categoryMap: ReadonlyMap<CategoryId, CategoryDefinition>,
  activeVsPairs: readonly CuratedVsPair[],
  outDir: string,
): string {
  const lines: string[] = [
    "# GolfSimWiki",
    "",
    "> Neutral, citation-backed indoor golf simulator hardware encyclopedia, millimeter-accurate garage swing & projector optics calculator, and 3-year Total Cost of Ownership (TCO) rig builder.",
    "",
    "## Interactive Planning Tools",
    "",
    `- [Garage Space & Offset Swing Calculator](${origin}/calculator/): Millimeter-level driver ceiling check, narrow-room hitting offset, obstacle collision, and shadow-free projector throw zones.`,
    `- [Full-Room Sim Rig Builder & 3-Year TCO Audit](${origin}/builder/): 5-point cross-category compatibility check plus Year-1 upfront vs. 3-Year subscription-inclusive total cost.`,
    `- [Side-by-Side Spec Matrix Compare](${origin}/compare/): Compare 2-4 models side-by-side with difference highlighting.`,
    "",
    "## Hardware & Software Categories (6 Categories)",
    "",
  ];

  for (const catId of CATEGORY_IDS) {
    const def = categoryMap.get(catId);
    const label = def?.name ?? DEFAULT_CATEGORY_LABELS[catId].name;
    const blurb = def?.description ?? DEFAULT_CATEGORY_LABELS[catId].blurb;
    const routeSlug = resolveCategoryRouteSlug(catId, categoryMap, outDir);
    const count = bundle.products.filter((p) => p.category === catId).length;
    lines.push(`- [${label} (${String(count)} models)](${origin}/${routeSlug}/): ${blurb}`);
  }

  lines.push(
    "",
    "## Reference & Buying Guides",
    "",
    `- [Brands Directory](${origin}/brands/)`,
    `- [Indoor Golf Simulator Glossary](${origin}/glossary/)`,
    `- [Open Data & Citations Portal](${origin}/data/)`,
  );

  if (bundle.hubs.length > 0) {
    lines.push("", "## Room Planning Guides", "");
    for (const hub of bundle.hubs) {
      lines.push(`- [${hub.title}](${origin}/guides/${hub.slug}/): ${hub.description}`);
    }
  }

  const spaceProducts = bundle.spaceRequirementPages
    .map((page) => bundle.products.find((product) => product.slug === page.productSlug))
    .filter((product): product is CatalogProduct => product !== undefined);
  if (spaceProducts.length > 0) {
    const launchMonitorRoute = resolveCategoryRouteSlug("launch-monitor", categoryMap, outDir);
    lines.push("", "## Launch Monitor Space Requirements", "");
    for (const product of spaceProducts) {
      const name = formatFullProductName(product.brandName, product.modelName);
      lines.push(
        `- [${name} space requirements](${origin}/${launchMonitorRoute}/${product.slug}/space-requirements/): Room depth, width, ceiling and common rooms checked.`,
      );
    }
  }

  if (bundle.guides.length > 0) {
    lines.push("", "## Curated Scenario Guides", "");
    for (const guide of bundle.guides) {
      lines.push(`- [${guide.title}](${origin}/guides/${guide.slug}/): ${guide.description}`);
    }
  }

  if (activeVsPairs.length > 0) {
    const productBySlug = new Map(bundle.products.map((p) => [p.slug, p]));
    lines.push("", "## Curated Head-to-Head Comparisons", "");
    for (const pair of activeVsPairs) {
      const prodA = productBySlug.get(pair.productASlug);
      const prodB = productBySlug.get(pair.productBSlug);
      const labelA = prodA !== undefined ? formatFullProductName(prodA.brandName, prodA.modelName) : pair.productASlug;
      const labelB = prodB !== undefined ? formatFullProductName(prodB.brandName, prodB.modelName) : pair.productBSlug;
      lines.push(`- [${labelA} vs. ${labelB}](${origin}/vs/${pair.slug}/): ${pair.headline}`);
    }
  }

  lines.push(
    "",
    "## Machine-Readable Open Data (GEO / AI Index)",
    "",
    `- [Complete Structured Plain-Text Catalog & 3-Year TCO Summary](${origin}/llms-full.txt)`,
    `- [Full Normalized Catalog JSON](${origin}/data/catalog.json)`,
    `- [All Products & Key Thresholds CSV](${origin}/data/products.csv)`,
    `- [Per-Claim Verified Official Citations CSV](${origin}/data/sources.csv)`,
    `- Per-Model Markdown Dossiers: \`${origin}/md/<category>/<slug>.md\``,
    "",
  );

  return lines.join("\n");
}

function summarizeKeyThresholds(product: CatalogProduct): string[] {
  const spatialKeys = [
    STANDARD_PARAM_KEYS.launchMonitor.trackingTech,
    STANDARD_PARAM_KEYS.launchMonitor.placement,
    STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm,
    STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
    STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm,
    STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm,
    STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm,
    STANDARD_PARAM_KEYS.projector.throwRatioMin,
    STANDARD_PARAM_KEYS.projector.throwRatioMax,
    STANDARD_PARAM_KEYS.projector.brightnessLumens,
    STANDARD_PARAM_KEYS.projector.nativeResolution,
    STANDARD_PARAM_KEYS.enclosure.outerWidthMm,
    STANDARD_PARAM_KEYS.enclosure.outerDepthMm,
    STANDARD_PARAM_KEYS.enclosure.outerHeightMm,
    STANDARD_PARAM_KEYS.enclosure.viewableWidthMm,
    STANDARD_PARAM_KEYS.enclosure.viewableHeightMm,
    STANDARD_PARAM_KEYS.mat.matWidthMm,
    STANDARD_PARAM_KEYS.mat.matLengthMm,
    STANDARD_PARAM_KEYS.mat.totalThicknessMm,
    STANDARD_PARAM_KEYS.software.supportedPlatforms,
    STANDARD_PARAM_KEYS.software.courseCount,
    STANDARD_PARAM_KEYS.accessory.accessoryKind,
  ];

  const items: string[] = [];
  for (const key of spatialKeys) {
    const rec = product.parameters[key];
    if (rec === undefined) {
      continue;
    }
    if (rec.status === "present") {
      items.push(`${key}: ${formatPrimitiveValue(key, rec.value)}`);
    } else if (rec.reason === "conflicting") {
      items.push(`${key}: [conflicting official sources${rec.note !== undefined ? ` - ${rec.note}` : ""}]`);
    }
  }
  return items;
}

function summarizeMeasurementMethods(product: CatalogProduct): string[] {
  const measured: string[] = [];
  const calculated: string[] = [];
  const unsupported: string[] = [];

  for (const [key, rec] of Object.entries(product.parameters)) {
    if (rec.status === "present" && rec.method !== undefined) {
      if (rec.method === "measured") {
        measured.push(key);
      } else if (rec.method === "calculated") {
        calculated.push(key);
      } else {
        unsupported.push(key);
      }
    }
  }

  const lines: string[] = [];
  if (measured.length > 0) {
    lines.push(`Measured by hardware: ${measured.join(", ")}`);
  }
  if (calculated.length > 0) {
    lines.push(`Calculated / estimated: ${calculated.join(", ")}`);
  }
  if (unsupported.length > 0) {
    lines.push(`Unsupported metrics: ${unsupported.join(", ")}`);
  }
  return lines;
}

function buildLlmsFullTxt(
  bundle: CatalogBundle,
  origin: string,
  categoryMap: ReadonlyMap<CategoryId, CategoryDefinition>,
  outDir: string,
): string {
  const lines: string[] = [
    "# GolfSimWiki — Full Hardware, Space Thresholds & 3-Year TCO Reference",
    "",
    `Generated At: ${bundle.generatedAt}`,
    `Canonical Origin: ${origin}`,
    `Total Brands: ${String(bundle.brands.length)}`,
    `Total Products: ${String(bundle.products.length)}`,
    `Software Compatibility Rules: ${String(bundle.softwareCompatibility.length)}`,
    "",
    "All linear dimensions are verified against official manufacturer specifications and stored in canonical integer millimeters (mm) alongside US imperial equivalents.",
    "",
  ];

  for (const catId of CATEGORY_IDS) {
    const def = categoryMap.get(catId);
    const label = def?.name ?? DEFAULT_CATEGORY_LABELS[catId].name;
    const routeSlug = resolveCategoryRouteSlug(catId, categoryMap, outDir);
    const catProducts = bundle.products.filter((p) => p.category === catId);

    lines.push(`## Category: ${label} (${catId}) — ${String(catProducts.length)} models`, "");

    if (catProducts.length === 0) {
      lines.push("_No models exported in this category yet._", "");
      continue;
    }

    for (const product of catProducts) {
      const threeYearBase = computeThreeYearStandaloneUsd(product);
      const displayName = formatFullProductName(product.brandName, product.modelName);
      lines.push(`### ${displayName} (\`${product.slug}\`)`);
      lines.push(`- Canonical URL: ${origin}/${routeSlug}/${product.slug}/`);
      lines.push(`- Markdown Dossier: ${origin}/md/${product.category}/${product.slug}.md`);
      lines.push(
        `- Status: ${product.availability}${product.releaseYear !== null ? ` (${String(product.releaseYear)})` : ""}${product.predecessorSlug !== null ? ` | Predecessor: ${product.predecessorSlug}` : ""}`,
      );
      lines.push(`- Last Verified: ${product.lastVerifiedAt}`);

      if (product.summaryFact !== undefined) {
        lines.push(`- Summary: ${product.summaryFact}`);
      }

      const msrpLabel = product.msrpUsd !== null ? `$${String(product.msrpUsd)}` : "Not disclosed / Subscription";
      const threeYearLabel = threeYearBase !== null ? `$${String(threeYearBase)}` : "Depends on configuration";
      lines.push(
        `- Pricing & 3-Year Base Cost: MSRP ${msrpLabel} | Base Vendor Annual Fee: $${String(product.baseVendorAnnualUsd)}/yr | 3-Year Standalone Cost: ${threeYearLabel}`,
      );

      if (product.softwareBillingMode !== undefined) {
        lines.push(
          `- Software Billing: mode=${product.softwareBillingMode}, annual=${product.softwareAnnualUsd !== undefined ? `$${String(product.softwareAnnualUsd)}/yr` : "n/a"}, lifetime=${product.softwareLifetimeUsd !== undefined && product.softwareLifetimeUsd !== null ? `$${String(product.softwareLifetimeUsd)}` : "n/a"}`,
        );
      }

      const thresholds = summarizeKeyThresholds(product);
      if (thresholds.length > 0) {
        lines.push(`- Key Spatial & Technical Specs: ${thresholds.join(" | ")}`);
      }

      const methodLines = summarizeMeasurementMethods(product);
      for (const methodLine of methodLines) {
        lines.push(`- ${methodLine}`);
      }

      const compatRules = bundle.softwareCompatibility.filter((r) => r.launchMonitorSlug === product.slug);
      if (compatRules.length > 0) {
        const compatSummary = compatRules
          .map(
            (r) =>
              `${r.softwareSlug} (${r.supportLevel}${r.requiredVendorAnnualUsd > 0 ? `, +$${String(r.requiredVendorAnnualUsd)}/yr vendor unlock` : ""}${r.oneTimeUnlockUsd > 0 ? `, +$${String(r.oneTimeUnlockUsd)} one-time` : ""})`,
          )
          .join("; ");
        lines.push(`- Third-Party Software Compatibility: ${compatSummary}`);
      }

      lines.push("");
    }
  }

  if (bundle.softwareCompatibility.length > 0) {
    lines.push("## Cross-Category Launch Monitor <-> Simulator Software Compatibility Matrix", "");
    for (const rule of bundle.softwareCompatibility) {
      lines.push(
        `- ${rule.launchMonitorSlug} -> ${rule.softwareSlug}: ${rule.supportLevel} | Vendor Tier: ${rule.requiredVendorTierName ?? "None"} | Required Vendor Annual Fee: $${String(rule.requiredVendorAnnualUsd)}/yr | One-Time Unlock: $${String(rule.oneTimeUnlockUsd)} | Source: ${rule.source.url} (checked ${rule.source.checkedAt})`,
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

function buildProductMarkdownDossier(
  product: CatalogProduct,
  bundle: CatalogBundle,
  origin: string,
  routeSlug: string,
): string {
  const threeYearBase = computeThreeYearStandaloneUsd(product);
  const displayName = formatFullProductName(product.brandName, product.modelName);
  const lines: string[] = [
    `# ${displayName}`,
    "",
    `- **Slug**: \`${product.slug}\``,
    `- **Category**: \`${product.category}\``,
    `- **Brand**: ${product.brandName} (\`${product.brandSlug}\`)`,
    `- **Canonical Page**: ${origin}/${routeSlug}/${product.slug}/`,
    `- **Availability**: ${product.availability}`,
    `- **Release Year**: ${product.releaseYear !== null ? String(product.releaseYear) : "Undisclosed"}`,
    `- **Predecessor**: ${product.predecessorSlug ?? "None"}`,
    `- **Last Verified**: ${product.lastVerifiedAt}`,
    "",
  ];

  if (product.summaryFact !== undefined) {
    lines.push(`> ${product.summaryFact}`, "");
  }

  lines.push("## Pricing & 3-Year Cost Breakdown", "");
  lines.push(
    `- **Official MSRP**: ${product.msrpUsd !== null ? `$${String(product.msrpUsd)} USD` : "Not applicable / Not disclosed"}${product.msrpSource !== null ? ` ([Source](${product.msrpSource.url}), checked ${product.msrpSource.checkedAt})` : ""}`,
  );
  lines.push(`- **Base Vendor Annual Subscription**: $${String(product.baseVendorAnnualUsd)} USD/yr`);
  if (product.softwareBillingMode !== undefined) {
    lines.push(`- **Software Billing Mode**: ${product.softwareBillingMode}`);
    if (product.softwareAnnualUsd !== undefined) {
      lines.push(`- **Software Annual Subscription**: $${String(product.softwareAnnualUsd)} USD/yr`);
    }
    if (product.softwareLifetimeUsd !== undefined && product.softwareLifetimeUsd !== null) {
      lines.push(`- **Software One-Time / Lifetime Price**: $${String(product.softwareLifetimeUsd)} USD`);
    }
  }
  if (threeYearBase !== null) {
    lines.push(`- **3-Year Standalone Base TCO**: $${String(threeYearBase)} USD`);
  }
  lines.push("");

  const compatRules = bundle.softwareCompatibility.filter(
    (r) => r.launchMonitorSlug === product.slug || r.softwareSlug === product.slug,
  );
  if (compatRules.length > 0) {
    lines.push("## Software Compatibility & Unlock Fees", "");
    lines.push(
      "| Launch Monitor | Software | Support Level | Required Vendor Tier | Vendor Annual Fee | One-Time Unlock | Source |",
    );
    lines.push("| :--- | :--- | :--- | :--- | ---: | ---: | :--- |");
    for (const rule of compatRules) {
      lines.push(
        `| \`${rule.launchMonitorSlug}\` | \`${rule.softwareSlug}\` | ${rule.supportLevel} | ${rule.requiredVendorTierName ?? "None"} | $${String(rule.requiredVendorAnnualUsd)}/yr | $${String(rule.oneTimeUnlockUsd)} | [${rule.source.kind}](${rule.source.url}) (${rule.source.checkedAt}) |`,
      );
    }
    lines.push("");
  }

  lines.push("## Verified Specifications", "");
  const paramEntries = Object.entries(product.parameters).sort(([a], [b]) => a.localeCompare(b));
  if (paramEntries.length === 0) {
    lines.push("_No specification rows recorded._", "");
  } else {
    lines.push("| Parameter | Value / Status | Method | Source | Checked At |");
    lines.push("| :--- | :--- | :--- | :--- | :--- |");
    for (const [paramKey, rec] of paramEntries) {
      const formatCell = (val: string) => val.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
      if (rec.status === "present") {
        const displayVal = formatPrimitiveValue(paramKey, rec.value);
        const rawSuffix = rec.rawText !== undefined ? ` _(raw: ${rec.rawText})_` : "";
        lines.push(
          `| \`${paramKey}\` | ${formatCell(displayVal + rawSuffix)} | ${rec.method ?? "—"} | [${rec.source.kind}](${rec.source.url}) | ${rec.source.checkedAt} |`,
        );
      } else {
        const reasonText =
          rec.reason === "not_disclosed"
            ? "Missing: Not disclosed by manufacturer"
            : rec.reason === "conflicting"
              ? `Missing: Conflicting official figures${rec.note !== undefined ? ` (${rec.note})` : ""}`
              : `Not applicable${rec.note !== undefined ? ` (${rec.note})` : ""}`;
        const conflictLinks =
          rec.sources !== undefined && rec.sources.length > 0
            ? rec.sources.map((s) => `[${s.kind}](${s.url})`).join(", ")
            : "—";
        const conflictDate = rec.sources?.[0]?.checkedAt ?? "—";
        lines.push(`| \`${paramKey}\` | ${formatCell(reasonText)} | — | ${conflictLinks} | ${conflictDate} |`);
      }
    }
    lines.push("");
  }

  if (product.retailerListings.length > 0) {
    lines.push("## Verified Retailer Product Pages", "");
    for (const listing of product.retailerListings) {
      lines.push(`- **${listing.label ?? listing.retailerId}**: ${listing.url} _(verified ${listing.checkedAt})_`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

function buildProductsCsv(bundle: CatalogBundle): string {
  const headers = [
    "slug",
    "category",
    "brand_slug",
    "brand_name",
    "model_name",
    "availability",
    "release_year",
    "predecessor_slug",
    "msrp_usd",
    "base_vendor_annual_usd",
    "three_year_base_cost_usd",
    "software_billing_mode",
    "software_annual_usd",
    "software_lifetime_usd",
    "last_verified_at",
    "summary_fact",
    "present_parameters_json",
  ];

  const rows = bundle.products.map((product) => {
    const presentBag: Record<string, ParameterPrimitiveValue> = {};
    for (const [key, rec] of Object.entries(product.parameters)) {
      if (rec.status === "present") {
        presentBag[key] = rec.value;
      }
    }

    return [
      product.slug,
      product.category,
      product.brandSlug,
      product.brandName,
      product.modelName,
      product.availability,
      product.releaseYear,
      product.predecessorSlug,
      product.msrpUsd,
      product.baseVendorAnnualUsd,
      computeThreeYearStandaloneUsd(product),
      product.softwareBillingMode ?? null,
      product.softwareAnnualUsd ?? null,
      product.softwareLifetimeUsd ?? null,
      product.lastVerifiedAt,
      product.summaryFact ?? null,
      JSON.stringify(presentBag),
    ];
  });

  return formatCsvDocument(headers, rows);
}

function buildSourcesCsv(bundle: CatalogBundle): string {
  const headers = [
    "record_type",
    "subject_slug",
    "field_key",
    "status_or_level",
    "source_kind",
    "source_url",
    "checked_at",
    "excerpt",
  ];

  const rows: (string | number | boolean | null | undefined)[][] = [];

  for (const product of bundle.products) {
    if (product.msrpSource !== null) {
      rows.push([
        "product_msrp",
        product.slug,
        "msrp_usd",
        product.msrpUsd !== null ? String(product.msrpUsd) : "present",
        product.msrpSource.kind,
        product.msrpSource.url,
        product.msrpSource.checkedAt,
        product.msrpSource.excerpt ?? null,
      ]);
    }

    const sortedParams = Object.entries(product.parameters).sort(([a], [b]) => a.localeCompare(b));
    for (const [paramKey, rec] of sortedParams) {
      const typedRec: ParameterValueRecord = rec;
      if (typedRec.status === "present") {
        rows.push([
          "parameter",
          product.slug,
          paramKey,
          typedRec.method ?? "present",
          typedRec.source.kind,
          typedRec.source.url,
          typedRec.source.checkedAt,
          typedRec.source.excerpt ?? typedRec.rawText ?? null,
        ]);
      } else if (typedRec.sources !== undefined) {
        for (const conflictSrc of typedRec.sources) {
          rows.push([
            "parameter_conflict",
            product.slug,
            paramKey,
            typedRec.reason,
            conflictSrc.kind,
            conflictSrc.url,
            conflictSrc.checkedAt,
            conflictSrc.excerpt ?? typedRec.note ?? null,
          ]);
        }
      }
    }

    for (const listing of product.retailerListings) {
      rows.push([
        "retailer_listing",
        product.slug,
        listing.retailerId,
        "listing",
        "retailer",
        listing.url,
        listing.checkedAt,
        listing.label ?? null,
      ]);
    }
  }

  for (const rule of bundle.softwareCompatibility) {
    rows.push([
      "software_compatibility",
      `${rule.launchMonitorSlug}->${rule.softwareSlug}`,
      "support_level",
      rule.supportLevel,
      rule.source.kind,
      rule.source.url,
      rule.source.checkedAt,
      rule.source.excerpt ?? rule.note ?? null,
    ]);
  }

  return formatCsvDocument(headers, rows);
}

/**
 * 解析 <meta ...> 标签属性（兼容任意属性顺序、单双引号或无引号），检测 robots/googlebot 是否包含 noindex / none。
 */
export function htmlHasNoindexMeta(html: string): boolean {
  const withoutScripts = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");

  for (const tagMatch of withoutScripts.matchAll(/<meta\b([^>]*)>/gi)) {
    const attrsPart = tagMatch[1] ?? "";
    const attrs = new Map<string, string>();
    const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    for (const attrMatch of attrsPart.matchAll(attrRegex)) {
      const attrName = attrMatch[1]?.toLowerCase();
      const attrVal = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? "";
      if (attrName !== undefined) {
        attrs.set(attrName, attrVal);
      }
    }

    const metaName = attrs.get("name")?.trim().toLowerCase();
    if (metaName !== "robots" && metaName !== "googlebot") {
      continue;
    }

    const directives = (attrs.get("content") ?? "")
      .toLowerCase()
      .split(/[,;\s]+/)
      .filter((token) => token.length > 0);

    if (directives.includes("noindex") || directives.includes("none")) {
      return true;
    }
  }

  return false;
}

async function discoverExportedIndexableHtmlPaths(
  outDir: string,
  allCuratedVsPairs: readonly CuratedVsPair[],
  activeCuratedVsSlugs: ReadonlySet<string>,
): Promise<string[]> {
  if (!existsSync(outDir)) {
    return [];
  }
  const allConfiguredVsSlugs = new Set(allCuratedVsPairs.map((pair) => pair.slug));
  const discovered: string[] = [];

  const walk = async (currentDir: string, prefix: string): Promise<void> => {
    const entries = await readdir(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "_next" || entry.name === "_not-found" || entry.name === "404") {
          continue;
        }
        await walk(fullPath, rel);
      } else if (entry.isFile() && entry.name.endsWith(".html")) {
        if (rel === "404.html" || rel.startsWith("_not-found")) {
          continue;
        }
        const html = await readFile(fullPath, "utf8");
        if (htmlHasNoindexMeta(html)) {
          continue;
        }

        let routePath: string;
        if (rel === "index.html") {
          routePath = "/";
        } else if (rel.endsWith("/index.html")) {
          routePath = `/${rel.slice(0, -"index.html".length)}`;
        } else {
          routePath = `/${rel}`;
        }

        // 对 /vs/<slug>/ 对比白名单页过滤尚未入库的型号对
        const vsMatch = /^\/vs\/([^/]+?)(?:\.html|\/)?$/.exec(routePath);
        if (vsMatch !== null) {
          const vsSlug = vsMatch[1];
          if (vsSlug !== undefined) {
            if (allConfiguredVsSlugs.size > 0 && !activeCuratedVsSlugs.has(vsSlug)) {
              continue;
            }
            if (allConfiguredVsSlugs.has(vsSlug) && !activeCuratedVsSlugs.has(vsSlug)) {
              continue;
            }
          }
        }

        discovered.push(routePath);
      }
    }
  };

  await walk(outDir, "");
  return discovered.sort((a, b) => {
    if (a === "/") return -1;
    if (b === "/") return 1;
    return a.localeCompare(b);
  });
}

function normalizeIsoDate(raw: string | undefined, fallback: string): string {
  if (raw !== undefined && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return fallback;
}

function buildRouteLastModMap(
  bundle: CatalogBundle,
  categoryMap: ReadonlyMap<CategoryId, CategoryDefinition>,
  outDir: string,
): { readonly byRoute: ReadonlyMap<string, string>; readonly fallbackDate: string } {
  const generatedFallback = normalizeIsoDate(bundle.generatedAt, "2026-01-01");
  const byRoute = new Map<string, string>();
  const categoryMaxDate = new Map<CategoryId, string>();
  const brandMaxDate = new Map<string, string>();
  const productDateBySlug = new Map<string, string>();
  let catalogMaxDate = "";

  const bumpMax = (map: Map<string, string>, key: string, date: string): void => {
    const prev = map.get(key);
    if (prev === undefined || date > prev) {
      map.set(key, date);
    }
  };

  for (const product of bundle.products) {
    const verifiedDate = normalizeIsoDate(product.lastVerifiedAt, generatedFallback);
    productDateBySlug.set(product.slug, verifiedDate);
    if (verifiedDate > catalogMaxDate) {
      catalogMaxDate = verifiedDate;
    }
    const routeSlug = resolveCategoryRouteSlug(product.category, categoryMap, outDir);
    byRoute.set(`/${routeSlug}/${product.slug}/`, verifiedDate);

    const prevCat = categoryMaxDate.get(product.category);
    if (prevCat === undefined || verifiedDate > prevCat) {
      categoryMaxDate.set(product.category, verifiedDate);
    }
    bumpMax(brandMaxDate, product.brandSlug, verifiedDate);
  }

  const fallbackDate = catalogMaxDate !== "" ? catalogMaxDate : generatedFallback;

  for (const catId of CATEGORY_IDS) {
    const routeSlug = resolveCategoryRouteSlug(catId, categoryMap, outDir);
    byRoute.set(`/${routeSlug}/`, categoryMaxDate.get(catId) ?? fallbackDate);
  }

  for (const brand of bundle.brands) {
    byRoute.set(`/brands/${brand.slug}/`, brandMaxDate.get(brand.slug) ?? fallbackDate);
  }

  // Content pages change when either their editorial text (updatedAt) or the model data they render changes.
  const latest = (...dates: readonly (string | undefined)[]): string => {
    const valid = dates.filter((date): date is string => date !== undefined && date !== "");
    return valid.length > 0 ? valid.reduce((a, b) => (b > a ? b : a)) : fallbackDate;
  };

  for (const pair of bundle.curatedVsPairs) {
    byRoute.set(
      `/vs/${pair.slug}/`,
      latest(productDateBySlug.get(pair.productASlug), productDateBySlug.get(pair.productBSlug), pair.updatedAt),
    );
  }

  for (const guide of bundle.guides) {
    byRoute.set(`/guides/${guide.slug}/`, latest(categoryMaxDate.get(guide.category), guide.updatedAt));
  }

  for (const hub of bundle.hubs) {
    const dataCategory: CategoryId = hub.topic === "projector-distance" ? "projector" : "launch-monitor";
    byRoute.set(`/guides/${hub.slug}/`, latest(categoryMaxDate.get(dataCategory), hub.updatedAt));
  }

  const launchMonitorRoute = resolveCategoryRouteSlug("launch-monitor", categoryMap, outDir);
  for (const page of bundle.spaceRequirementPages) {
    byRoute.set(
      `/${launchMonitorRoute}/${page.productSlug}/space-requirements/`,
      latest(productDateBySlug.get(page.productSlug), page.updatedAt),
    );
  }

  return { byRoute, fallbackDate };
}

function buildSitemapXml(
  origin: string,
  paths: readonly string[],
  lastModByRoute: ReadonlyMap<string, string>,
  fallbackDate: string,
): string {
  const uniquePaths = [...new Set(paths)];
  const entries = uniquePaths.map((routePath) => {
    const routeLastMod = lastModByRoute.get(routePath) ?? fallbackDate;
    return `  <url>\n    <loc>${escapeXml(`${origin}${routePath}`)}</loc>\n    <lastmod>${escapeXml(routeLastMod)}</lastmod>\n  </url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");
}

/**
 * 生产环境部署完成后向 IndexNow 推送本次上线的公开页面清单，加速 Bing 与 AI 搜索引擎收录。
 */
export async function submitIndexNowUrls(options: SubmitIndexNowOptions): Promise<SubmitIndexNowResult> {
  const trimmedKey = options.indexNowKey.trim();
  if (!isValidIndexNowKey(trimmedKey)) {
    return {
      submitted: false,
      urlCount: 0,
      message: "Invalid IndexNow key format (expected 8-128 alphanumeric or hyphen characters).",
    };
  }
  const uniqueUrls = [...new Set(options.urls)].slice(0, 10_000);
  if (uniqueUrls.length === 0) {
    return { submitted: false, urlCount: 0, message: "No sitemap URLs to submit to IndexNow." };
  }

  const originUrl = new URL(options.siteUrl.trim().replace(/\/+$/, ""));
  const fetchFn = options.fetchImpl ?? fetch;
  const payload = {
    host: originUrl.host,
    key: trimmedKey,
    keyLocation: `${originUrl.origin}/${trimmedKey}.txt`,
    urlList: uniqueUrls,
  };

  const response = await fetchFn("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });

  return {
    submitted: response.ok,
    status: response.status,
    urlCount: uniqueUrls.length,
    message: response.ok
      ? `Submitted ${String(uniqueUrls.length)} URLs to IndexNow (HTTP ${String(response.status)}).`
      : `IndexNow returned HTTP ${String(response.status)}.`,
  };
}

function buildRobotsTxt(origin: string): string {
  const bots = [
    "Googlebot",
    "Bingbot",
    "GPTBot",
    "OAI-SearchBot",
    "ChatGPT-User",
    "ClaudeBot",
    "PerplexityBot",
    "Applebot-Extended",
    "*",
  ];
  const sections = bots.map((bot) => `User-agent: ${bot}\nAllow: /`);
  sections.push(`Sitemap: ${origin}/sitemap.xml`);
  return `${sections.join("\n\n")}\n`;
}

export function buildCloudflareHeadersContent(options?: { readonly previewMode?: boolean }): string {
  const previewMode = options?.previewMode === true;
  const globalRules = [
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  X-Frame-Options: DENY",
    ...(previewMode ? ["  X-Robots-Tag: noindex"] : []),
  ];

  return [
    "# Cloudflare Workers Static Assets headers",
    "# Prevent search engines from indexing *.workers.dev preview URLs",
    "https://:worker.:subdomain.workers.dev/*",
    "  X-Robots-Tag: noindex",
    "",
    "/_next/static/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "/catalog-images/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "/*",
    ...globalRules,
    "",
  ].join("\n");
}

/**
 * 在静态导出目录（如 apps/site/out）生成全套 SEO 与 GEO 开放数据包：
 * llms.txt、llms-full.txt、md/<category>/<slug>.md、data/catalog.json、
 * data/products.csv、data/sources.csv、sitemap.xml（仅收录实际已导出的非 noindex HTML 页）、robots.txt 与 _headers。
 */
export async function generateOpenDataAndSeoFiles(options: GenerateOpenDataOptions): Promise<GenerateOpenDataResult> {
  const { bundle } = options;
  const origin = options.siteUrl.trim().replace(/\/+$/, "");
  if (!origin.startsWith("https://") && !origin.startsWith("http://")) {
    throw new Error(`siteUrl must start with https:// or http:// (received: ${options.siteUrl})`);
  }

  const outDir = resolve(options.outDir);
  await mkdir(outDir, { recursive: true });

  const categoryMap = new Map<CategoryId, CategoryDefinition>(bundle.categories.map((cat) => [cat.id, cat]));
  const activeVsPairs = filterActiveCuratedVsPairs(bundle);
  const activeVsSlugs = new Set(activeVsPairs.map((pair) => pair.slug));

  const writtenFiles: string[] = [];
  const writeOutFile = async (relativePath: string, content: string): Promise<void> => {
    const targetPath = join(outDir, ...relativePath.split("/"));
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, content, "utf8");
    writtenFiles.push(relativePath);
  };

  // 1. llms.txt & llms-full.txt
  await writeOutFile("llms.txt", buildLlmsTxt(bundle, origin, categoryMap, activeVsPairs, outDir));
  await writeOutFile("llms-full.txt", buildLlmsFullTxt(bundle, origin, categoryMap, outDir));

  // 2. Per-product Markdown dossiers: md/<category>/<slug>.md
  for (const product of bundle.products) {
    const routeSlug = resolveCategoryRouteSlug(product.category, categoryMap, outDir);
    const mdContent = buildProductMarkdownDossier(product, bundle, origin, routeSlug);
    await writeOutFile(`md/${product.category}/${product.slug}.md`, mdContent);
  }

  // 3. Open datasets: data/catalog.json, data/products.csv, data/sources.csv
  await writeOutFile("data/catalog.json", `${JSON.stringify(bundle, null, 2)}\n`);
  await writeOutFile("data/products.csv", buildProductsCsv(bundle));
  await writeOutFile("data/sources.csv", buildSourcesCsv(bundle));

  // 4. Sitemap routes: strictly limit to actual exported non-noindex HTML files in outDir with per-URL lastmod
  const sitemapRoutes = await discoverExportedIndexableHtmlPaths(outDir, bundle.curatedVsPairs, activeVsSlugs);
  const { byRoute: lastModByRoute, fallbackDate } = buildRouteLastModMap(bundle, categoryMap, outDir);
  await writeOutFile("sitemap.xml", buildSitemapXml(origin, sitemapRoutes, lastModByRoute, fallbackDate));
  const sitemapUrls = sitemapRoutes.map((routePath) => `${origin}${routePath}`);
  const sitemapEntries: SitemapEntry[] = [...new Set(sitemapRoutes)].map((routePath) => ({
    url: `${origin}${routePath}`,
    lastmod: lastModByRoute.get(routePath) ?? fallbackDate,
  }));

  // 5. robots.txt, _headers & optional IndexNow verification key file
  await writeOutFile("robots.txt", buildRobotsTxt(origin));
  await writeOutFile("_headers", buildCloudflareHeadersContent({ previewMode: options.previewMode === true }));

  let indexNowKeyFile: string | undefined;
  const rawIndexNowKey = options.indexNowKey?.trim();
  if (isValidIndexNowKey(rawIndexNowKey)) {
    indexNowKeyFile = `${rawIndexNowKey}.txt`;
    await writeOutFile(indexNowKeyFile, `${rawIndexNowKey}\n`);
  }

  return {
    outDir,
    writtenFiles,
    sitemapUrlsCount: sitemapRoutes.length,
    sitemapUrls,
    sitemapEntries,
    ...(indexNowKeyFile !== undefined ? { indexNowKeyFile } : {}),
  };
}
