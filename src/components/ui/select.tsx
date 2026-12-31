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
            "app-select min-h-11 sm:min-h-10 h-11 sm:h-10 w-full appearance-none rounded-full border border-[#D7E2EE] bg-white/85 pl-4 pr-9 text-base sm:text-sm text-[#111111] transition-colors focus:border-[#7C9AB3] focus:outline-none focus:ring-2 focus:ring-[#7C9AB3]/20 disabled:opacity-50 cursor-pointer [&>option]:bg-white [&>option]:text-[#111111]",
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
