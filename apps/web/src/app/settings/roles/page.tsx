'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '../../../components/app-shell';
import { apiFetch } from '../../../lib/api-client';

interface RoleDto {
  id: string;
  name: string;
  systemRole: string;
  isSystem: boolean;
  permissions: string[];
}

interface PermissionDto {
  code: string;
  module: string;
}

export default function RolesSettingsPage() {
  const queryClient = useQueryClient();
  const { data: roles, isLoading } = useQuery<RoleDto[]>({
    queryKey: ['roles'],
    queryFn: () => apiFetch<RoleDto[]>('/roles'),
  });
  const { data: allPermissions } = useQuery<PermissionDto[]>({
    queryKey: ['roles', 'permissions'],
    queryFn: () => apiFetch<PermissionDto[]>('/roles/permissions'),
  });

  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const activeRole = roles?.find((r) => r.id === selectedRoleId) ?? roles?.[0];

  const updatePerms = useMutation({
    mutationFn: (payload: { roleId: string; permissionCodes: string[] }) =>
      apiFetch(`/roles/${payload.roleId}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ permissionCodes: payload.permissionCodes }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
  });

  const togglePermission = (code: string) => {
    if (!activeRole || (activeRole.systemRole === 'OWNER' && activeRole.isSystem)) return;
    const set = new Set(activeRole.permissions);
    if (set.has(code)) set.delete(code);
    else set.add(code);
    updatePerms.mutate({ roleId: activeRole.id, permissionCodes: Array.from(set) });
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Roles &amp; Permissions</h1>
          <p className="text-sm text-muted-foreground">
            Customize granular RBAC permissions per account. All changes are recorded in Audit Logs.
          </p>
        </div>

        {isLoading ? (
          <div className="h-48 animate-pulse rounded-lg border bg-muted" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-2">
              {roles?.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => setSelectedRoleId(role.id)}
                  className={`flex w-full items-center justify-between rounded-lg border p-4 text-start ${
                    activeRole?.id === role.id ? 'border-primary bg-primary/5' : 'bg-card'
                  }`}
                >
                  <div>
                    <div className="font-semibold">{role.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {role.permissions.length} permissions
                    </div>
                  </div>
                  {role.isSystem && (
                    <span className="rounded bg-muted px-2 py-0.5 text-xs">System</span>
                  )}
                </button>
              ))}
            </div>

            <div className="rounded-lg border bg-card p-5 lg:col-span-2">
              {activeRole && (
                <>
                  <div className="mb-4 flex items-center justify-between border-b pb-3">
                    <h2 className="font-semibold">{activeRole.name} Permissions</h2>
                    {activeRole.systemRole === 'OWNER' && activeRole.isSystem && (
                      <span className="text-xs text-muted-foreground">
                        System OWNER always retains full access
                      </span>
                    )}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {allPermissions?.map((perm) => {
                      const checked = activeRole.permissions.includes(perm.code);
                      const locked = activeRole.systemRole === 'OWNER' && activeRole.isSystem;
                      return (
                        <label
                          key={perm.code}
                          className="flex min-h-[40px] items-center gap-2 rounded border px-3 py-1.5 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked || updatePerms.isPending}
                            onChange={() => togglePermission(perm.code)}
                          />
                          <span className="font-mono">{perm.code}</span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

