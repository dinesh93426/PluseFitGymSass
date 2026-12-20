"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, Plus, Power, ShieldCheck } from "lucide-react";
import { useTenantContext } from "@/hooks/useFilteredData";
import { useGymStore } from "@/store/useGymStore";
import { useAuthStore } from "@/store/useAuthStore";
import { GymUserAccount, UserRole } from "@/types/gym";
import { organizationsService } from "@/services/organizations.service";
import { mapGymUser } from "@/lib/backend-mappers";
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

const ALL_ROLES: Array<{ label: UserRole; slug: string }> = [
  { label: "Gym Owner", slug: "GYM_OWNER" },
  { label: "Gym Admin", slug: "GYM_ADMIN" },
  { label: "Branch Manager", slug: "BRANCH_MANAGER" },
  { label: "Trainer", slug: "TRAINER" },
  { label: "Receptionist", slug: "RECEPTIONIST" },
  { label: "Accountant", slug: "ACCOUNTANT" },
];

function UserFormDialog({
  open,
  onOpenChange,
  branches,
  onSave,
  saving,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  branches: { id: string; name: string }[];
  onSave: (payload: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    roleSlugs: string[];
    branchIds: string[];
    allBranchesAccess: boolean;
  }) => Promise<void>;
  saving: boolean;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [roleSlug, setRoleSlug] = useState("BRANCH_MANAGER");
  const [branchScope, setBranchScope] = useState(branches[0]?.id ?? "");
  const branchOnly = roleSlug === "BRANCH_MANAGER" || roleSlug === "TRAINER";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      toast.error("Name and email are required.");
      return;
    }
    if (
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password) ||
      password.length < 8 ||
      password.length > 72
    ) {
      toast.error("Password must be 8 to 72 characters and include uppercase, lowercase, and a number.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    if (branchOnly && !branchScope) {
      toast.error("Select the branch this user can access.");
      return;
    }
    await onSave({
      fullName: name.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      password,
      roleSlugs: [roleSlug],
      branchIds: branchScope === "all" ? [] : [branchScope],
      allBranchesAccess: branchScope === "all",
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Add Team User Account</DialogTitle>
          <DialogDescription>
            Branch managers and trainers can only access the branch assigned to their account.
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
          <div className="space-y-1.5">
            <Label>Initial Password *</Label>
            <Input
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="text-xs text-[#84918D]">Use at least 8 characters with uppercase, lowercase, and a number.</p>
          </div>
          <div className="space-y-1.5">
            <Label>Confirm Password *</Label>
            <Input
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Role</Label>
              <SelectField
                value={roleSlug}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  setRoleSlug(nextRole);
                  if (nextRole === "GYM_OWNER") {
                    setBranchScope("all");
                  }
                  if (
                    (nextRole === "BRANCH_MANAGER" || nextRole === "TRAINER") &&
                    branchScope === "all"
                  ) {
                    setBranchScope(branches[0]?.id ?? "");
                  }
                }}
                options={ALL_ROLES.map((r) => ({ label: r.label, value: r.slug }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{branchOnly ? "Assigned Branch *" : "Branch Access"}</Label>
              <SelectField
                value={branchScope}
                onChange={(e) => setBranchScope(e.target.value)}
                options={[
                  ...(!branchOnly ? [{ label: "All Branches", value: "all" }] : []),
                  ...branches.map((b) => ({ label: b.name, value: b.id })),
                ]}
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving} className="bg-[#075B55] text-white hover:bg-[#064943]">
              {saving ? "Creating..." : "Create Account"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SetUserPasswordDialog({
  user,
  onOpenChange,
  onSave,
  saving,
}: {
  user: GymUserAccount;
  onOpenChange: (open: boolean) => void;
  onSave: (password: string) => Promise<void>;
  saving: boolean;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password) ||
      password.length < 8 ||
      password.length > 72
    ) {
      toast.error("Password must be 8 to 72 characters and include uppercase, lowercase, and a number.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    await onSave(password);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Set Password for {user.name}</DialogTitle>
          <DialogDescription>
            Set a password here; no email or reset link will be sent. Share the new password securely.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>New Password *</Label>
            <Input
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="text-xs text-[#84918D]">
              Use 8 to 72 characters with uppercase, lowercase, and a number.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>Confirm Password *</Label>
            <Input
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="bg-[#075B55] text-white hover:bg-[#064943]">
              {saving ? "Saving..." : "Set Password"}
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
  const currentUserId = useAuthStore((s) => s.user?.id);
  const isGymOwner = useAuthStore((s) => s.user?.roles.includes("GYM_OWNER") ?? false);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passwordUser, setPasswordUser] = useState<GymUserAccount | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const refreshUsers = useCallback(async () => {
    if (!isAuthenticated || !hasPermission("users.view")) {
      setUsersLoading(false);
      return;
    }
    setUsersLoading(true);
    setUsersError(null);
    try {
      const backendUsers = await organizationsService.listUsers();
      useGymStore.setState({ users: backendUsers.map((user) => mapGymUser({ ...user })) });
    } catch (error) {
      setUsersError(error instanceof Error ? error.message : "Could not load team accounts.");
    } finally {
      setUsersLoading(false);
    }
  }, [hasPermission, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !hasPermission("users.view")) return;
    let active = true;
    organizationsService
      .listUsers()
      .then((backendUsers) => {
        if (active) {
          useGymStore.setState({ users: backendUsers.map((user) => mapGymUser({ ...user })) });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setUsersError(error instanceof Error ? error.message : "Could not load team accounts.");
        }
      })
      .finally(() => {
        if (active) setUsersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasPermission, isAuthenticated]);

  const filteredUsers = useMemo(
    () => users.filter((u) => roleFilter === "all" || u.role === roleFilter),
    [users, roleFilter]
  );

  const columns: ColumnDef<GymUserAccount>[] = [
    {
      key: "name",
      header: "User",
      sortable: true,
      sortValue: (u) => u.name,
      render: (u) => (
        <div>
          <p className="font-medium text-white">{u.name}</p>
          <p className="text-xs text-[#B8C4C0]">
            {u.email}
            {u.phone ? ` · ${u.phone}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (u) => <span className="text-xs font-medium text-[#E4EAE5]">{u.role}</span>,
    },
    {
      key: "branch",
      header: "Assigned Branch",
      render: (u) => <span className="text-xs font-medium text-[#E4EAE5]">{u.branchScope}</span>,
    },
    {
      key: "lastActive",
      header: "Last Login",
      render: (u) => <span className="text-xs text-[#B8C4C0]">{u.lastActive}</span>,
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
            disabled={
              !hasPermission("users.edit") ||
              updatingUserId === u.id ||
              u.id === currentUserId
            }
            title={u.status === "Inactive" ? "Activate user" : "Deactivate user"}
            onClick={async () => {
              setUpdatingUserId(u.id);
              try {
                await organizationsService.updateUser(u.id, {
                  status: u.status === "Inactive" ? "ACTIVE" : "INACTIVE",
                });
                await refreshUsers();
                toast.success(`${u.name} account ${u.status === "Inactive" ? "activated" : "deactivated"}.`);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not update this account.");
              } finally {
                setUpdatingUserId(null);
              }
            }}
          >
            <Power className="h-4 w-4 text-[#C8D3CF]" />
          </Button>
          {isGymOwner && u.role !== "Gym Owner" && (
            <Button
              variant="ghost"
              size="icon"
              disabled={passwordSaving || u.id === currentUserId}
              title="Set password in the app; no email will be sent"
              onClick={() => setPasswordUser(u)}
            >
              <KeyRound className="h-4 w-4 text-[#A8D5C8]" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <Tabs defaultValue="users" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList className="bg-white border border-[#E4EAE5]">
          <TabsTrigger value="users">Team Accounts ({users.length})</TabsTrigger>
          <TabsTrigger value="access">Branch Access</TabsTrigger>
        </TabsList>
        <Badge variant="default">Branch-scoped access enforced by the server</Badge>
      </div>

      <TabsContent value="users" className="space-y-4">
        {usersError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <span>Could not load team accounts: {usersError}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void refreshUsers()}>
              Retry
            </Button>
          </div>
        )}
        <DataTable
          data={filteredUsers}
          columns={columns}
          emptyMessage={
            usersLoading
              ? "Loading team accounts..."
              : usersError
                ? "Team accounts could not be loaded. Retry to fetch them again."
                : "No team accounts have been created yet."
          }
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
                  ...ALL_ROLES.map((r) => ({ label: r.label, value: r.label })),
                ]}
              />
              {hasPermission("users.create") && (
                <Button
                  size="sm"
                  className="bg-[#075B55] text-white hover:bg-[#064943]"
                  disabled={gymBranches.length === 0}
                  onClick={() => setDialogOpen(true)}
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  Add User
                </Button>
              )}
            </div>
          }
        />
      </TabsContent>

      <TabsContent value="access" className="space-y-4">
        <Card className="border-[#E4EAE5] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-[#075B55]" />
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[#202C2B]">Role and branch boundaries</h3>
              <p className="text-sm text-[#52615C]">
                Gym owners can manage the full organization. A branch manager or trainer account must be assigned to exactly one branch.
                The server limits branch listings and gym records to that assignment, even if an account is sent an all-branches setting.
              </p>
            </div>
          </div>
        </Card>
      </TabsContent>

      <UserFormDialog
        key={dialogOpen ? "new-user" : "closed-user"}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        branches={gymBranches}
        saving={saving}
        onSave={async (payload) => {
          if (!isAuthenticated) {
            toast.error("Sign in to create a team account.");
            return;
          }
          setSaving(true);
          try {
            const created = await organizationsService.createUser(payload);
            await refreshUsers();
            const createdAccount = mapGymUser({ ...created });
            toast.success(`Created ${createdAccount.name}'s ${createdAccount.role} account.`);
            setDialogOpen(false);
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not create this account.");
          } finally {
            setSaving(false);
          }
        }}
      />
      {passwordUser && (
        <SetUserPasswordDialog
          key={passwordUser.id}
          user={passwordUser}
          onOpenChange={(open) => {
            if (!open) setPasswordUser(null);
          }}
          saving={passwordSaving}
          onSave={async (password) => {
            if (!isAuthenticated || !isGymOwner) {
              toast.error("Only a signed-in Gym Owner can set another user's password.");
              return;
            }
            setPasswordSaving(true);
            try {
              await organizationsService.setUserPassword(passwordUser.id, password);
              toast.success(`${passwordUser.name}'s password was updated. No email was sent.`);
              setPasswordUser(null);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not update this password.");
            } finally {
              setPasswordSaving(false);
            }
          }}
        />
      )}
    </Tabs>
  );
}
