import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createTimestampedBackupPath, openCatalogDatabase } from "@golfsim/storage";
import type { CliContext, ParsedCliArgs } from "../types.js";

/**
 * `pnpm wiki backup [--out <file>]`：在线安全备份主库到 workspace-data/backups/。
 */
export async function runBackupCommand(ctx: CliContext, args: ParsedCliArgs): Promise<number> {
  if (!existsSync(ctx.dbPath)) {
    ctx.writeErr(`Catalog database does not exist yet: ${ctx.dbPath}`);
    return 1;
  }

  const destPath = args.out !== undefined ? resolve(ctx.cwd, args.out) : createTimestampedBackupPath(ctx.backupDir);

  const catalog = openCatalogDatabase(ctx.dbPath, { readonly: true });
  try {
    const savedPath = await catalog.backup(destPath);
    ctx.writeOut(`Backup written to: ${savedPath}`);
    return 0;
  } finally {
    catalog.close();
  }
}
