import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import sharp from "sharp";
import type { Metadata } from "sharp";
import type { SqliteDatabase } from "./migrations.js";

export type SupportedRasterMimeType = "image/jpeg" | "image/png" | "image/webp" | "image/avif";

export interface InspectedImageBlob {
  readonly sha256: string;
  readonly bytes: Buffer;
  readonly mimeType: SupportedRasterMimeType;
  readonly width: number;
  readonly height: number;
}

export interface ProductImageUpload {
  readonly sha256: string;
  readonly bytes: Uint8Array;
  readonly mimeType: SupportedRasterMimeType;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly sourceUrl: string;
  readonly publicPath?: string;
}

export interface StoredImageBlobRow {
  readonly sha256: string;
  readonly bytes: Buffer;
  readonly mimeType: SupportedRasterMimeType;
  readonly width: number;
  readonly height: number;
}

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;
export const SHA256_LOWER_HEX_REGEX = /^[0-9a-f]{64}$/;

function normalizePathForComparison(filePath: string): string {
  const resolved = resolve(filePath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function pathIsWithin(baseDirectory: string, targetPath: string): boolean {
  const normalizedBase = normalizePathForComparison(baseDirectory);
  const normalizedTarget = normalizePathForComparison(targetPath);
  const rel = relative(normalizedBase, normalizedTarget);
  if (rel === "") {
    return true;
  }
  if (isAbsolute(rel)) {
    return false;
  }
  return rel !== ".." && !rel.startsWith(`..${sep}`);
}

function detectRasterMimeType(metadata: Metadata): SupportedRasterMimeType {
  if (metadata.format === "jpeg") {
    return "image/jpeg";
  }
  if (metadata.format === "png") {
    return "image/png";
  }
  if (metadata.format === "webp") {
    return "image/webp";
  }
  if (metadata.mediaType === "image/avif" || (metadata.format === "heif" && metadata.compression === "av1")) {
    return "image/avif";
  }
  throw new Error("Image must be a valid JPEG, PNG, WebP, or AVIF raster image");
}

/**
 * 计算原始图片二进制的 SHA-256 十六进制摘要。
 */
export function computeImageSha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * 使用 Sharp 解码校验图片二进制并读取真实像素宽高与 SHA-256。
 */
export async function inspectImageBuffer(inputBytes: Uint8Array): Promise<InspectedImageBlob> {
  if (inputBytes.byteLength === 0) {
    throw new Error("Image buffer must not be empty");
  }
  if (inputBytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error("Image exceeds the 20 MiB maximum file size");
  }

  const buffer = Buffer.from(inputBytes);
  const sharpOptions = {
    failOn: "error" as const,
    limitInputPixels: MAX_IMAGE_PIXELS,
    animated: true,
  };

  const metadata = await sharp(buffer, sharpOptions).metadata();
  const mimeType = detectRasterMimeType(metadata);
  const width = metadata.width;
  const height = metadata.height;
  const pages = metadata.pages ?? 1;
  const pageHeight = metadata.pageHeight ?? height;
  const totalPixels = width * pageHeight * pages;

  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isSafeInteger(totalPixels) ||
    totalPixels <= 0 ||
    totalPixels > MAX_IMAGE_PIXELS
  ) {
    throw new Error("Image has invalid or excessive pixel dimensions");
  }

  // 强制执行完整像素解码以拦截损坏图片
  await sharp(buffer, sharpOptions).raw().toBuffer();

  return {
    sha256: computeImageSha256(buffer),
    bytes: buffer,
    mimeType,
    width,
    height,
  };
}

/**
 * 从本机文件读取图片并校验尺寸与哈希；当传入 baseDirectory 时（无论相对或绝对路径）
 * 强制将目标真实路径限制在 baseDirectory 沙箱内部。
 */
export async function inspectImageFile(filePath: string, baseDirectory?: string): Promise<InspectedImageBlob> {
  let resolvedPath: string;
  if (baseDirectory !== undefined) {
    const canonicalBase = await realpath(baseDirectory);
    const candidatePath = isAbsolute(filePath) ? resolve(filePath) : resolve(canonicalBase, filePath);
    if (!pathIsWithin(canonicalBase, candidatePath)) {
      throw new Error(`Image path escapes base directory: ${filePath}`);
    }
    const canonicalTarget = await realpath(candidatePath);
    if (!pathIsWithin(canonicalBase, canonicalTarget)) {
      throw new Error(`Image realpath escapes base directory: ${filePath}`);
    }
    resolvedPath = canonicalTarget;
  } else {
    resolvedPath = await realpath(resolve(filePath));
  }

  const fileStat = await stat(resolvedPath);
  if (!fileStat.isFile()) {
    throw new Error(`Image path is not a regular file: ${filePath}`);
  }
  if (fileStat.size > MAX_IMAGE_BYTES) {
    throw new Error(`Image file exceeds 20 MiB limit: ${filePath}`);
  }

  const bytes = await readFile(resolvedPath);
  return inspectImageBuffer(bytes);
}

/**
 * 将原图二进制按 SHA-256 幂等去重写入主库，强制校验小写十六进制摘要与字节哈希一致。
 */
export function upsertImageBlobRow(
  db: SqliteDatabase,
  blob: Omit<StoredImageBlobRow, "bytes"> & { readonly bytes: Uint8Array },
): void {
  if (!SHA256_LOWER_HEX_REGEX.test(blob.sha256)) {
    throw new Error(`Image sha256 must match /^[0-9a-f]{64}$/ (received: ${blob.sha256})`);
  }
  const computedSha256 = computeImageSha256(blob.bytes);
  if (computedSha256 !== blob.sha256) {
    throw new Error(`Image sha256 mismatch: expected ${blob.sha256}, computed ${computedSha256}`);
  }
  db.prepare(
    `INSERT INTO image_blobs (sha256, bytes, mime_type, width, height)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(sha256) DO NOTHING`,
  ).run(blob.sha256, Buffer.from(blob.bytes), blob.mimeType, blob.width, blob.height);
}

interface RawImageBlobSqlRow {
  readonly sha256: string;
  readonly bytes: Buffer;
  readonly mime_type: SupportedRasterMimeType;
  readonly width: number;
  readonly height: number;
}

/**
 * 按 SHA-256 读取单张原图二进制。
 */
export function readImageBlobRow(db: SqliteDatabase, sha256: string): StoredImageBlobRow | undefined {
  const row = db
    .prepare("SELECT sha256, bytes, mime_type, width, height FROM image_blobs WHERE sha256 = ?")
    .get(sha256) as RawImageBlobSqlRow | undefined;
  if (row === undefined) {
    return undefined;
  }
  return {
    sha256: row.sha256,
    bytes: row.bytes,
    mimeType: row.mime_type,
    width: row.width,
    height: row.height,
  };
}

/**
 * 读取主库中所有被引用的去重原图二进制。
 */
export function readAllImageBlobRows(db: SqliteDatabase): StoredImageBlobRow[] {
  const rows = db
    .prepare("SELECT sha256, bytes, mime_type, width, height FROM image_blobs ORDER BY sha256")
    .all() as RawImageBlobSqlRow[];
  return rows.map((row) => ({
    sha256: row.sha256,
    bytes: row.bytes,
    mimeType: row.mime_type,
    width: row.width,
    height: row.height,
  }));
}
