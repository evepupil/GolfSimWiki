import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
  exportCatalogSiteAssets,
  fetchSitemapEntries,
  generateOpenDataAndSeoFiles,
  isValidIndexNowKey,
  selectChangedSitemapUrls,
  submitIndexNowUrls,
  verifyStaticExportDir,
  type SitemapEntry,
} from "@golfsim/build";
import { openCatalogDatabase } from "@golfsim/storage";
import type { CliContext, ParsedCliArgs } from "../types.js";

const require = createRequire(import.meta.url);
const WORKERS_COMPATIBILITY_DATE = "2026-09-30";
const DEFAULT_WORKERS_SUBDOMAIN = "yeton92479";
const DEFAULT_CONTACT_FROM_EMAIL = "noreply@golfsimwiki.com";
const DEFAULT_CONTACT_TO_EMAIL = "yeton92479@gmail.com";

export interface BuildDeployWranglerConfigOptions {
  readonly workerName: string;
  readonly siteUrl: string;
  readonly siteOutDir: string;
  readonly workerMainPath?: string | undefined;
  readonly preview?: boolean | undefined;
  readonly workersSubdomain?: string | undefined;
  readonly contactFromEmail?: string | undefined;
  readonly contactToEmail?: string | undefined;
}

export interface WranglerDeployConfig {
  readonly name: string;
  readonly compatibility_date: string;
  readonly main?: string;
  readonly assets: {
    readonly directory: string;
    readonly binding?: string;
    readonly run_worker_first?: readonly string[];
    readonly not_found_handling: "404-page";
    readonly html_handling: "auto-trailing-slash";
  };
  readonly send_email?: readonly {
    readonly name: string;
    readonly destination_address: string;
  }[];
  readonly vars?: {
    readonly CONTACT_FROM_EMAIL: string;
    readonly CONTACT_TO_EMAIL: string;
    readonly TURNSTILE_HOSTNAMES: string;
  };
  readonly workers_dev: boolean;
  readonly preview_urls: boolean;
}

export function buildTurnstileAllowedHostnames(options: {
  readonly siteUrl: string;
  readonly workerName: string;
  readonly workersSubdomain: string;
  readonly preview: boolean;
}): string {
  const hostnames = new Set<string>();
  try {
    const parsedHost = new URL(options.siteUrl).hostname.toLowerCase();
    if (parsedHost !== "" && parsedHost !== "localhost" && parsedHost !== "127.0.0.1") {
      hostnames.add(parsedHost);
      if (!parsedHost.startsWith("www.")) {
        hostnames.add(`www.${parsedHost}`);
      }
    }
  } catch {
    // Ignore invalid URL and retain worker hostnames below
  }

  hostnames.add(`${options.workerName}.${options.workersSubdomain}.workers.dev`);
  if (options.preview) {
    hostnames.add(`preview-${options.workerName}.${options.workersSubdomain}.workers.dev`);
  }
  return [...hostnames].join(",");
}

export function buildDeployWranglerConfig(options: BuildDeployWranglerConfigOptions): WranglerDeployConfig {
  const workersSubdomain = options.workersSubdomain ?? DEFAULT_WORKERS_SUBDOMAIN;
  const contactFromEmail = options.contactFromEmail ?? DEFAULT_CONTACT_FROM_EMAIL;
  const contactToEmail = options.contactToEmail ?? DEFAULT_CONTACT_TO_EMAIL;
  const preview = options.preview === true;

  if (options.workerMainPath === undefined || !existsSync(options.workerMainPath)) {
    return {
      name: options.workerName,
      compatibility_date: WORKERS_COMPATIBILITY_DATE,
      assets: {
        directory: options.siteOutDir,
        not_found_handling: "404-page",
        html_handling: "auto-trailing-slash",
      },
      workers_dev: true,
      preview_urls: true,
    };
  }

  return {
    name: options.workerName,
    compatibility_date: WORKERS_COMPATIBILITY_DATE,
    main: options.workerMainPath,
    assets: {
      directory: options.siteOutDir,
      binding: "ASSETS",
      run_worker_first: ["/api/*"],
      not_found_handling: "404-page",
      html_handling: "auto-trailing-slash",
    },
    send_email: [
      {
        name: "EMAIL",
        destination_address: contactToEmail,
      },
    ],
    vars: {
      CONTACT_FROM_EMAIL: contactFromEmail,
      CONTACT_TO_EMAIL: contactToEmail,
      TURNSTILE_HOSTNAMES: buildTurnstileAllowedHostnames({
        siteUrl: options.siteUrl,
        workerName: options.workerName,
        workersSubdomain,
        preview,
      }),
    },
    workers_dev: true,
    preview_urls: true,
  };
}

