"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExpensesPnlView } from "@/components/admin/expenses-pnl-view";
import { InventoryView } from "@/components/admin/inventory-view";
import { EquipmentMaintenanceView } from "@/components/admin/equipment-view";

export default function ExpensesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses, P&L, Inventory & Equipment"
        description="Manage operating expenses, Profit & Loss summary, retail/gym stock movements, and equipment maintenance schedules (Demo Data)."
      />
      <Tabs defaultValue="expenses" className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-white border border-[#E4EAE5] p-1">
          <TabsTrigger value="expenses">Expenses & P&L</TabsTrigger>
          <TabsTrigger value="inventory">Inventory Management</TabsTrigger>
          <TabsTrigger value="equipment">Equipment & Maintenance</TabsTrigger>
        </TabsList>
        <TabsContent value="expenses">
          <ExpensesPnlView />
        </TabsContent>
        <TabsContent value="inventory">
          <InventoryView />
        </TabsContent>
        <TabsContent value="equipment">
          <EquipmentMaintenanceView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
