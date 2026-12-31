import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "app-button inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C9AB3]/45 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[#E6FF3D] text-[#111111] hover:bg-[#D5EE2F] shadow-xs",
        secondary: "bg-[#1E1F21] text-white hover:bg-[#2A2B2E]",
        outline: "border border-[#D7E2EE] bg-white text-[#111111] hover:bg-[#F2F6FC]",
        ghost: "text-[#607387] hover:bg-[#EAF1FA] hover:text-[#111111]",
        destructive: "bg-[#D96C6C] text-white hover:bg-[#C55A5A] shadow-xs",
      },
      size: {
        default: "min-h-11 sm:min-h-10 h-11 sm:h-10 px-4 py-2",
        sm: "min-h-10 sm:min-h-9 h-10 sm:h-9 px-3 text-xs",
        lg: "min-h-12 h-12 px-5 text-sm",
        icon: "min-h-10 min-w-10 sm:min-h-9 sm:min-w-9 h-10 w-10 sm:h-9 sm:w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";
