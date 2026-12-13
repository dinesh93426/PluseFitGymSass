import * as React from "react";
import { cn } from "@/lib/utils";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex min-h-[80px] w-full rounded-xl border border-[#D6E1DA] bg-white px-3 py-2 text-sm text-[#202C2B] placeholder:text-[#A3ADA8] transition-colors focus-visible:outline-none focus-visible:border-[#075B55] focus-visible:ring-2 focus-visible:ring-[#075B55]/15 disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";
