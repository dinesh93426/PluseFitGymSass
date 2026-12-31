import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        "app-input flex min-h-11 sm:min-h-10 h-11 sm:h-10 w-full rounded-full border border-[#D7E2EE] bg-white/85 px-4 py-1.5 text-base sm:text-sm text-[#111111] placeholder:text-[#687B8F] transition-colors focus-visible:outline-none focus-visible:border-[#7C9AB3] focus-visible:ring-2 focus-visible:ring-[#7C9AB3]/20 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";
