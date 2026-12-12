import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { findWorkspaceRoot } from "@golfsim/build";
import { loadProjectEnv } from "./env-loader.js";

export { findWorkspaceRoot };

export interface CliIoOptions {
  readonly cwd?: string;
  readonly dbPath?: string;
  readonly backupDir?: string;
  readonly seedBundlePath?: string;
  readonly contentDir?: string;
  readonly outCatalogJsonPath?: string;
  readonly outImagesDir?: string;
  readonly siteOutDir?: string;
  readonly siteUrl?: string;
  readonly workerName?: string;
  readonly nowIsoDate?: string;
  readonly allowLiveDeploy?: boolean;
  readonly stdout?: (text: string) => void;
  readonly stderr?: (text: string) => void;
  readonly runSiteBuild?: (projectRoot: string) => Promise<void> | void;
}

export interface ParsedCliArgs {
  readonly command: string | undefined;
  readonly files: readonly string[];
  readonly dirs: readonly string[];
  readonly slugs: readonly string[];
  readonly out: string | undefined;
  readonly db: string | undefined;
  readonly seed: string | undefined;
  readonly outDir: string | undefined;
  readonly siteUrl: string | undefined;
  readonly days: number;
  readonly format: "markdown" | "json";
  readonly dryRun: boolean;
  readonly preview: boolean;
  readonly replace: boolean;
  readonly confirm: boolean;
  readonly skipBuild: boolean;
  /** 发布后只向 IndexNow 推送线上 sitemap 里没有的新网址（默认推送新增 + 更新日期变化的网址） */
  readonly indexNowNewOnly: boolean;
  readonly help: boolean;
}

export interface CliContext {
  /** 调用命令时所在的工作目录（用户传入的相对路径参数相对于此目录解析） */
  readonly cwd: string;
  /** 包含 pnpm-workspace.yaml 的仓库根目录（默认仓级路径挂在此目录下） */
  readonly projectRoot: string;
  readonly dbPath: string;
  readonly backupDir: string;
  readonly seedBundlePath: string;
  readonly contentDir: string;
  readonly outCatalogJsonPath: string;
  readonly outImagesDir: string;
  readonly siteOutDir: string;
  readonly siteUrl: string;
  readonly workerName: string;
  readonly nowIsoDate: string;
  readonly allowLiveDeploy: boolean;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly writeOut: (line: string) => void;
  readonly writeErr: (line: string) => void;
  readonly runSiteBuild?: (projectRoot: string) => Promise<void> | void;
}

interface RawSiteJsonConfig {
  readonly origin?: string;
  readonly siteUrl?: string;
  readonly workerName?: string;
}

function readSiteConfigDefaults(contentDir: string): { readonly siteUrl: string; readonly workerName: string } {
  const siteJsonPath = join(contentDir, "site.json");
  if (!existsSync(siteJsonPath)) {
    return { siteUrl: "https://golfsimwiki.com", workerName: "golfsim-wiki" };
  }
  try {
    const raw = JSON.parse(readFileSync(siteJsonPath, "utf8").replace(/^\uFEFF/, "")) as RawSiteJsonConfig;
    const url = raw.origin ?? raw.siteUrl ?? "https://golfsimwiki.com";
    const worker = raw.workerName ?? "golfsim-wiki";
    return { siteUrl: url, workerName: worker };
  } catch {
    return { siteUrl: "https://golfsimwiki.com", workerName: "golfsim-wiki" };
  }
}

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  let command: string | undefined;
  const files: string[] = [];
  const dirs: string[] = [];
  const slugs: string[] = [];
  let out: string | undefined;
  let db: string | undefined;
  let seed: string | undefined;
  let outDir: string | undefined;
  let siteUrl: string | undefined;
  let days = 30;
  let format: "markdown" | "json" = "markdown";
  let dryRun = false;
  let preview = false;
  let replace = false;
  let confirm = false;
  let skipBuild = false;
  let indexNowNewOnly = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === undefined) {
      continue;
    }

    if (token === "--help" || token === "-h" || (command === undefined && token === "help")) {
      help = true;
      continue;
    }

    if (!token.startsWith("-") && command === undefined) {
      command = token;
      continue;
    }

    if (token === "--dry-run") {
      dryRun = true;
      continue;
    }
    if (token === "--preview") {
      preview = true;
      continue;
    }
    if (token === "--replace") {
      replace = true;
      continue;
    }
    if (token === "--confirm") {
      confirm = true;
      continue;
    }
    if (token === "--skip-build") {
      skipBuild = true;
      continue;
    }
    if (token === "--indexnow-new-only") {
      indexNowNewOnly = true;
      continue;
    }

    const nextValue = argv[i + 1];
    if (nextValue === undefined || nextValue.startsWith("--")) {
      throw new Error(`Flag "${token}" requires a value`);
    }
    i += 1;

    switch (token) {
      case "--file":
        files.push(nextValue);
        break;
      case "--dir":
        dirs.push(nextValue);
        break;
      case "--slug":
        slugs.push(nextValue);
        break;
      case "--out":
        out = nextValue;
        break;
      case "--db":
        db = nextValue;
        break;
      case "--seed":
        seed = nextValue;
        break;
      case "--out-dir":
        outDir = nextValue;
        break;
      case "--site-url":
        siteUrl = nextValue;
        break;
      case "--days": {
        const parsedDays = Number(nextValue);
        if (!Number.isFinite(parsedDays) || parsedDays < 0) {
          throw new Error(`--days must be a non-negative number (received: ${nextValue})`);
        }
        days = Math.floor(parsedDays);
        break;
      }
      case "--format":
        if (nextValue !== "json" && nextValue !== "markdown") {
          throw new Error(`--format must be "json" or "markdown" (received: ${nextValue})`);
        }
        format = nextValue;
        break;
      default:
        throw new Error(`Unknown CLI option: ${token}`);
    }
  }

  return {
    command,
    files,
    dirs,
    slugs,
    out,
    db,
    seed,
    outDir,
    siteUrl,
    days,
    format,
    dryRun,
    preview,
    replace,
    confirm,
    skipBuild,
    indexNowNewOnly,
    help,
  };
}

