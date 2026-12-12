#!/usr/bin/env node
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runBackupCommand } from "./commands/backup.js";
import { runCheckCommand } from "./commands/check.js";
import { runDeployCommand } from "./commands/deploy.js";
import { runExportCommand } from "./commands/export.js";
import { runFactsCommand } from "./commands/facts.js";
import { runIngestCommand } from "./commands/ingest.js";
import { runPostbuildCommand } from "./commands/postbuild.js";
import { runRemoveCommand } from "./commands/remove.js";
import { runSeedCommand } from "./commands/seed.js";
import { runSourceAgeCommand } from "./commands/source-age.js";
import { runStatusCommand } from "./commands/status.js";
import { parseCliArgs, resolveCliContext, type CliIoOptions } from "./types.js";

export type { CliContext, CliIoOptions, ParsedCliArgs } from "./types.js";

export const CLI_USAGE = [
  "GolfSimWiki CLI — Usage:",
  "  pnpm wiki seed                                           Import content/seed/seed-bundle.json into catalog.sqlite",
  "  pnpm wiki check      (--file <json> | --dir <inboxDir>)  Dry-run validate submission structure, required fields & https:// citations",
  "  pnpm wiki ingest     (--file <json> | --dir <inboxDir>)  Validate and transactionally upsert into catalog.sqlite",
  "  pnpm wiki backup     [--out <destFile>]                  Create verified online backup in workspace-data/backups/",
  "  pnpm wiki status     [--format json|markdown]            Print 6-category and brand catalog progress summary",
  "  pnpm wiki source-age [--days 30] [--format json]         List stale MSRP and software subscription verification records",
  "  pnpm wiki facts      --file <json> [--dry-run] [--replace] Apply incremental cited parameter patches",
  "  pnpm wiki remove     --slug <slug>                       Backup catalog and remove specified product slug(s)",
  "  pnpm wiki export                                         Export apps/site/src/data/catalog.json & Sharp WebP images",
  "  pnpm wiki postbuild  [--preview]                         Generate GEO open-data files in apps/site/out & verify links/quotas",
  "  pnpm wiki deploy     [--dry-run] [--preview] [--confirm] [--indexnow-new-only] Run full build + audit pre-flight (requires --confirm for live upload; IndexNow gets URLs new or updated since the live sitemap)",
].join("\n");

/**
 * 可测试的 CLI 主执行入口。返回进程退出码（0 代表成功，非 0 代表失败或拦截）。
 */
export async function runCli(argv: readonly string[], ioOptions?: CliIoOptions): Promise<number> {
  const stderrFallback = ioOptions?.stderr ?? ((text: string) => process.stderr.write(text));
  const stdoutFallback = ioOptions?.stdout ?? ((text: string) => process.stdout.write(text));

  let parsedArgs;
  try {
    parsedArgs = parseCliArgs(argv);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    stderrFallback(`CLI argument error: ${msg}\n${CLI_USAGE}\n`);
    return 1;
  }

  if (parsedArgs.help || parsedArgs.command === undefined) {
    stdoutFallback(`${CLI_USAGE}\n`);
    return parsedArgs.help ? 0 : 1;
  }

  const ctx = resolveCliContext(parsedArgs, ioOptions);

  try {
    switch (parsedArgs.command) {
      case "seed":
        return await runSeedCommand(ctx);
      case "check":
        return await runCheckCommand(ctx, parsedArgs);
      case "ingest":
        return await runIngestCommand(ctx, parsedArgs);
      case "backup":
        return await runBackupCommand(ctx, parsedArgs);
      case "status":
        return runStatusCommand(ctx, parsedArgs);
      case "source-age":
        return runSourceAgeCommand(ctx, parsedArgs);
      case "facts":
        return await runFactsCommand(ctx, parsedArgs);
      case "remove":
        return await runRemoveCommand(ctx, parsedArgs);
      case "export":
        return await runExportCommand(ctx);
      case "postbuild":
        return await runPostbuildCommand(ctx, parsedArgs);
      case "deploy":
        return await runDeployCommand(ctx, parsedArgs);
      default:
        ctx.writeErr(`Unknown command: "${parsedArgs.command}"`);
        ctx.writeErr(CLI_USAGE);
        return 1;
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    ctx.writeErr(`Command "${parsedArgs.command}" failed: ${msg}`);
    return 1;
  }
}

function isExecutedDirectly(): boolean {
  const entryArg = process.argv[1];
  if (entryArg === undefined) {
    return false;
  }
  const currentFile = resolve(fileURLToPath(import.meta.url));
  const invokedFile = resolve(entryArg);
  if (process.platform === "win32") {
    return currentFile.toLowerCase() === invokedFile.toLowerCase();
  }
  return currentFile === invokedFile;
}

if (isExecutedDirectly()) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error);
      process.stderr.write(`${msg}\n`);
      process.exitCode = 1;
    },
  );
}