function resolveWranglerBin(): string {
  const pkgJsonPath = require.resolve("wrangler/package.json");
  return join(dirname(pkgJsonPath), "bin", "wrangler.js");
}

function executeNextStaticBuild(projectRoot: string, projectEnv: Readonly<Record<string, string | undefined>>): void {
  const result = spawnSync("pnpm --filter @golfsim/site run build", {
    cwd: projectRoot,
    stdio: "inherit",
    shell: true,
    env: { ...projectEnv, WIKI_RELEASE: "1" },
  });
  if (result.status !== 0) {
    throw new Error(`Static site build failed with exit code ${String(result.status ?? 1)}`);
  }
}

/**
 * `pnpm wiki deploy [--dry-run] [--preview] [--confirm] [--indexnow-new-only]`：
 * 串联静态导出、站点构建、开放数据包生成与死链体积门禁体检。
 * 未传正式授权（`--confirm` 或环境变量 `GOLFSIM_ALLOW_DEPLOY=1`）时绝不擅自触发线上发布！
 */
export async function runDeployCommand(ctx: CliContext, args: ParsedCliArgs): Promise<number> {
  // 1. 导出最新 catalog.json 与压缩 WebP 图
  const exported = await exportCatalogSiteAssets({
    projectRoot: ctx.projectRoot,
    dbPath: ctx.dbPath,
    seedBundlePath: ctx.seedBundlePath,
    contentDir: ctx.contentDir,
    outCatalogJsonPath: ctx.outCatalogJsonPath,
    outImagesDir: ctx.outImagesDir,
  });
  ctx.writeOut(
    `[1/4] Exported ${String(exported.bundle.products.length)} products and ${String(exported.exportedImagesCount)} WebP images.`,
  );

  // 2. 扫描标价与订阅年费超期提醒（仅提醒，不阻断干跑）
  if (existsSync(ctx.dbPath)) {
    const catalog = openCatalogDatabase(ctx.dbPath, { readonly: true });
    try {
      const stale = catalog.findStalePriceRecords(ctx.nowIsoDate, args.days);
      if (stale.length > 0) {
        ctx.writeOut(
          `      Reminder: ${String(stale.length)} price/subscription record(s) are older than ${String(args.days)} days.`,
        );
      }
    } finally {
      catalog.close();
    }
  }

  // 3. 运行静态页面构建（若有自定义钩子或存在 apps/site/package.json）
  if (ctx.runSiteBuild !== undefined) {
    ctx.writeOut("[2/4] Running custom static site build hook...");
    await ctx.runSiteBuild(ctx.projectRoot);
  } else if (!args.skipBuild && existsSync(join(ctx.projectRoot, "apps", "site", "package.json"))) {
    ctx.writeOut("[2/4] Building static Next.js site (@golfsim/site)...");
    executeNextStaticBuild(ctx.projectRoot, ctx.env);
  } else {
    ctx.writeOut("[2/4] Skipping Next.js build step (using existing siteOutDir).");
  }

  // 4. 生成 GEO/SEO 开放数据包并执行产物死链与体积体检
  const rawIndexNowKey = ctx.env["INDEXNOW_KEY"]?.trim();
  const indexNowKey = rawIndexNowKey !== undefined && rawIndexNowKey !== "" ? rawIndexNowKey : undefined;
  const openData = await generateOpenDataAndSeoFiles({
    bundle: exported.bundle,
    siteUrl: ctx.siteUrl,
    outDir: ctx.siteOutDir,
    previewMode: args.preview,
    indexNowKey,
  });
  ctx.writeOut(
    `[3/4] Generated ${String(openData.writtenFiles.length)} open-data & SEO files (${String(openData.sitemapUrlsCount)} sitemap URLs).`,
  );

  const report = await verifyStaticExportDir(ctx.siteOutDir, { siteUrl: ctx.siteUrl });
  const maxMib = (report.maxFileBytesObserved / (1024 * 1024)).toFixed(2);
  ctx.writeOut(
    `[4/4] Audit Summary: ok=${String(report.ok)}, totalFiles=${String(report.totalFiles)} (<20000), htmlPages=${String(report.htmlFilesCount)}, internalLinks=${String(report.checkedInternalLinks)}, brokenLinks=${String(report.brokenLinks.length)}, largestFile=${maxMib} MiB (<25 MiB)`,
  );

  if (!report.ok) {
    ctx.writeErr("Deployment blocked by static export audit errors:");
    for (const err of report.errors) {
      ctx.writeErr(`  - [${err.code}] ${err.filePath}: ${err.message}`);
    }
    return 1;
  }

  const wranglerConfigPath = join(ctx.projectRoot, "artifacts", "deploy", "wrangler.json");
  await mkdir(dirname(wranglerConfigPath), { recursive: true });
  const workerMainPath = join(ctx.projectRoot, "apps", "worker", "src", "index.ts");
  const workerConfig = buildDeployWranglerConfig({
    workerName: ctx.workerName,
    siteUrl: ctx.siteUrl,
    siteOutDir: ctx.siteOutDir,
    workerMainPath,
    preview: args.preview,
    contactFromEmail: process.env["GOLFSIM_CONTACT_FROM_EMAIL"],
    contactToEmail: process.env["GOLFSIM_CONTACT_TO_EMAIL"],
  });
  await writeFile(wranglerConfigPath, `${JSON.stringify(workerConfig, null, 2)}\n`, "utf8");

  if (args.dryRun) {
    ctx.writeOut("Dry-run pre-flight check passed. No live upload performed (--dry-run).");
    return 0;
  }

  // 严守线上发布红线：未显式授权绝不擅自调 wrangler 上传
  const isAuthorized = args.confirm || ctx.allowLiveDeploy;
  if (!isAuthorized) {
    ctx.writeErr(
      "Refusing automatic live deployment without explicit human confirmation. Re-run with --dry-run for local audit, or pass --confirm (or GOLFSIM_ALLOW_DEPLOY=1) after user approval.",
    );
    return 1;
  }

  // 上传前先读线上旧 sitemap，发布后只向 IndexNow 推送新增或更新日期变化的网址
  const shouldNotifyIndexNow = !args.preview && isValidIndexNowKey(indexNowKey);
  const liveSitemap: SitemapEntry[] | null = shouldNotifyIndexNow
    ? await fetchSitemapEntries(`${ctx.siteUrl.replace(/\/+$/, "")}/sitemap.xml`)
    : null;

  const wranglerArgs = args.preview
    ? ["versions", "upload", "--config", wranglerConfigPath, "--preview-alias", "preview"]
    : ["deploy", "--config", wranglerConfigPath];

  ctx.writeOut(`Uploading to Cloudflare Workers (${args.preview ? "preview" : "production"}): ${ctx.workerName}...`);
  const uploadResult = spawnSync(process.execPath, [resolveWranglerBin(), ...wranglerArgs], {
    cwd: ctx.projectRoot,
    stdio: "inherit",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });

  if (uploadResult.status !== 0) {
    ctx.writeErr(`Wrangler upload exited with code ${String(uploadResult.status ?? 1)}`);
    return 1;
  }

  ctx.writeOut("Cloudflare Workers upload completed.");

  if (shouldNotifyIndexNow && isValidIndexNowKey(indexNowKey)) {
    let urls: readonly string[] = openData.sitemapUrls;
    if (liveSitemap === null) {
      ctx.writeOut("[IndexNow] Live sitemap unavailable; submitting every sitemap URL.");
    } else {
      const changed = selectChangedSitemapUrls(liveSitemap, openData.sitemapEntries);
      urls = args.indexNowNewOnly ? changed.added : [...changed.added, ...changed.updated];
      ctx.writeOut(
        `[IndexNow] ${String(changed.added.length)} new and ${String(changed.updated.length)} updated URL(s) since the live sitemap${args.indexNowNewOnly ? "; submitting new URLs only" : ""}.`,
      );
    }
    try {
      if (urls.length === 0) {
        ctx.writeOut("[IndexNow] Nothing changed; notification skipped.");
        return 0;
      }
      const indexNowRes = await submitIndexNowUrls({ siteUrl: ctx.siteUrl, indexNowKey, urls });
      ctx.writeOut(`[IndexNow] ${indexNowRes.message}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      ctx.writeOut(`[IndexNow] Warning: notification skipped due to network error (${msg}).`);
    }
  }

  return 0;
}
