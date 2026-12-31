"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "app-tabs-list inline-flex w-full sm:w-auto max-w-full overflow-x-auto flex-nowrap sm:flex-wrap items-center gap-1 rounded-2xl sm:rounded-full border border-white/70 bg-white/70 p-1 text-[#607387] shadow-sm",
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "app-tabs-trigger inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-all cursor-pointer data-[state=active]:bg-[#E6FF3D] data-[state=active]:text-[#111111] data-[state=active]:font-semibold data-[state=active]:shadow-none hover:text-[#111111]",
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("mt-4 focus-visible:outline-none", className)} {...props} />;
}
