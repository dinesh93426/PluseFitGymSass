import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        "flex h-9 w-full rounded-xl border border-[#D6E1DA] bg-white px-3 py-1.5 text-sm text-[#202C2B] placeholder:text-[#A3ADA8] transition-colors focus-visible:outline-none focus-visible:border-[#075B55] focus-visible:ring-2 focus-visible:ring-[#075B55]/15 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";
