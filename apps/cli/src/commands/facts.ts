import { existsSync } from "node:fs";
import { relative } from "node:path";
import { openCatalogDatabase } from "@golfsim/storage";
import type { CliContext, ParsedCliArgs } from "../types.js";
import { collectInputJsonFiles, parseAndValidateFactsFile } from "../validation.js";

/**
 * `pnpm wiki facts --file <json> [--dry-run] [--replace]`：增量补齐已入库型号带出处的参数。
 */
export async function runFactsCommand(ctx: CliContext, args: ParsedCliArgs): Promise<number> {
  if (args.files.length === 0 && args.dirs.length === 0) {
    ctx.writeErr("facts requires --file <json> (or --dir <dir>)");
    return 1;
  }
  if (!existsSync(ctx.dbPath)) {
    ctx.writeErr(`Catalog database does not exist: ${ctx.dbPath}`);
    return 1;
  }

  const targetFiles = await collectInputJsonFiles(args.files, args.dirs, ctx.cwd);
  if (targetFiles.length === 0) {
    ctx.writeErr("No facts .json files found.");
    return 1;
  }

  let hasErrors = false;
  const catalog = openCatalogDatabase(ctx.dbPath, { readonly: args.dryRun });
  try {
    const snapshot = catalog.readFullCatalogSnapshot();
    const existingProductsBySlug = new Map(snapshot.products.map((p) => [p.slug, p]));

    for (const filePath of targetFiles) {
      const rel = relative(ctx.projectRoot, filePath) || filePath;
      try {
        const patches = await parseAndValidateFactsFile(filePath, {
          contentDir: ctx.contentDir,
          existingProductsBySlug,
        });
        const results = catalog.applyIncrementalFacts(patches, {
          dryRun: args.dryRun,
          replace: args.replace,
        });

        const prefix = args.dryRun ? "DRY-RUN" : "APPLIED";
        for (const res of results) {
          if (res.error !== undefined) {
            hasErrors = true;
            ctx.writeErr(`FAIL  ${rel} [${res.slug}]: ${res.error}`);
          } else {
            ctx.writeOut(
              `${prefix}  ${rel} [${res.slug}]: added=${String(res.added.length)}, replaced=${String(res.replaced.length)}, skipped=${String(res.skipped.length)}`,
            );
          }
        }
      } catch (error) {
        hasErrors = true;
        const msg = error instanceof Error ? error.message : String(error);
        ctx.writeErr(`FAIL  ${rel}: ${msg}`);
      }
    }
  } finally {
    catalog.close();
  }

  return hasErrors ? 1 : 0;
}
