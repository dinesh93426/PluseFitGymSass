"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { UsersPermissionsView } from "@/components/admin/users-permissions-view";

export default function UsersPermissionsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & Role-Based Access"
        description="Manage staff logins, assign branch scopes, simulate password resets, and configure 14-module role permissions."
      />
      <UsersPermissionsView />
    </div>
  );
}
