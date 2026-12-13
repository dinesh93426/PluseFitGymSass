"use client";

import React, { useMemo, useState } from "react";
import { KeyRound, Pencil, Plus, Power, ShieldCheck } from "lucide-react";
import { useTenantContext } from "@/hooks/useFilteredData";
import { useGymStore } from "@/store/useGymStore";
import { GymUserAccount, UserRole } from "@/types/gym";
import { StatusBadge } from "@/components/shared/status-badge";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";

const ALL_ROLES: UserRole[] = [
  "Super Admin",
  "Gym Owner",
  "Owner",
  "Branch Manager",
  "Gym Admin",
  "Trainer",
  "Receptionist",
  "Front Desk",
  "Accountant",
];

function UserFormDialog({
  open,
  onOpenChange,
  initial,
  branches,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: GymUserAccount | null;
  branches: { id: string; name: string }[];
  onSave: (payload: Omit<GymUserAccount, "id" | "lastActive">) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "+91 ");
  const [role, setRole] = useState<UserRole>(initial?.role ?? "Branch Manager");
  const [branchScope, setBranchScope] = useState(initial?.branchScope ?? "All Branches");
  const [status, setStatus] = useState<GymUserAccount["status"]>(initial?.status ?? "Active");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      toast.error("Name and email are required.");
      return;
    }
    onSave({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      role,
      branchScope,
      status,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{initial ? `Edit User — ${initial.name}` : "Add Team User Account"}</DialogTitle>
          <DialogDescription>
            Frontend role prototype — backend authorization enforcement required in production.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Full Name *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ananya Deshpande" />
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Work Email *</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ananya@ironpeak.in" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Role</Label>
              <SelectField
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                options={ALL_ROLES.map((r) => ({ label: r, value: r }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Branch Access</Label>
              <SelectField
                value={branchScope}
                onChange={(e) => setBranchScope(e.target.value)}
                options={[
                  { label: "All Branches", value: "All Branches" },
                  ...branches.map((b) => ({ label: b.name, value: b.name })),
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Account Status</Label>
              <SelectField
                value={status}
                onChange={(e) => setStatus(e.target.value as GymUserAccount["status"])}
                options={[
                  { label: "Active", value: "Active" },
                  { label: "Invited", value: "Invited" },
                  { label: "Inactive", value: "Inactive" },
                ]}
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="bg-[#075B55] text-white hover:bg-[#064943]">
              {initial ? "Save Changes" : "Add User"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UsersPermissionsView() {
  const { gymBranches } = useTenantContext();
  const users = useGymStore((s) => s.users);
  const rolePermissions = useGymStore((s) => s.rolePermissions);
  const addUserAccount = useGymStore((s) => s.addUserAccount);
  const updateUserAccount = useGymStore((s) => s.updateUserAccount);
  const updateUserRole = useGymStore((s) => s.updateUserRole);
  const toggleUserActive = useGymStore((s) => s.toggleUserActive);
  const updateRolePermission = useGymStore((s) => s.updateRolePermission);

  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [selectedPermRole, setSelectedPermRole] = useState<UserRole>("Branch Manager");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<GymUserAccount | null>(null);
  const [resetTarget, setResetTarget] = useState<GymUserAccount | null>(null);

  const filteredUsers = useMemo(
    () => users.filter((u) => roleFilter === "all" || u.role === roleFilter),
    [users, roleFilter]
  );

  const permissionRows = rolePermissions[selectedPermRole] ?? [];

  const columns: ColumnDef<GymUserAccount>[] = [
    {
      key: "name",
      header: "User",
      sortable: true,
      sortValue: (u) => u.name,
      render: (u) => (
        <div>
          <p className="font-medium text-[#202C2B]">{u.name}</p>
          <p className="text-xs text-[#84918D]">
            {u.email}
            {u.phone ? ` · ${u.phone}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (u) => (
        <SelectField
          value={u.role}
          onChange={(e) => {
            const v = e.target.value as UserRole;
            updateUserRole(u.id, v);
            toast.success(`${u.name} role updated to ${v}.`);
          }}
          className="h-8 w-[160px] text-xs"
          options={ALL_ROLES.map((r) => ({ label: r, value: r }))}
        />
      ),
    },
    {
      key: "branch",
      header: "Assigned Branch",
      render: (u) => <span className="text-xs text-[#202C2B]">{u.branchScope}</span>,
    },
    {
      key: "lastActive",
      header: "Last Login",
      render: (u) => <span className="text-xs text-[#84918D]">{u.lastActive}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (u) => <StatusBadge status={u.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (u) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            title="Edit user"
            onClick={() => {
              setEditing(u);
              setDialogOpen(true);
            }}
          >
            <Pencil className="h-4 w-4 text-[#84918D]" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Simulated password reset"
            onClick={() => setResetTarget(u)}
          >
            <KeyRound className="h-4 w-4 text-[#075B55]" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={u.status === "Inactive" ? "Activate user" : "Deactivate user"}
            onClick={() => {
              toggleUserActive(u.id);
              toast.success(`${u.name} account ${u.status === "Inactive" ? "activated" : "deactivated"}.`);
            }}
          >
            <Power className="h-4 w-4 text-[#84918D]" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Tabs defaultValue="users" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList className="bg-white border border-[#E4EAE5]">
          <TabsTrigger value="users">Team Accounts ({users.length})</TabsTrigger>
          <TabsTrigger value="permissions">Role Permissions Matrix (14 Modules)</TabsTrigger>
        </TabsList>
        <Badge variant="default">
          RBAC Prototype (Backend Enforcement Required Later)
        </Badge>
      </div>

      <TabsContent value="users" className="space-y-4">
        <DataTable
          data={filteredUsers}
          columns={columns}
          searchPlaceholder="Search team users by name, email, or branch..."
          searchPredicate={(u, q) => `${u.name} ${u.email} ${u.branchScope} ${u.role}`.toLowerCase().includes(q)}
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <SelectField
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="w-[170px]"
                options={[
                  { label: "All Roles", value: "all" },
                  ...ALL_ROLES.map((r) => ({ label: r, value: r })),
                ]}
              />
              <Button
                size="sm"
                className="bg-[#075B55] text-white hover:bg-[#064943]"
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add User
              </Button>
            </div>
          }
        />
      </TabsContent>

      <TabsContent value="permissions" className="space-y-4">
        <Card className="border-[#E4EAE5] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#075B55]" />
              <div>
                <h3 className="text-sm font-semibold text-[#202C2B]">Configure Role Capabilities</h3>
                <p className="text-xs text-[#84918D]">
                  Toggle View, Create, Edit, and Delete rights per module for each role.
                </p>
              </div>
            </div>
            <SelectField
              value={selectedPermRole}
              onChange={(e) => setSelectedPermRole(e.target.value as UserRole)}
              className="w-[200px]"
              options={ALL_ROLES.map((r) => ({ label: r, value: r }))}
            />
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#E4EAE5]">
            <table className="w-full text-sm">
              <thead className="bg-[#EEF2EA] text-xs text-[#84918D]">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Module Category</th>
                  <th className="px-4 py-3 text-center font-medium">View</th>
                  <th className="px-4 py-3 text-center font-medium">Create</th>
                  <th className="px-4 py-3 text-center font-medium">Edit</th>
                  <th className="px-4 py-3 text-center font-medium">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2EA]">
                {permissionRows.map((row) => (
                  <tr key={row.category} className="hover:bg-[#EEF2EA]/70">
                    <td className="px-4 py-3 font-medium text-[#202C2B]">{row.category}</td>
                    {(["view", "create", "edit", "delete"] as const).map((field) => (
                      <td key={field} className="px-4 py-3 text-center">
                        <div className="flex justify-center">
                          <input
                            type="checkbox"
                            checked={row[field]}
                            onChange={(e) => {
                              updateRolePermission(selectedPermRole, row.category, field, e.target.checked);
                              toast.success(`${selectedPermRole} · ${row.category} (${field}) updated.`);
                            }}
                            className="h-4 w-4 rounded border-[#D6E1DA] accent-[#075B55] cursor-pointer"
                            aria-label={`${selectedPermRole} ${row.category} ${field}`}
                          />
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </TabsContent>

      <UserFormDialog
        key={editing?.id ?? (dialogOpen ? "new-usr" : "closed-usr")}
        open={dialogOpen}
        onOpenChange={(o) => {
          setDialogOpen(o);
          if (!o) setEditing(null);
        }}
        initial={editing}
        branches={gymBranches}
        onSave={(payload) => {
          if (editing) {
            updateUserAccount(editing.id, payload);
            toast.success(`Updated user ${payload.name}`);
          } else {
            addUserAccount(payload);
            toast.success(`Added ${payload.name} (${payload.role})`);
          }
          setDialogOpen(false);
          setEditing(null);
        }}
      />

      <Dialog open={Boolean(resetTarget)} onOpenChange={(o) => !o && setResetTarget(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Simulate Password Reset?</DialogTitle>
            <DialogDescription>
              Send a simulated reset link to <strong>{resetTarget?.email}</strong>? No real email or auth mutation occurs in demo mode.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResetTarget(null)}>Cancel</Button>
            <Button
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => {
                if (resetTarget) {
                  toast.success(`Simulated password reset link dispatched to ${resetTarget.email}.`);
                  setResetTarget(null);
                }
              }}
            >
              Send Demo Reset Link
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
