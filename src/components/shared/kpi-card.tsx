import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, LucideIcon, TrendingDown, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  title: string;
  value: string | number;
  delta?: string;
  deltaType?: "up" | "down" | "neutral";
  subtitle?: string;
  icon: LucideIcon;
  accent?: boolean;
  compactValue?: boolean;
  href?: string;
}

export function KpiCard({
  title,
  value,
  delta,
  deltaType = "up",
  subtitle,
  icon: Icon,
  accent = false,
  compactValue = false,
  href,
}: KpiCardProps) {
  const cardBody = (
    <Card
      className={cn(
        "app-kpi-card p-4.5 transition-all duration-150",
        compactValue && "app-kpi-card-compact",
        href
          ? "group cursor-pointer hover:border-[#A8D5C8] hover:shadow-[0_6px_18px_rgba(7,91,85,0.08)] hover:-translate-y-0.5"
          : "hover:border-[#D6E1DA]"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <p className="text-xs font-medium text-[#84918D] truncate">{title}</p>
            {href && (
              <ArrowUpRight className="h-3 w-3 text-[#A3ADA8] opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-[#075B55]" />
            )}
          </div>
          <p className="mt-1.5 text-[24px] font-bold tracking-tight text-[#202C2B] tabular-nums leading-tight">
            {value}
          </p>
        </div>
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors",
            accent
              ? "border-[#A8D5C8] bg-[#DCECE5] text-[#075B55]"
              : "border-[#DCECE5] bg-[#E8F3EF] text-[#075B55]"
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      {(delta || subtitle) && (
        <div className="mt-3 flex items-center gap-1.5 text-xs">
          {delta && (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums shrink-0",
                deltaType === "up" && "bg-[#E8F3EF] text-[#27845C]",
                deltaType === "down" && "bg-[#F2D77A]/35 text-[#7A5E0B]",
                deltaType === "neutral" && "bg-[#EEF2EA] text-[#84918D]"
              )}
            >
              {deltaType === "up" && <TrendingUp className="h-3 w-3" />}
              {deltaType === "down" && <TrendingDown className="h-3 w-3" />}
              {delta}
            </span>
          )}
          {subtitle && <span className="text-[#84918D] truncate text-[11px]">{subtitle}</span>}
        </div>
      )}
    </Card>
  );

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none">
        {cardBody}
      </Link>
    );
  }

  return cardBody;
}
