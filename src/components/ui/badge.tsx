import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "app-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-[#DCECE5] bg-[#E8F3EF] text-[#075B55]",
        success: "border-[#A8D5C8] bg-[#E8F3EF] text-[#27845C]",
        warning: "border-[#F2D77A] bg-[#F2D77A]/25 text-[#7A5E0B]",
        danger: "border-[#D96C6C]/35 bg-[#D96C6C]/15 text-[#A43A3A]",
        info: "border-[#6D9FC4]/35 bg-[#6D9FC4]/15 text-[#2D5E82]",
        neutral: "border-[#E4EAE5] bg-[#EEF2EA] text-[#202C2B]",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
