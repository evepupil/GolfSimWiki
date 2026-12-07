import { existsSync } from "node:fs";
import { CATEGORY_IDS } from "@golfsim/catalog";
import { openCatalogDatabase, type DatabaseStatusSummary } from "@golfsim/storage";
import type { CliContext, ParsedCliArgs } from "../types.js";

function createEmptyStatusSummary(): DatabaseStatusSummary {
  return {
    totalBrands: 0,
    totalProducts: 0,
    totalSoftwareCompatibilityRules: 0,
    totalImageBlobs: 0,
    missingImagesProducts: [],
    missingKeyParamsProducts: [],
    byCategory: CATEGORY_IDS.map((category) => ({
      category,
      totalProducts: 0,
      currentProducts: 0,
      missingImagesCount: 0,
      missingKeyParamsCount: 0,
      conflictingParamsProductsCount: 0,
    })),
    byBrand: [],
  };
}

export function formatStatusTable(summary: DatabaseStatusSummary): string {
  const lines: string[] = [
    `Catalog Summary: ${String(summary.totalProducts)} products across ${String(summary.totalBrands)} brands | ${String(summary.totalSoftwareCompatibilityRules)} software compatibility rules | ${String(summary.totalImageBlobs)} image blobs`,
    "",
    "| Category | Total | Current | Missing Images | Missing Key Specs | Conflicting Specs |",
    "| :--- | ---: | ---: | ---: | ---: | ---: |",
    ...summary.byCategory.map(
      (row) =>
        `| ${row.category} | ${String(row.totalProducts)} | ${String(row.currentProducts)} | ${String(row.missingImagesCount)} | ${String(row.missingKeyParamsCount)} | ${String(row.conflictingParamsProductsCount)} |`,
    ),
  ];

  if (summary.byBrand.length > 0) {
    lines.push(
      "",
      "| Brand | Slug | Categories | Total | Missing Images | Missing Key Specs |",
      "| :--- | :--- | :--- | ---: | ---: | ---: |",
      ...summary.byBrand.map(
        (b) =>
          `| ${b.brandName} | ${b.brandSlug} | ${b.categories.join(", ") || "—"} | ${String(b.totalProducts)} | ${String(b.missingImagesCount)} | ${String(b.missingKeyParamsCount)} |`,
      ),
    );
  }

  if (summary.missingKeyParamsProducts.length > 0) {
    lines.push(
      "",
      "Products Missing Critical Category Parameters:",
      ...summary.missingKeyParamsProducts.map(
        (entry) => `  - ${entry.slug} (${entry.category}): ${entry.missingKeys.join(", ")}`,
      ),
    );
  }

  return lines.join("\n");
}

/**
 * `pnpm wiki status [--format json]`：打印 6 大品类与品牌收录进度表。
 */
export function runStatusCommand(ctx: CliContext, args: ParsedCliArgs): number {
  let summary: DatabaseStatusSummary;
  if (!existsSync(ctx.dbPath)) {
    summary = createEmptyStatusSummary();
  } else {
    const catalog = openCatalogDatabase(ctx.dbPath, { readonly: true });
    try {
      summary = catalog.getDatabaseStatusSummary();
    } finally {
      catalog.close();
    }
  }

  if (args.format === "json") {
    ctx.writeOut(JSON.stringify(summary, null, 2));
  } else {
    ctx.writeOut(formatStatusTable(summary));
  }
  return 0;
}
