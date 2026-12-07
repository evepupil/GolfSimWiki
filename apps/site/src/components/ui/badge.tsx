import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border px-2.5 py-0.5 text-xs leading-4 font-medium whitespace-nowrap transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        brand: "border-transparent bg-brand text-brand-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        outline: "border-border bg-card text-foreground",
        muted: "border-border bg-muted text-muted-foreground",
        destructive: "border-status-danger-stroke/50 bg-status-danger-bg text-status-danger-fg",
        /* 空间几何与兼容体检三态语义徽章（可配合 Check / AlertTriangle / XCircle 图标实现双编码防色盲） */
        safe: "border-status-safe-stroke/45 bg-status-safe-bg text-status-safe-fg",
        warn: "border-dashed border-status-warn-stroke/65 bg-status-warn-bg text-status-warn-fg",
        danger: "border-status-danger-stroke/55 bg-status-danger-bg text-status-danger-fg",
        optics: "border-optics-stroke/45 bg-optics-bg text-optics-fg",
        /* 发射监测仪参数获取方式微章（11px / 14px，实测 vs 算法推算） */
        measured:
          "border-status-safe-stroke/45 bg-status-safe-bg px-2 py-0.5 text-[11px] leading-[14px] font-semibold tracking-wide text-status-safe-fg uppercase",
        calculated:
          "border-dashed border-optics-stroke/50 bg-optics-bg px-2 py-0.5 text-[11px] leading-[14px] font-medium tracking-wide text-optics-fg uppercase",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export type BadgeProps = React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    asChild?: boolean | undefined;
  };

function Badge({ className, variant = "default", asChild = false, ...props }: BadgeProps) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant ?? "default"}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
