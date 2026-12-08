import type { UnitSystem } from "@golfsim/catalog";
import type { BuildCompatibilityReport } from "@golfsim/sim-core";
import { resolveBuildDisplayRoomEvaluation } from "./blueprint-helpers";
import { resolveCanvasPalette } from "./export/canvas-theme";
import { SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH, drawShareCardDocument } from "./export/draw-share-card-panels";

export interface ExportShareCardOptions {
  readonly report: BuildCompatibilityReport;
  readonly unitSystem: UnitSystem;
  readonly fileNamePrefix?: string | undefined;
}

const FONT_LOAD_TIMEOUT_MS = 2000;
const OBJECT_URL_REVOKE_DELAY_MS = 12000;

/**
 * Explicitly warms up all 4 Figtree weights before Canvas `measureText` runs,
 * guarded by a timeout so unreachable/stalled fonts never hang the export button (1208-23).
 */
async function warmupExportFonts(timeoutMs = FONT_LOAD_TIMEOUT_MS): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) {
    return;
  }

  const weights = ["400", "500", "600", "700"] as const;
  const loadTasks: Promise<unknown>[] = [document.fonts.ready];
  if (typeof document.fonts.load === "function") {
    for (const weight of weights) {
      loadTasks.push(document.fonts.load(`${weight} 14px Figtree`));
    }
  }

  let timerId: number | null = null;
  const timeoutPromise = new Promise<void>((resolve) => {
    timerId = window.setTimeout(resolve, timeoutMs);
  });

  try {
    await Promise.race([Promise.allSettled(loadTasks), timeoutPromise]);
  } finally {
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
  }
}

/**
 * Encodes the rendered canvas as a PNG Blob, falling back to `toDataURL` when `toBlob` returns null (1208-23).
 */
async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  if (typeof canvas.toBlob === "function") {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((generated) => resolve(generated), "image/png");
    });
    if (blob !== null) {
      return blob;
    }
  }

  const dataUrl = canvas.toDataURL("image/png");
  const commaIndex = dataUrl.indexOf(",");
  if (commaIndex === -1) {
    throw new Error("Canvas failed to encode PNG image.");
  }
  const binary = window.atob(dataUrl.slice(commaIndex + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "image/png" });
}

function isIosOrMissingDownloadSupport(): boolean {
  if (typeof navigator === "undefined" || typeof HTMLAnchorElement === "undefined") {
    return false;
  }
  const supportsDownloadAttr = "download" in HTMLAnchorElement.prototype;
  const ua = navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1);
  return !supportsDownloadAttr || isIos;
}

async function deliverPngDownload(blob: Blob, downloadName: string): Promise<void> {
  // On iOS Safari / WebViews lacking reliable `<a download>`, use native share sheet with file payload when available (1208-23)
  if (isIosOrMissingDownloadSupport() && typeof navigator.share === "function" && typeof File !== "undefined") {
    try {
      const file = new File([blob], downloadName, { type: "image/png" });
      const canShareFiles = typeof navigator.canShare !== "function" || navigator.canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: "GolfSimWiki Blueprint Share Card",
        });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      // Fall through to anchor / new tab fallback
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    if (typeof anchor.download === "string") {
      anchor.download = downloadName;
    } else {
      (anchor as HTMLAnchorElement).target = "_blank";
    }
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, OBJECT_URL_REVOKE_DELAY_MS);
  }
}

/**
 * Renders the 1600x1000 high-resolution PNG share card onto an offscreen canvas.
 */
export async function renderBlueprintShareCardCanvas({
  report,
  unitSystem,
}: Omit<ExportShareCardOptions, "fileNamePrefix">): Promise<HTMLCanvasElement> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Blueprint PNG export is only available in browser environments.");
  }

  // Allow button loading spinner to paint before synchronous canvas rasterization
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });

  await warmupExportFonts();

  const palette = resolveCanvasPalette();
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context for PNG export.");
  }

  const roomEvaluation = resolveBuildDisplayRoomEvaluation(report, unitSystem);
  drawShareCardDocument(ctx, report, roomEvaluation, unitSystem, palette);
  return canvas;
}

/**
 * Synthesizes a 1600x1000 high-resolution PNG share card purely in the browser
 * using an offscreen HTML5 Canvas and triggers a reliable download or iOS share sheet.
 */
export async function exportBlueprintShareCard({
  report,
  unitSystem,
  fileNamePrefix = "golfsimwiki-blueprint",
}: ExportShareCardOptions): Promise<void> {
  const canvas = await renderBlueprintShareCardCanvas({ report, unitSystem });
  const blob = await canvasToPngBlob(canvas);

  const widthFt = Math.round(report.effectiveRoom.widthMm / 304.8);
  const depthFt = Math.round(report.effectiveRoom.depthMm / 304.8);
  const downloadName = `${fileNamePrefix}-${String(widthFt)}x${String(depthFt)}.png`;

  await deliverPngDownload(blob, downloadName);
}
