import { existsSync } from "node:fs";
import { createTimestampedBackupPath, openCatalogDatabase } from "@golfsim/storage";
import type { CliContext, ParsedCliArgs } from "../types.js";

/**
 * `pnpm wiki remove --slug <slug>`：先自动备份主库到 workspace-data/backups/，再移除指定型号。
 */
export async function runRemoveCommand(ctx: CliContext, args: ParsedCliArgs): Promise<number> {
  if (args.slugs.length === 0) {
    ctx.writeErr("remove requires at least one --slug <slug>");
    return 1;
  }
  if (!existsSync(ctx.dbPath)) {
    ctx.writeErr(`Catalog database does not exist: ${ctx.dbPath}`);
    return 1;
  }

  const catalog = openCatalogDatabase(ctx.dbPath);
  try {
    const backupDest = createTimestampedBackupPath(ctx.backupDir, "pre-remove");
    const savedBackup = await catalog.backup(backupDest);
    ctx.writeOut(`Pre-remove backup created: ${savedBackup}`);

    let missingCount = 0;
    for (const slug of args.slugs) {
      const removed = catalog.removeProduct(slug);
      if (removed) {
        ctx.writeOut(`Removed product: ${slug}`);
      } else {
        missingCount += 1;
        ctx.writeErr(`Product not found in catalog: ${slug}`);
      }
    }

    return missingCount > 0 ? 1 : 0;
  } finally {
    catalog.close();
  }
}
