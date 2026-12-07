"use client";

import * as React from "react";
import type { CatalogProduct, CategoryId } from "@golfsim/catalog";
import { cn } from "@/lib/utils";

export interface CategoryIconProps {
  readonly category: CategoryId;
  readonly className?: string | undefined;
}

export function CategoryIcon({ category, className }: CategoryIconProps) {
  switch (category) {
    case "launch-monitor":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("size-4 shrink-0", className)}
          aria-hidden="true"
        >
          <rect x="6" y="3" width="12" height="17" rx="2.5" />
          <circle cx="12" cy="8.5" r="2.5" />
          <circle cx="12" cy="15" r="1.5" />
          <path d="M9 21h6" />
        </svg>
      );
    case "projector":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("size-4 shrink-0", className)}
          aria-hidden="true"
        >
          <rect x="2.5" y="7" width="19" height="10" rx="2.5" />
          <circle cx="15.5" cy="12" r="3" />
          <path d="M6 10.5h3M6 13.5h3M6 17v2M18 17v2" />
        </svg>
      );
    case "enclosure":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("size-4 shrink-0", className)}
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="15" rx="1.5" />
          <rect x="6" y="7" width="12" height="9" />
          <path d="M3 4l3 3M21 4l-3 3M3 19l3-3M21 19l-3-3" />
        </svg>
      );
    case "mat":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("size-4 shrink-0", className)}
          aria-hidden="true"
        >
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <rect x="14" y="8.5" width="4" height="7" rx="0.75" />
          <circle cx="16" cy="12" r="0.75" fill="currentColor" />
        </svg>
      );
    case "software":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("size-4 shrink-0", className)}
          aria-hidden="true"
        >
          <rect x="2.5" y="4" width="19" height="13" rx="2" />
          <path d="M8 20h8M12 17v3" />
          <path d="M6.5 13.5c2.5-4.5 5.5-5.5 10.5-2" />
          <path d="M16.5 7.5v4.5" />
        </svg>
      );
    case "accessory":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("size-4 shrink-0", className)}
          aria-hidden="true"
        >
          <path d="M4 7h16M7 4v6M17 4v6" />
          <rect x="14" y="10" width="6" height="10" rx="1.5" />
          <circle cx="17" cy="14" r="1.25" />
        </svg>
      );
  }
}

export interface CategoryWireframeSvgProps {
  readonly category: CategoryId;
  readonly className?: string | undefined;
}

