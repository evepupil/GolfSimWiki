import { existsSync } from "node:fs";
import { openCatalogDatabase } from "@golfsim/storage";
import type { CliContext, ParsedCliArgs } from "../types.js";

/**
 * `pnpm wiki source-age [--days 30]`：打印官方标价（MSRP）与软件订阅年费核对超期的型号清单。
 */
export function runSourceAgeCommand(ctx: CliContext, args: ParsedCliArgs): number {
  if (!existsSync(ctx.dbPath)) {
    ctx.writeOut(`Catalog database not initialized (${ctx.dbPath}); 0 stale price records.`);
    return 0;
  }

  const catalog = openCatalogDatabase(ctx.dbPath, { readonly: true });
  try {
    const stale = catalog.findStalePriceRecords(ctx.nowIsoDate, args.days);
    if (args.format === "json") {
      ctx.writeOut(JSON.stringify(stale, null, 2));
      return 0;
    }

    if (stale.length === 0) {
      ctx.writeOut(
        `All MSRP and subscription records were verified within ${String(args.days)} days (as of ${ctx.nowIsoDate}).`,
      );
      return 0;
    }

    const lines: string[] = [
      `Found ${String(stale.length)} price/subscription record(s) older than ${String(args.days)} days (as of ${ctx.nowIsoDate}):`,
      "",
      "| Kind | Slug | Amount (USD) | Checked At | Age (Days) | Source |",
      "| :--- | :--- | ---: | :--- | ---: | :--- |",
      ...stale.map(
        (item) =>
          `| ${item.kind} | ${item.slug} | $${String(item.amountUsd)} | ${item.checkedAt} | ${String(item.ageDays)} | ${item.sourceUrl ?? "—"} |`,
      ),
    ];
    ctx.writeOut(lines.join("\n"));
    return 0;
  } finally {
    catalog.close();
  }
}
