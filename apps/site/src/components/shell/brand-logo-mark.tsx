import { cn } from "@/lib/utils";

/**
 * Single-source geometric paths for the GolfSimWiki monogram mark (64x64 viewBox):
 * bold geometric "G" + upward golf launch trajectory arc + circular ball dot.
 */
export const BRAND_LOGO_G_PATH =
  "M 46.55 20.07 A 21 21 0 1 0 50.98 34.0 L 34.8 34.0 Q 33.4 34.0 33.4 35.4 L 33.4 39.8 L 42.58 39.8 A 14.3 14.3 0 1 1 41.27 24.20 Z";

export const BRAND_LOGO_ARC_PATH =
  "M 19.6 41.6 C 24.8 32.8, 33.0 26.8, 44.3 24.6 L 45.3 28.4 C 35.8 29.6, 27.6 34.2, 19.6 41.6 Z";

export const BRAND_LOGO_BALL = {
  cx: 51.6,
  cy: 23.6,
  r: 4.8,
} as const;

export interface BrandLogoMarkProps {
  readonly className?: string;
}

export function BrandLogoMark({ className }: BrandLogoMarkProps) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-xs",
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" fill="none" className="size-full">
        <path d={BRAND_LOGO_G_PATH} fill="currentColor" />
        <path d={BRAND_LOGO_ARC_PATH} fill="currentColor" />
        <circle cx={BRAND_LOGO_BALL.cx} cy={BRAND_LOGO_BALL.cy} r={BRAND_LOGO_BALL.r} fill="currentColor" />
      </svg>
    </span>
  );
}
