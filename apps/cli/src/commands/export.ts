import { exportCatalogSiteAssets } from "@golfsim/build";
import type { CliContext } from "../types.js";

/**
 * `pnpm wiki export`：从 SQLite 主库（缺库时自动回退种子）导出 apps/site/src/data/catalog.json 与压缩 WebP 图。
 */
export async function runExportCommand(ctx: CliContext): Promise<number> {
  const result = await exportCatalogSiteAssets({
    projectRoot: ctx.projectRoot,
    dbPath: ctx.dbPath,
    seedBundlePath: ctx.seedBundlePath,
    contentDir: ctx.contentDir,
    outCatalogJsonPath: ctx.outCatalogJsonPath,
    outImagesDir: ctx.outImagesDir,
  });

  const sourceLabel = result.usedSeedFallback ? "seed-bundle fallback" : ctx.dbPath;
  ctx.writeOut(
    `Exported ${String(result.bundle.products.length)} product(s) and ${String(result.exportedImagesCount)} WebP image(s) from ${sourceLabel} -> ${result.catalogJsonPath}`,
  );
  return 0;
}
