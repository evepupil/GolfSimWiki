import { existsSync } from "node:fs";
import { openCatalogDatabase } from "@golfsim/storage";
import type { CliContext } from "../types.js";
import { validateSubmissionFile } from "../validation.js";

/**
 * `pnpm wiki seed`：读取 content/seed/seed-bundle.json 并在单个原子事务内导入品牌、产品（含原图）与兼容规则。
 */
export async function runSeedCommand(ctx: CliContext): Promise<number> {
  if (!existsSync(ctx.seedBundlePath)) {
    ctx.writeErr(`Seed bundle not found: ${ctx.seedBundlePath}`);
    return 1;
  }

  const outcome = await validateSubmissionFile(ctx.seedBundlePath, { contentDir: ctx.contentDir });
  if (!outcome.ok || outcome.payload === undefined) {
    ctx.writeErr(`Seed bundle validation failed (${ctx.seedBundlePath}):`);
    for (const err of outcome.errors) {
      ctx.writeErr(`  - ${err}`);
    }
    return 1;
  }

  const payload = outcome.payload;
  const catalog = openCatalogDatabase(ctx.dbPath);
  try {
    catalog.transaction(() => {
      const knownBrandSlugs = new Set<string>();
      for (const brand of payload.brands) {
        catalog.upsertBrand(brand);
        knownBrandSlugs.add(brand.slug);
      }

      for (const entry of payload.products) {
        if (entry.impliedBrand !== undefined && !knownBrandSlugs.has(entry.impliedBrand.slug)) {
          catalog.upsertBrand(entry.impliedBrand);
          knownBrandSlugs.add(entry.impliedBrand.slug);
        } else if (!knownBrandSlugs.has(entry.product.brandSlug)) {
          const existingBrand = catalog.sqlite
            .prepare("SELECT 1 FROM brands WHERE slug = ?")
            .get(entry.product.brandSlug) as { readonly 1: number } | undefined;
          if (existingBrand === undefined) {
            let fallbackOrigin = "https://golfsimwiki.com";
            if (entry.product.msrpSource !== null) {
              try {
                fallbackOrigin = new URL(entry.product.msrpSource.url).origin;
              } catch {
                fallbackOrigin = "https://golfsimwiki.com";
              }
            }
            catalog.upsertBrand({
              slug: entry.product.brandSlug,
              name: entry.product.brandName,
              websiteUrl: fallbackOrigin,
            });
          }
          knownBrandSlugs.add(entry.product.brandSlug);
        }
        catalog.upsertProduct(entry.product, entry.imageBlobs);
      }

      for (const compat of payload.softwareCompatibility) {
        catalog.upsertSoftwareCompatibility(compat);
      }
    });

    ctx.writeOut(
      `Seeded ${ctx.dbPath}: ${String(payload.brands.length)} brands, ${String(payload.products.length)} products, ${String(payload.softwareCompatibility.length)} software compatibility rules.`,
    );
    return 0;
  } finally {
    catalog.close();
  }
}