export function CategoryWireframeSvg({ category, className }: CategoryWireframeSvgProps) {
  return (
    <div
      className={cn(
        "flex h-full w-full items-center justify-center bg-tile p-4 text-muted-foreground/75 select-none",
        className,
      )}
      aria-hidden="true"
    >
      {category === "launch-monitor" && (
        <svg
          viewBox="0 0 160 120"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-full max-h-36 w-full max-w-44"
        >
          <ellipse cx="80" cy="103" rx="34" ry="5" strokeOpacity="0.35" />
          <rect x="52" y="16" width="56" height="82" rx="8" />
          <rect x="58" y="22" width="44" height="70" rx="5" strokeOpacity="0.5" />
          <circle cx="80" cy="40" r="11" />
          <circle cx="80" cy="40" r="5" strokeOpacity="0.65" />
          <circle cx="80" cy="70" r="9" />
          <circle cx="80" cy="70" r="3.5" strokeOpacity="0.65" />
          <path d="M64 98l-5 7h42l-5-7" />
          <circle cx="126" cy="88" r="5.5" />
          <path d="M122 83c-8-18-18-30-31-38" strokeDasharray="3 3" strokeOpacity="0.65" />
        </svg>
      )}

      {category === "projector" && (
        <svg
          viewBox="0 0 160 120"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-full max-h-36 w-full max-w-44"
        >
          <path d="M80 14v16M68 14h24" strokeOpacity="0.6" />
          <rect x="26" y="34" width="108" height="48" rx="9" />
          <rect x="33" y="41" width="94" height="34" rx="5" strokeOpacity="0.4" />
          <circle cx="102" cy="58" r="15" />
          <circle cx="102" cy="58" r="9" />
          <circle cx="102" cy="58" r="3.5" strokeOpacity="0.7" />
          <path d="M42 50h26M42 56h26M42 62h20M42 68h16" strokeOpacity="0.65" />
          <path d="M40 82v6h10v-6M110 82v6h10v-6" />
          <path d="M115 47l30-14M115 69l30 14" strokeDasharray="3 3" strokeOpacity="0.55" />
        </svg>
      )}

      {category === "enclosure" && (
        <svg
          viewBox="0 0 160 120"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-full max-h-36 w-full max-w-44"
        >
          <polygon points="22,20 138,20 124,32 36,32" strokeOpacity="0.55" />
          <polygon points="22,20 36,32 36,92 22,102" strokeOpacity="0.55" />
          <polygon points="138,20 124,32 124,92 138,102" strokeOpacity="0.55" />
          <rect x="22" y="20" width="116" height="82" rx="2" />
          <rect x="36" y="32" width="88" height="60" />
          <path d="M36 74c24-12 56-12 88 0" strokeOpacity="0.45" />
          <line x1="80" y1="45" x2="80" y2="68" strokeOpacity="0.75" />
          <polygon points="80,45 92,49 80,53" strokeOpacity="0.75" />
          <ellipse cx="80" cy="70" rx="10" ry="3.5" strokeOpacity="0.55" />
        </svg>
      )}

      {category === "mat" && (
        <svg
          viewBox="0 0 160 120"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-full max-h-36 w-full max-w-44"
        >
          <polygon points="20,70 68,34 142,48 94,88" />
          <path d="M20,70v9l74,18l48-40v-9" strokeOpacity="0.7" />
          <line x1="94" y1="88" x2="94" y2="97" strokeOpacity="0.7" />
          <polygon points="88,52 104,40 126,44 110,57" strokeOpacity="0.85" />
          <circle cx="107" cy="48.5" r="2.2" fill="currentColor" />
          <path d="M46 66l22-16M56 69l22-16" strokeDasharray="2.5 3" strokeOpacity="0.45" />
        </svg>
      )}

      {category === "software" && (
        <svg
          viewBox="0 0 160 120"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-full max-h-36 w-full max-w-44"
        >
          <rect x="20" y="18" width="120" height="74" rx="6" />
          <rect x="26" y="24" width="108" height="62" rx="3" strokeOpacity="0.45" />
          <path d="M62 104h36M80 92v12" />
          <path d="M36 76c20-34 48-42 84-10" strokeDasharray="3 3" />
          <circle cx="36" cy="76" r="3" fill="currentColor" />
          <line x1="116" y1="42" x2="116" y2="68" />
          <polygon points="116,42 127,46 116,50" />
          <rect x="34" y="30" width="28" height="16" rx="2" strokeOpacity="0.6" />
          <path d="M39 36h18M39 41h11" strokeOpacity="0.6" />
        </svg>
      )}

      {category === "accessory" && (
        <svg
          viewBox="0 0 160 120"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-full max-h-36 w-full max-w-44"
        >
          <line x1="18" y1="32" x2="142" y2="32" strokeWidth="2.2" />
          <rect x="34" y="25" width="16" height="14" rx="2" strokeOpacity="0.65" />
          <rect x="72" y="25" width="16" height="14" rx="2" strokeOpacity="0.65" />
          <rect x="108" y="24" width="28" height="68" rx="5" />
          <rect x="113" y="42" width="18" height="26" rx="2.5" strokeOpacity="0.55" />
          <circle cx="122" cy="79" r="5" />
          <path d="M24 52h66l-8 14H32z" strokeDasharray="3 3" strokeOpacity="0.6" />
        </svg>
      )}
    </div>
  );
}

export interface ProductThumbnailProps {
  readonly product: Pick<CatalogProduct, "category" | "brandName" | "modelName" | "images">;
  readonly className?: string | undefined;
  readonly imgClassName?: string | undefined;
  readonly wireframeClassName?: string | undefined;
  readonly priority?: boolean | undefined;
}

export function ProductThumbnail({
  product,
  className,
  imgClassName,
  wireframeClassName,
  priority = false,
}: ProductThumbnailProps) {
  const primaryImage = product.images[0];
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const hasImage = primaryImage !== undefined && failedSrc !== primaryImage.publicPath;

  return (
    <div className={cn("relative overflow-hidden bg-tile", className)}>
      {hasImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={primaryImage.publicPath}
          alt={primaryImage.alt || `${product.brandName} ${product.modelName}`}
          width={primaryImage.width}
          height={primaryImage.height}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailedSrc(primaryImage.publicPath)}
          className={cn(
            "h-full w-full object-contain p-3 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] dark:mix-blend-multiply",
            imgClassName,
          )}
        />
      ) : (
        <CategoryWireframeSvg category={product.category} className={wireframeClassName} />
      )}
    </div>
  );
}
