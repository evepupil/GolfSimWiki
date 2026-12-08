import { formatUsd, type CatalogProduct } from "@golfsim/catalog";
import { formatProductDisplayName, type BuildCompatibilityReport } from "@golfsim/sim-core";
import { FONT_STACK, drawRoundedRect, truncateCanvasText, type CanvasThemePalette } from "./canvas-theme";

function formatSlotCostText(product: CatalogProduct | null): string {
  if (product === null) {
    return "—";
  }
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return "$0/yr";
    }
    if (product.softwareAnnualUsd !== undefined && product.softwareAnnualUsd > 0) {
      return `${formatUsd(product.softwareAnnualUsd)}/yr`;
    }
    if (product.softwareLifetimeUsd !== undefined && product.softwareLifetimeUsd !== null) {
      return `${formatUsd(product.softwareLifetimeUsd)} buyout`;
    }
  }
  if (product.msrpUsd === null) {
    return "TBD";
  }
  return formatUsd(product.msrpUsd);
}

export function drawRightRigAndTcoCard(
  ctx: CanvasRenderingContext2D,
  report: BuildCompatibilityReport,
  palette: CanvasThemePalette,
): void {
  const { resolvedProducts, tco } = report;

  drawRoundedRect(ctx, 996, 138, 572, 830, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = palette.foreground;
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillText("Selected 6-Slot Rig Configuration", 1020, 174);

  const slotEntries: readonly { readonly categoryLabel: string; readonly product: CatalogProduct | null }[] = [
    { categoryLabel: "Launch Monitor", product: resolvedProducts.launchMonitor },
    { categoryLabel: "Enclosure & Screen", product: resolvedProducts.enclosure },
    { categoryLabel: "Projector", product: resolvedProducts.projector },
    { categoryLabel: "Hitting Mat", product: resolvedProducts.mat },
    { categoryLabel: "Sim Software", product: resolvedProducts.software },
    { categoryLabel: "Space Mods", product: resolvedProducts.accessory },
  ];

  const customThrowLabel =
    resolvedProducts.projector === null &&
    report.selection.customThrowRatio !== undefined &&
    report.selection.customThrowRatio !== null
      ? `Custom Throw (${report.selection.customThrowRatio.toFixed(2)}:1)`
      : null;

  let slotY = 194;
  for (const entry of slotEntries) {
    const isCustomProjector =
      entry.categoryLabel === "Projector" && entry.product === null && customThrowLabel !== null;
    drawRoundedRect(ctx, 1020, slotY, 524, 68, 12);
    ctx.fillStyle = entry.product !== null || isCustomProjector ? palette.background : palette.card;
    ctx.fill();
    ctx.save();
    if (entry.product === null && !isCustomProjector) {
      ctx.setLineDash([5, 4]);
    }
    ctx.strokeStyle = entry.product !== null || isCustomProjector ? palette.border : palette.input;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = palette.mutedForeground;
    ctx.font = `600 11px ${FONT_STACK}`;
    ctx.fillText(entry.categoryLabel.toUpperCase(), 1038, slotY + 24);

    const costText = formatSlotCostText(entry.product);
    ctx.fillStyle = palette.foreground;
    ctx.font = `700 15px ${FONT_STACK}`;
    const costW = ctx.measureText(costText).width;
    ctx.fillText(costText, 1526 - costW, slotY + 46);

    if (entry.product !== null) {
      ctx.fillStyle = palette.foreground;
      ctx.font = `600 15px ${FONT_STACK}`;
      const nameStr = truncateCanvasText(ctx, formatProductDisplayName(entry.product), 460 - costW);
      ctx.fillText(nameStr, 1038, slotY + 47);
    } else if (isCustomProjector && customThrowLabel !== null) {
      ctx.fillStyle = palette.foreground;
      ctx.font = `600 15px ${FONT_STACK}`;
      ctx.fillText(truncateCanvasText(ctx, customThrowLabel, 460 - costW), 1038, slotY + 47);
    } else {
      ctx.fillStyle = palette.mutedForeground;
      ctx.font = `400 14px ${FONT_STACK}`;
      ctx.fillText("Not selected", 1038, slotY + 47);
    }

    slotY += 80;
  }

  const tcoBoxY = 690;
  const tcoSubCardMaxTextW = 202;
  drawRoundedRect(ctx, 1020, tcoBoxY, 524, 214, 14);
  ctx.fillStyle = palette.background;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = palette.foreground;
  ctx.font = `700 15px ${FONT_STACK}`;
  ctx.fillText("Transparent Ownership Cost (Year-1 vs. 3-Year TCO)", 1040, tcoBoxY + 30);

  drawRoundedRect(ctx, 1040, tcoBoxY + 46, 234, 106, 12);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillText("YEAR-1 UPFRONT", 1056, tcoBoxY + 72);

  const yr1AmountStr = formatUsd(tco.year1TotalUsd);
  ctx.fillStyle = palette.foreground;
  ctx.font = `700 30px ${FONT_STACK}`;
  if (ctx.measureText(yr1AmountStr).width > tcoSubCardMaxTextW) {
    ctx.font = `700 24px ${FONT_STACK}`;
  }
  ctx.fillText(truncateCanvasText(ctx, yr1AmountStr, tcoSubCardMaxTextW), 1056, tcoBoxY + 110);

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `400 12px ${FONT_STACK}`;
  const yr1BreakdownStr = `${formatUsd(tco.upfrontHardwareUsd)} gear + ${formatUsd(tco.year1SubscriptionsUsd)} Yr-1 subs`;
  ctx.fillText(truncateCanvasText(ctx, yr1BreakdownStr, tcoSubCardMaxTextW), 1056, tcoBoxY + 136);

  drawRoundedRect(ctx, 1290, tcoBoxY + 46, 234, 106, 12);
  ctx.fillStyle = palette.safeBg;
  ctx.fill();
  ctx.strokeStyle = palette.safeStroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = palette.safeFg;
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.fillText("3-YEAR TRUE COST", 1306, tcoBoxY + 72);

  const threeYrAmountStr = formatUsd(tco.threeYearTotalUsd);
  ctx.fillStyle = palette.safeFg;
  ctx.font = `700 30px ${FONT_STACK}`;
  if (ctx.measureText(threeYrAmountStr).width > tcoSubCardMaxTextW) {
    ctx.font = `700 24px ${FONT_STACK}`;
  }
  ctx.fillText(truncateCanvasText(ctx, threeYrAmountStr, tcoSubCardMaxTextW), 1306, tcoBoxY + 110);

  ctx.fillStyle = palette.safeFg;
  ctx.font = `500 12px ${FONT_STACK}`;
  const threeYrRenewalsStr = `Includes ${formatUsd(tco.years2To3SubscriptionsUsd)} Yrs 2–3 renewals`;
  ctx.fillText(truncateCanvasText(ctx, threeYrRenewalsStr, tcoSubCardMaxTextW), 1306, tcoBoxY + 136);

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `400 12px ${FONT_STACK}`;
  const tcoFooterNote = tco.hasMissingMsrp
    ? "Excludes PC & undisclosed MSRP items · Based on verified vendor fee tiers"
    : "Includes mandatory hardware unlock tiers & 3-year software renewals (PC excluded)";
  ctx.fillText(truncateCanvasText(ctx, tcoFooterNote, 484), 1040, tcoBoxY + 184);

  const watermark = "Built with GolfSimWiki.com";
  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `600 13px ${FONT_STACK}`;
  const wmWidth = ctx.measureText(watermark).width;
  ctx.fillText(watermark, 1544 - wmWidth, 944);
}
