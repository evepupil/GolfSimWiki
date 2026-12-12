import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { CatalogBundle } from "@golfsim/catalog";
import { exportCatalogSiteAssets, generateOpenDataAndSeoFiles, verifyStaticExportDir } from "@golfsim/build";
import type { CliContext, ParsedCliArgs } from "../types.js";

/**
 * `pnpm wiki postbuild`：在 apps/site/out 生成全套 GEO/SEO 开放数据文件并运行产物死链与配额门禁。
 */
export async function runPostbuildCommand(ctx: CliContext, args: ParsedCliArgs): Promise<number> {
  let bundle: CatalogBundle;
  if (existsSync(ctx.outCatalogJsonPath)) {
    const raw = await readFile(ctx.outCatalogJsonPath, "utf8");
    bundle = JSON.parse(raw.replace(/^\uFEFF/, "")) as CatalogBundle;
  } else {
    const exported = await exportCatalogSiteAssets({
      projectRoot: ctx.projectRoot,
      dbPath: ctx.dbPath,
      seedBundlePath: ctx.seedBundlePath,
      contentDir: ctx.contentDir,
      outCatalogJsonPath: ctx.outCatalogJsonPath,
      outImagesDir: ctx.outImagesDir,
    });
    bundle = exported.bundle;
  }

  const rawIndexNowKey = ctx.env["INDEXNOW_KEY"]?.trim();
  const openData = await generateOpenDataAndSeoFiles({
    bundle,
    siteUrl: ctx.siteUrl,
    outDir: ctx.siteOutDir,
    previewMode: args.preview,
    indexNowKey: rawIndexNowKey !== undefined && rawIndexNowKey.length > 0 ? rawIndexNowKey : undefined,
  });

  ctx.writeOut(
    `Generated ${String(openData.writtenFiles.length)} GEO/SEO open-data file(s) (${String(openData.sitemapUrlsCount)} sitemap URLs) in ${openData.outDir}`,
  );

  const report = await verifyStaticExportDir(ctx.siteOutDir, { siteUrl: ctx.siteUrl });
  ctx.writeOut(
    `Static export audit: files=${String(report.totalFiles)}, html=${String(report.htmlFilesCount)}, internalLinks=${String(report.checkedInternalLinks)}, brokenLinks=${String(report.brokenLinks.length)}, errors=${String(report.errors.length)}`,
  );

  if (report.contentQuality !== undefined) {
    const similarity = Object.entries(report.contentQuality.maxSimilarityByTemplate)
      .map(([template, value]) => `${template}=${String(value)}`)
      .join(", ");
    ctx.writeOut(
      `Content quality: ${String(report.contentQuality.checkedPages)} templated page(s); max same-template similarity ${similarity.length > 0 ? similarity : "n/a"}`,
    );
  }

  for (const warn of report.warnings) {
    ctx.writeOut(`  WARN [${warn.code}] ${warn.filePath}: ${warn.message}`);
  }

  if (!report.ok) {
    for (const err of report.errors) {
      ctx.writeErr(`  ERROR [${err.code}] ${err.filePath}: ${err.message}`);
    }
    return 1;
  }

  return 0;
}
