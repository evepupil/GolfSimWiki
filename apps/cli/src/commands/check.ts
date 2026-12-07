import { relative } from "node:path";
import type { CliContext, ParsedCliArgs } from "../types.js";
import { collectInputJsonFiles, validateSubmissionFile } from "../validation.js";

/**
 * `pnpm wiki check --file <json> | --dir <inboxDir>`：干跑校验采集提交的 JSON 结构、必填字段、品类规则与 https:// 来源链接。
 */
export async function runCheckCommand(ctx: CliContext, args: ParsedCliArgs): Promise<number> {
  if (args.files.length === 0 && args.dirs.length === 0) {
    ctx.writeErr("check requires at least one --file <json> or --dir <inboxDir>");
    return 1;
  }

  const targetFiles = await collectInputJsonFiles(args.files, args.dirs, ctx.cwd);
  if (targetFiles.length === 0) {
    ctx.writeErr("No .json files found in the specified --file / --dir targets.");
    return 1;
  }

  let passedCount = 0;
  let failedCount = 0;

  for (const filePath of targetFiles) {
    const rel = relative(ctx.projectRoot, filePath) || filePath;
    const outcome = await validateSubmissionFile(filePath, { contentDir: ctx.contentDir });
    if (outcome.ok) {
      passedCount += 1;
      ctx.writeOut(`PASS  ${rel} (${outcome.summary})`);
    } else {
      failedCount += 1;
      ctx.writeErr(`FAIL  ${rel}`);
      for (const err of outcome.errors) {
        ctx.writeErr(`  - ${err}`);
      }
    }
  }

  ctx.writeOut(
    `Checked ${String(targetFiles.length)} file(s): ${String(passedCount)} passed, ${String(failedCount)} failed.`,
  );
  return failedCount > 0 ? 1 : 0;
}
