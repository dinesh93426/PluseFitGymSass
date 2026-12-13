"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectFieldProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  options: { label: string; value: string }[];
}

export const SelectField = React.forwardRef<HTMLSelectElement, SelectFieldProps>(
  ({ className, options, ...props }, ref) => {
    const isLightText = className?.includes("text-white");
    return (
      <div className="relative">
        <select
          ref={ref}
          className={cn(
            "h-9 w-full appearance-none rounded-xl border border-[#D6E1DA] bg-white pl-3 pr-8 text-sm text-[#202C2B] transition-colors focus:border-[#075B55] focus:outline-none focus:ring-2 focus:ring-[#075B55]/15 disabled:opacity-50 cursor-pointer [&>option]:bg-white [&>option]:text-[#202C2B]",
            className
          )}
          {...props}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className={cn(
            "pointer-events-none absolute right-2.5 top-2.5 h-4 w-4",
            isLightText ? "text-[#A8D5C8]" : "text-[#84918D]"
          )}
        />
      </div>
    );
  }
);
SelectField.displayName = "SelectField";
