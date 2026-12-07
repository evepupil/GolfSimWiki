import { randomUUID } from "node:crypto";
import { mkdir, rename, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";
import { verifyDatabaseIntegrity, type SqliteDatabase } from "./migrations.js";

function pathsReferToSameLocation(left: string, right: string): boolean {
  const normalizedLeft = resolve(left);
  const normalizedRight = resolve(right);
  if (process.platform === "win32") {
    return normalizedLeft.toLowerCase() === normalizedRight.toLowerCase();
  }
  return normalizedLeft === normalizedRight;
}

/**
 * 生成带时间戳与短随机串的备份文件路径。
 */
export function createTimestampedBackupPath(backupDirectory: string, prefix = "catalog"): string {
  const isoCompact = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  const shortId = randomUUID().slice(0, 8);
  return resolve(backupDirectory, `${prefix}-${isoCompact}-${shortId}.sqlite`);
}

/**
 * 使用 better-sqlite3 在线备份接口安全导出一致性备份并执行完整性校验。
 */
export async function backupCatalogDatabase(
  db: SqliteDatabase,
  destPath: string,
  sourceDbPath?: string,
): Promise<string> {
  if (destPath.trim().length === 0) {
    throw new Error("Backup destination path must not be empty");
  }

  const resolvedDest = resolve(destPath);
  if (
    sourceDbPath !== undefined &&
    sourceDbPath !== ":memory:" &&
    pathsReferToSameLocation(sourceDbPath, resolvedDest)
  ) {
    throw new Error("Backup destination must not overwrite the active database file");
  }

  const parentDir = dirname(resolvedDest);
  await mkdir(parentDir, { recursive: true });

  const tempPath = join(parentDir, `.${basename(resolvedDest)}.${randomUUID()}.tmp`);
  try {
    await db.backup(tempPath);

    const verificationDb = new Database(tempPath, { readonly: true, fileMustExist: true });
    try {
      verifyDatabaseIntegrity(verificationDb);
    } finally {
      verificationDb.close();
    }

    await rm(resolvedDest, { force: true });
    await rename(tempPath, resolvedDest);
    return resolvedDest;
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}
