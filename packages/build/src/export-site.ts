import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import sharp from "sharp";
import { CATEGORY_IDS, buildProductSummaryFact } from "@golfsim/catalog";
import type {
  BrandRecord,
  CatalogBundle,
  CatalogProduct,
  CategoryDefinition,
  CategoryId,
  CuratedVsPair,
  GuideTopic,
  ProductImageMeta,
  RetailerConfig,
  SoftwareCompatibilityRule,
  SpaceRequirementPage,
  TopicHub,
} from "@golfsim/catalog";
import { openCatalogDatabase, type SeedCatalogInput, type StoredImageBlobRow } from "@golfsim/storage";

export interface ExportSiteAssetsOptions {
  readonly projectRoot?: string;
  readonly dbPath?: string;
  readonly seedBundlePath?: string;
  readonly contentDir?: string;
  readonly outCatalogJsonPath?: string;
  readonly outImagesDir?: string;
  readonly imagePublicPrefix?: string;
  readonly generatedAt?: string;
  readonly maxImageDimension?: number;
  readonly webpQuality?: number;
}

export interface ExportSiteAssetsResult {
  readonly bundle: CatalogBundle;
  readonly catalogJsonPath: string;
  readonly exportedImagesCount: number;
  readonly removedStaleImagesCount: number;
  readonly usedSeedFallback: boolean;
}

interface RawSeedBundleFile extends SeedCatalogInput {
  readonly categories?: readonly CategoryDefinition[];
  readonly retailers?: readonly RetailerConfig[];
  readonly curatedVsPairs?: readonly CuratedVsPair[];
  readonly guides?: readonly GuideTopic[];
  readonly hubs?: readonly TopicHub[];
  readonly spaceRequirementPages?: readonly SpaceRequirementPage[];
}

const DEFAULT_MAX_IMAGE_DIMENSION = 960;
const DEFAULT_WEBP_QUALITY = 82;

/**
 * 从 startDir 向上查找包含 pnpm-workspace.yaml 的仓库根目录；
 * 若直到磁盘根均未找到（如 os.tmpdir() 单测隔离目录），回退至解析后的 startDir。
 */
export function findWorkspaceRoot(startDir: string): string {
  const resolvedStart = resolve(startDir);
  let current = resolvedStart;
  for (;;) {
    if (existsSync(join(current, "pnpm-workspace.yaml"))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      return resolvedStart;
    }
    current = parent;
  }
}

async function readJsonIfPresent(filePath: string): Promise<unknown> {
  if (!existsSync(filePath)) {
    return undefined;
  }
  const text = await readFile(filePath, "utf8");
  return JSON.parse(text.replace(/^\uFEFF/, "")) as unknown;
}

function unwrapArrayConfig<T>(raw: unknown, wrapperKeys: readonly string[], fallback: readonly T[] = []): readonly T[] {
  if (raw === undefined || raw === null) {
    return fallback;
  }
  if (Array.isArray(raw)) {
    return raw as readonly T[];
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    for (const key of wrapperKeys) {
      const candidate = obj[key];
      if (Array.isArray(candidate)) {
        return candidate as readonly T[];
      }
    }
  }
  return fallback;
}

async function loadCategoryDefinitions(
  contentDir: string,
  fallback?: readonly CategoryDefinition[],
): Promise<readonly CategoryDefinition[]> {
  const categoriesDir = join(contentDir, "categories");
  if (!existsSync(categoriesDir)) {
    return fallback ?? [];
  }

  const entries = await readdir(categoriesDir, { withFileTypes: true });
  const jsonFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  if (jsonFiles.length === 0) {
    return fallback ?? [];
  }

  const loaded: CategoryDefinition[] = [];
  for (const fileName of jsonFiles) {
    const parsed = await readJsonIfPresent(join(categoriesDir, fileName));
    if (parsed !== undefined && typeof parsed === "object" && parsed !== null && "id" in parsed) {
      loaded.push(parsed as CategoryDefinition);
    }
  }

  const orderIndex = (id: CategoryId): number => {
    const idx = CATEGORY_IDS.indexOf(id);
    return idx === -1 ? CATEGORY_IDS.length : idx;
  };

  return loaded.sort((a, b) => orderIndex(a.id) - orderIndex(b.id));
}