export function resolveCliContext(args: ParsedCliArgs, ioOptions?: CliIoOptions): CliContext {
  const cwd = resolve(ioOptions?.cwd ?? process.cwd());
  const projectRoot = findWorkspaceRoot(cwd);
  const contentDir =
    ioOptions?.contentDir !== undefined ? resolve(cwd, ioOptions.contentDir) : resolve(projectRoot, "content");
  const siteDefaults = readSiteConfigDefaults(contentDir);

  const stdoutWriter = ioOptions?.stdout ?? ((text: string) => process.stdout.write(text));
  const stderrWriter = ioOptions?.stderr ?? ((text: string) => process.stderr.write(text));

  const dbPath =
    args.db !== undefined
      ? resolve(cwd, args.db)
      : ioOptions?.dbPath !== undefined
        ? resolve(cwd, ioOptions.dbPath)
        : resolve(projectRoot, "workspace-data/catalog.sqlite");

  const backupDir =
    ioOptions?.backupDir !== undefined
      ? resolve(cwd, ioOptions.backupDir)
      : resolve(projectRoot, "workspace-data/backups");

  const seedBundlePath =
    args.seed !== undefined
      ? resolve(cwd, args.seed)
      : ioOptions?.seedBundlePath !== undefined
        ? resolve(cwd, ioOptions.seedBundlePath)
        : resolve(projectRoot, "content/seed/seed-bundle.json");

  const outCatalogJsonPath =
    ioOptions?.outCatalogJsonPath !== undefined
      ? resolve(cwd, ioOptions.outCatalogJsonPath)
      : resolve(projectRoot, "apps/site/src/data/catalog.json");

  const outImagesDir =
    ioOptions?.outImagesDir !== undefined
      ? resolve(cwd, ioOptions.outImagesDir)
      : resolve(projectRoot, "apps/site/public/catalog-images");

  const siteOutDir =
    args.outDir !== undefined
      ? resolve(cwd, args.outDir)
      : ioOptions?.siteOutDir !== undefined
        ? resolve(cwd, ioOptions.siteOutDir)
        : resolve(projectRoot, "apps/site/out");

  const env = loadProjectEnv(projectRoot);

  return {
    cwd,
    projectRoot,
    dbPath,
    backupDir,
    seedBundlePath,
    contentDir,
    outCatalogJsonPath,
    outImagesDir,
    siteOutDir,
    siteUrl: (args.siteUrl ?? ioOptions?.siteUrl ?? siteDefaults.siteUrl).replace(/\/+$/, ""),
    workerName: ioOptions?.workerName ?? siteDefaults.workerName,
    nowIsoDate: ioOptions?.nowIsoDate ?? new Date().toISOString().slice(0, 10),
    allowLiveDeploy: ioOptions?.allowLiveDeploy === true || env["GOLFSIM_ALLOW_DEPLOY"] === "1",
    env,
    writeOut: (line: string) => {
      stdoutWriter(line.endsWith("\n") ? line : `${line}\n`);
    },
    writeErr: (line: string) => {
      stderrWriter(line.endsWith("\n") ? line : `${line}\n`);
    },
    ...(ioOptions?.runSiteBuild !== undefined ? { runSiteBuild: ioOptions.runSiteBuild } : {}),
  };
}
