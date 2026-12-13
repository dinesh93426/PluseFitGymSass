"use client";

import React from "react";
import Link from "next/link";
import { Award, Dumbbell, Users, Wallet } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PayrollManagementView, TrainerCommissionsView } from "@/components/team/payroll-and-commissions";

export default function PayrollPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll & Trainer Commissions"
        description="Automated monthly payroll calculation combining basic pay, allowances, PT commissions, and deductions (Demo)."
        actions={
          <div className="flex gap-2">
            <Link href="/staff">
              <Button variant="outline">
                <Users className="h-4 w-4 text-[#075B55]" />
                Staff Directory
              </Button>
            </Link>
            <Link href="/trainers">
              <Button variant="outline">
                <Dumbbell className="h-4 w-4 text-[#075B55]" />
                Trainers
              </Button>
            </Link>
          </div>
        }
      />

      <Tabs defaultValue="payroll" className="space-y-5">
        <TabsList>
          <TabsTrigger value="payroll" className="gap-1.5">
            <Wallet className="h-3.5 w-3.5" />
            Payroll Dashboard &amp; Ledger
          </TabsTrigger>
          <TabsTrigger value="commissions" className="gap-1.5">
            <Award className="h-3.5 w-3.5" />
            Trainer Commission Management
          </TabsTrigger>
        </TabsList>

        <TabsContent value="payroll">
          <PayrollManagementView />
        </TabsContent>

        <TabsContent value="commissions">
          <TrainerCommissionsView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