async function loadSnapshotAndBlobs(
  dbPath: string,
  seedBundlePath: string,
): Promise<{
  readonly brands: readonly BrandRecord[];
  readonly products: readonly CatalogProduct[];
  readonly softwareCompatibility: readonly SoftwareCompatibilityRule[];
  readonly blobsBySha256: ReadonlyMap<string, StoredImageBlobRow>;
  readonly seedFallbackData: RawSeedBundleFile | undefined;
  readonly usedSeedFallback: boolean;
}> {
  if (existsSync(dbPath)) {
    const catalog = openCatalogDatabase(dbPath, { readonly: true });
    try {
      // 在同一个只读事务快照内读取产品关系数据与全部二进制原图，确保引用完全一致
      const { snapshot, blobs } = catalog.transaction(() => ({
        snapshot: catalog.readFullCatalogSnapshot(),
        blobs: catalog.readAllImageBlobs(),
      }));
      return {
        brands: snapshot.brands,
        products: snapshot.products,
        softwareCompatibility: snapshot.softwareCompatibility,
        blobsBySha256: new Map(blobs.map((blob) => [blob.sha256, blob])),
        seedFallbackData: undefined,
        usedSeedFallback: false,
      };
    } finally {
      catalog.close();
    }
  }

  if (existsSync(seedBundlePath)) {
    const rawSeed = (await readJsonIfPresent(seedBundlePath)) as RawSeedBundleFile | undefined;
    if (rawSeed === undefined || typeof rawSeed !== "object") {
      throw new Error(`Invalid seed bundle JSON at ${seedBundlePath}`);
    }
    const memCatalog = openCatalogDatabase(":memory:");
    try {
      const { snapshot, blobs } = memCatalog.transaction(() => {
        memCatalog.importSeedBundle(rawSeed);
        return {
          snapshot: memCatalog.readFullCatalogSnapshot(),
          blobs: memCatalog.readAllImageBlobs(),
        };
      });
      return {
        brands: snapshot.brands,
        products: snapshot.products,
        softwareCompatibility: snapshot.softwareCompatibility,
        blobsBySha256: new Map(blobs.map((blob) => [blob.sha256, blob])),
        seedFallbackData: rawSeed,
        usedSeedFallback: true,
      };
    } finally {
      memCatalog.close();
    }
  }

  throw new Error(
    `Neither SQLite catalog (${dbPath}) nor seed bundle (${seedBundlePath}) exists. Run "pnpm wiki seed" or provide a seed bundle.`,
  );
}

async function cleanupOrphanWebpImages(outImagesDir: string, activeSha256Set: ReadonlySet<string>): Promise<number> {
  if (!existsSync(outImagesDir)) {
    return 0;
  }
  const activeFileNames = new Set([...activeSha256Set].map((sha) => `${sha.toLowerCase()}.webp`));
  const entries = await readdir(outImagesDir, { withFileTypes: true });
  let removed = 0;

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".webp")) {
      continue;
    }
    if (!activeFileNames.has(entry.name.toLowerCase())) {
      await rm(join(outImagesDir, entry.name), { force: true });
      removed += 1;
    }
  }

  return removed;
}

/**
 * 从本机 SQLite 主库（缺库时自动回退 content/seed/seed-bundle.json）一致性导出
 * 压缩后的 WebP 静态产品图（顺带清理孤立旧 .webp 图）与前端只读的 apps/site/src/data/catalog.json。
 */
