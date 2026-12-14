"use client";

import React from "react";
import {
  Check,
  Copy,
  Edit2,
  MoreVertical,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MembershipPlan } from "@/types/gym";
import { formatINR } from "@/lib/format";

export function MembershipPlanCard({
  plan,
  onEdit,
  onDuplicate,
  onToggleActive,
  onDelete,
  onViewSubscribers,
  isBusy = false,
}: {
  plan: MembershipPlan;
  onEdit: (plan: MembershipPlan) => void;
  onDuplicate: (plan: MembershipPlan) => void;
  onToggleActive: (plan: MembershipPlan) => void;
  onDelete: (plan: MembershipPlan) => void;
  onViewSubscribers: (plan: MembershipPlan) => void;
  isBusy?: boolean;
}) {
  const durationLabel = plan.durationValue
    ? `${plan.durationValue} ${plan.durationUnit ?? "months"}`
    : `${plan.durationMonths} ${plan.durationMonths === 1 ? "month" : "months"}`;

  const hasDiscount = (plan.originalPriceInr ?? 0) > plan.priceInr;

  return (
    <Card className={`flex flex-col justify-between ${!plan.isActive ? "opacity-75 bg-[#EEF2EA]" : ""}`}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <CardTitle className="text-base">{plan.name}</CardTitle>
              {plan.isPopular && <Badge variant="default">Popular</Badge>}
              <Badge variant={plan.isActive ? "success" : "neutral"}>
                {plan.isActive ? "Active" : "Inactive"}
              </Badge>
            </div>
            <CardDescription className="mt-1 font-mono text-[11px]">
              {plan.code} · {plan.category ?? "Standard"} · {durationLabel} · {plan.accessScope}
            </CardDescription>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Switch
              checked={plan.isActive}
              onCheckedChange={() => onToggleActive(plan)}
              disabled={isBusy}
              aria-label={`Toggle ${plan.name}`}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="h-8 w-8">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-44">
                <DropdownMenuItem onClick={() => onEdit(plan)} disabled={isBusy}>
                  <Edit2 className="h-3.5 w-3.5" />
                  Edit Plan
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onDuplicate(plan)} disabled={isBusy}>
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate Plan
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onViewSubscribers(plan)} disabled={isBusy}>
                  <Users className="h-3.5 w-3.5" />
                  View Subscribers
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => onDelete(plan)}
                  disabled={isBusy}
                  className="text-[#D96C6C] focus:bg-[#F9EBEB] focus:text-[#D96C6C]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Plan
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-[#202C2B] tabular-nums">
            {formatINR(plan.priceInr)}
          </span>
          {hasDiscount && (
            <span className="text-xs text-[#A3ADA8] line-through tabular-nums">
              {formatINR(plan.originalPriceInr ?? 0)}
            </span>
          )}
          <span className="text-[11px] text-[#84918D]">+{plan.gstPct}% GST</span>
        </div>

        <p className="text-xs text-[#84918D] line-clamp-2">{plan.description}</p>

        {/* Permissions Grid */}
        <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            {plan.personalTrainingAccess ? (
              <Check className="h-3.5 w-3.5 text-[#27845C]" />
            ) : (
              <X className="h-3.5 w-3.5 text-[#A3ADA8]" />
            )}
            <span>PT Access ({plan.ptSessionsIncluded})</span>
          </div>
          <div className="flex items-center gap-1.5">
            {plan.groupClassAccess !== false ? (
              <Check className="h-3.5 w-3.5 text-[#27845C]" />
            ) : (
              <X className="h-3.5 w-3.5 text-[#A3ADA8]" />
            )}
            <span>Group Classes</span>
          </div>
          <div className="flex items-center gap-1.5">
            {plan.freezeAvailable !== false && plan.freezeLimitDays > 0 ? (
              <Check className="h-3.5 w-3.5 text-[#27845C]" />
            ) : (
              <X className="h-3.5 w-3.5 text-[#A3ADA8]" />
            )}
            <span>Freeze ({plan.freezeLimitDays}d)</span>
          </div>
          <div className="flex items-center gap-1.5">
            {plan.transferAvailable !== false ? (
              <Check className="h-3.5 w-3.5 text-[#27845C]" />
            ) : (
              <X className="h-3.5 w-3.5 text-[#A3ADA8]" />
            )}
            <span>Branch Transfer</span>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-[#84918D]">
            Active Subscribers: <strong className="text-[#202C2B] tabular-nums">{plan.activeSubscribers}</strong>
          </span>
          <Button size="sm" variant="outline" onClick={() => onViewSubscribers(plan)}>
            Subscribers
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
