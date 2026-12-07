import { relative } from "node:path";
import type { BrandRecord, SoftwareCompatibilityRule } from "@golfsim/catalog";
import { openCatalogDatabase } from "@golfsim/storage";
import type { CliContext, ParsedCliArgs } from "../types.js";
import {
  collectInputJsonFiles,
  validateSubmissionFile,
  type FileCheckOutcome,
  type ValidatedProductEntry,
} from "../validation.js";

/**
 * `pnpm wiki ingest --file <json> | --dir <inboxDir>`：
 * 先完整校验并汇总全部文件中的 brands / products / softwareCompatibility，
 * 再按「品牌 → 产品 → 软件兼容规则」拓扑依赖顺序在单个原子事务中入库，避免文件字母序引发外键缺失。
 */
export async function runIngestCommand(ctx: CliContext, args: ParsedCliArgs): Promise<number> {
  if (args.files.length === 0 && args.dirs.length === 0) {
    ctx.writeErr("ingest requires at least one --file <json> or --dir <inboxDir>");
    return 1;
  }

  const targetFiles = await collectInputJsonFiles(args.files, args.dirs, ctx.cwd);
  if (targetFiles.length === 0) {
    ctx.writeErr("No .json files found in the specified --file / --dir targets.");
    return 1;
  }

  const validOutcomes: { readonly rel: string; readonly outcome: FileCheckOutcome }[] = [];
  let failedFiles = 0;

  for (const filePath of targetFiles) {
    const rel = relative(ctx.projectRoot, filePath) || filePath;
    const outcome = await validateSubmissionFile(filePath, { contentDir: ctx.contentDir });
    if (!outcome.ok || outcome.payload === undefined) {
      failedFiles += 1;
      ctx.writeErr(`FAIL  ${rel}`);
      for (const err of outcome.errors) {
        ctx.writeErr(`  - ${err}`);
      }
    } else {
      validOutcomes.push({ rel, outcome });
    }
  }

  if (failedFiles > 0) {
    ctx.writeOut(
      `Ingested ${String(targetFiles.length)} file(s): 0 saved, ${String(failedFiles)} failed (aborted before writing database).`,
    );
    return 1;
  }

  const allExplicitBrands: BrandRecord[] = [];
  const allProducts: ValidatedProductEntry[] = [];
  const allCompatibility: SoftwareCompatibilityRule[] = [];

  for (const { outcome } of validOutcomes) {
    if (outcome.payload !== undefined) {
      allExplicitBrands.push(...outcome.payload.brands);
      allProducts.push(...outcome.payload.products);
      allCompatibility.push(...outcome.payload.softwareCompatibility);
    }
  }

  const catalog = openCatalogDatabase(ctx.dbPath);
  try {
    catalog.transaction(() => {
      // 1. 先建隐含品牌，再用显式 brands 覆盖（保证显式品牌官网与国家信息优先）
      const explicitBrandSlugs = new Set(allExplicitBrands.map((b) => b.slug));

      for (const entry of allProducts) {
        if (entry.impliedBrand !== undefined && !explicitBrandSlugs.has(entry.impliedBrand.slug)) {
          catalog.upsertBrand(entry.impliedBrand);
        }
      }

      for (const brand of allExplicitBrands) {
        catalog.upsertBrand(brand);
      }

      for (const entry of allProducts) {
        const existingBrand = catalog.sqlite
          .prepare("SELECT 1 FROM brands WHERE slug = ?")
          .get(entry.product.brandSlug) as { readonly 1: number } | undefined;
        if (existingBrand === undefined) {
          let fallbackWebsite = "https://golfsimwiki.com";
          if (entry.product.msrpSource !== null) {
            try {
              fallbackWebsite = new URL(entry.product.msrpSource.url).origin;
            } catch {
              fallbackWebsite = "https://golfsimwiki.com";
            }
          }
          catalog.upsertBrand({
            slug: entry.product.brandSlug,
            name: entry.product.brandName,
            websiteUrl: fallbackWebsite,
          });
        }
      }

      // 2. 写入全部产品及二进制原图
      for (const entry of allProducts) {
        catalog.upsertProduct(entry.product, entry.imageBlobs);
      }

      // 3. 最后写入跨品类软件兼容规则（此时两端产品均已在同一事务内入库）
      for (const compat of allCompatibility) {
        catalog.upsertSoftwareCompatibility(compat);
      }
    });

    for (const { rel, outcome } of validOutcomes) {
      ctx.writeOut(`SAVED ${rel} (${outcome.summary})`);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    ctx.writeErr(`FAIL  transaction rollback: ${msg}`);
    ctx.writeOut(`Ingested ${String(targetFiles.length)} file(s): 0 saved, ${String(targetFiles.length)} failed.`);
    return 1;
  } finally {
    catalog.close();
  }

  ctx.writeOut(`Ingested ${String(targetFiles.length)} file(s): ${String(validOutcomes.length)} saved, 0 failed.`);
  return 0;
}