export async function exportCatalogSiteAssets(options?: ExportSiteAssetsOptions): Promise<ExportSiteAssetsResult> {
  const invocationCwd = resolve(process.cwd());
  const projectRoot =
    options?.projectRoot !== undefined ? resolve(options.projectRoot) : findWorkspaceRoot(invocationCwd);
  const explicitBaseDir = options?.projectRoot !== undefined ? projectRoot : invocationCwd;

  const dbPath =
    options?.dbPath !== undefined
      ? resolve(explicitBaseDir, options.dbPath)
      : resolve(projectRoot, "workspace-data/catalog.sqlite");
  const seedBundlePath =
    options?.seedBundlePath !== undefined
      ? resolve(explicitBaseDir, options.seedBundlePath)
      : resolve(projectRoot, "content/seed/seed-bundle.json");
  const contentDir =
    options?.contentDir !== undefined ? resolve(explicitBaseDir, options.contentDir) : resolve(projectRoot, "content");
  const outCatalogJsonPath =
    options?.outCatalogJsonPath !== undefined
      ? resolve(explicitBaseDir, options.outCatalogJsonPath)
      : resolve(projectRoot, "apps/site/src/data/catalog.json");
  const outImagesDir =
    options?.outImagesDir !== undefined
      ? resolve(explicitBaseDir, options.outImagesDir)
      : resolve(projectRoot, "apps/site/public/catalog-images");

  const imagePublicPrefix = (options?.imagePublicPrefix ?? "/catalog-images").replace(/\/+$/, "");
  const maxImageDimension = options?.maxImageDimension ?? DEFAULT_MAX_IMAGE_DIMENSION;
  const webpQuality = options?.webpQuality ?? DEFAULT_WEBP_QUALITY;

  const { brands, products, softwareCompatibility, blobsBySha256, seedFallbackData, usedSeedFallback } =
    await loadSnapshotAndBlobs(dbPath, seedBundlePath);

  const categories = await loadCategoryDefinitions(contentDir, seedFallbackData?.categories);
  const categoryById = new Map<CategoryId, CategoryDefinition>(categories.map((cat) => [cat.id, cat]));

  const retailers = unwrapArrayConfig(
    await readJsonIfPresent(join(contentDir, "retailers.json")),
    ["retailers"],
    seedFallbackData?.retailers ?? [],
  );
  const curatedVsPairs = unwrapArrayConfig(
    await readJsonIfPresent(join(contentDir, "curated-vs.json")),
    ["curatedVsPairs", "pairs"],
    seedFallbackData?.curatedVsPairs ?? [],
  );
  const guides = unwrapArrayConfig(
    await readJsonIfPresent(join(contentDir, "guides.json")),
    ["guides"],
    seedFallbackData?.guides ?? [],
  );
  const hubs = unwrapArrayConfig(
    await readJsonIfPresent(join(contentDir, "hubs.json")),
    ["hubs"],
    seedFallbackData?.hubs ?? [],
  );
  // Only keep space pages whose launch monitor is actually exported, so no page renders for a missing model.
  const exportedSlugs = new Set(products.map((product) => product.slug));
  const spaceRequirementPages = unwrapArrayConfig<SpaceRequirementPage>(
    await readJsonIfPresent(join(contentDir, "space-pages.json")),
    ["spaceRequirementPages", "pages"],
    seedFallbackData?.spaceRequirementPages ?? [],
  ).filter((page) => exportedSlugs.has(page.productSlug));

  // 只导出确实被当前导出产品引用到的原图，并清理孤立旧 .webp（不动非 .webp 文件）
  const referencedImageHashes = new Set<string>();
  for (const product of products) {
    for (const img of product.images) {
      if (blobsBySha256.has(img.sha256)) {
        referencedImageHashes.add(img.sha256);
      }
    }
  }

  const removedStaleImagesCount = await cleanupOrphanWebpImages(outImagesDir, referencedImageHashes);

  const exportedImageMetaByHash = new Map<string, { readonly width: number; readonly height: number }>();

  if (referencedImageHashes.size > 0) {
    await mkdir(outImagesDir, { recursive: true });
  }

  for (const sha256 of referencedImageHashes) {
    const blob = blobsBySha256.get(sha256);
    if (blob === undefined) {
      continue;
    }
    const destWebpPath = join(outImagesDir, `${sha256}.webp`);
    const { data, info } = await sharp(blob.bytes)
      .resize(maxImageDimension, maxImageDimension, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: webpQuality })
      .toBuffer({ resolveWithObject: true });

    await writeFile(destWebpPath, data);

    exportedImageMetaByHash.set(sha256, {
      width: info.width,
      height: info.height,
    });
  }

  const exportedProducts: CatalogProduct[] = products.map((product) => {
    const resolvedImages: ProductImageMeta[] = [];
    for (const img of product.images) {
      const exportedDim = exportedImageMetaByHash.get(img.sha256);
      if (exportedDim !== undefined) {
        resolvedImages.push({
          sha256: img.sha256,
          publicPath: `${imagePublicPrefix}/${img.sha256}.webp`,
          width: exportedDim.width,
          height: exportedDim.height,
          alt: img.alt,
          sourceUrl: img.sourceUrl,
        });
      }
    }

    const productWithImages: CatalogProduct = {
      ...product,
      images: resolvedImages,
    };

    const hasManualSummary =
      productWithImages.summaryFact !== undefined && productWithImages.summaryFact.trim().length > 0;
    const categoryDef = categoryById.get(productWithImages.category);
    const computedSummary =
      !hasManualSummary && categoryDef !== undefined
        ? buildProductSummaryFact(productWithImages, categoryDef, softwareCompatibility)
        : productWithImages.summaryFact;

    return {
      ...productWithImages,
      ...(computedSummary !== undefined ? { summaryFact: computedSummary } : {}),
    };
  });

  const bundle: CatalogBundle = {
    generatedAt: options?.generatedAt ?? new Date().toISOString(),
    brands,
    categories,
    products: exportedProducts,
    softwareCompatibility,
    retailers,
    curatedVsPairs,
    guides,
    hubs,
    spaceRequirementPages,
  };

  await mkdir(dirname(outCatalogJsonPath), { recursive: true });
  await writeFile(outCatalogJsonPath, `${JSON.stringify(bundle, null, 2)}\n`, "utf8");

  return {
    bundle,
    catalogJsonPath: outCatalogJsonPath,
    exportedImagesCount: exportedImageMetaByHash.size,
    removedStaleImagesCount,
    usedSeedFallback,
  };
}
