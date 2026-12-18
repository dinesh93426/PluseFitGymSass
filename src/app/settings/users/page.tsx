"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { UsersPermissionsView } from "@/components/admin/users-permissions-view";

export default function UsersPermissionsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & Role-Based Access"
        description="Create staff accounts and assign branch-specific access for trainers and branch managers."
      />
      <UsersPermissionsView />
    </div>
  );
}
