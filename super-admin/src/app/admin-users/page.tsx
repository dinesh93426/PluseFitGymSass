"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { adminRequest } from "@/lib/api";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  SelectInput,
  TableCell,
  TableHead,
  TextInput,
  formatDate,
} from "@/components/admin-ui";

const adminRoles = ["SUPER_ADMIN", "OPERATIONS_ADMIN", "BILLING_ADMIN", "SUPPORT_ADMIN", "VIEWER"];

interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  status: string;
  role: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export default function AdminUsersPage() {
  const { user: currentUser } = useAdminAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("VIEWER");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await adminRequest<AdminUser[]>("/admin/users");
      setUsers(result);
      setRoles(Object.fromEntries(result.map((item) => [item.id, item.role])));
      setStatuses(Object.fromEntries(result.map((item) => [item.id, item.status])));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load platform admin users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const createUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await adminRequest("/admin/users", { method: "POST", body: { fullName: fullName.trim(), email: email.trim(), password, role } });
      setFullName("");
      setEmail("");
      setPassword("");
      setNotice("Platform admin created. They must change this temporary password at first sign-in.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create platform admin.");
    } finally {
      setSaving(false);
    }
  };

  const saveUser = async (target: AdminUser) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await adminRequest(`/admin/users/${target.id}`, { method: "PATCH", body: { role: roles[target.id], status: statuses[target.id] } });
      setNotice(`Updated access for ${target.email}.`);
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update admin access.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Platform admin users" description="Provision internal FitBoat accounts and control platform-level roles. Gym users cannot be granted access through tenant roles." />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => void load()} /></div>}
      {notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</p>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <Panel title="Authorized administrators" description="Role and account state are checked by the backend on every protected request.">
          {loading ? <div className="p-8 text-sm text-[#718587]">Loading admin users…</div> : !users.length ? <EmptyState>No platform admin accounts found.</EmptyState> : (
            <DataTable>
              <thead><tr><TableHead>Administrator</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead><TableHead>Password / last login</TableHead><TableHead>Access</TableHead></tr></thead>
              <tbody>{users.map((target) => (
                <tr key={target.id}>
                  <TableCell><p className="font-semibold">{target.fullName}{target.id === currentUser?.id ? " (you)" : ""}</p><p className="mt-1 text-[10px] text-[#91a0a0]">{target.email}</p></TableCell>
                  <TableCell><SelectInput disabled={target.id === currentUser?.id} value={roles[target.id] ?? target.role} onChange={(event) => setRoles((current) => ({ ...current, [target.id]: event.target.value }))}>{adminRoles.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</SelectInput></TableCell>
                  <TableCell><SelectInput disabled={target.id === currentUser?.id} value={statuses[target.id] ?? target.status} onChange={(event) => setStatuses((current) => ({ ...current, [target.id]: event.target.value }))}>{["ACTIVE", "INVITED", "INACTIVE"].map((item) => <option key={item} value={item}>{item}</option>)}</SelectInput></TableCell>
                  <TableCell><p>{target.mustChangePassword ? "Password change required" : "Password set"}</p><p className="mt-1 text-[10px] text-[#91a0a0]">Last login: {formatDate(target.lastLoginAt)}</p></TableCell>
                  <TableCell><PrimaryButton disabled={saving || target.id === currentUser?.id} onClick={() => void saveUser(target)}>Save</PrimaryButton></TableCell>
                </tr>
              ))}</tbody>
            </DataTable>
          )}
        </Panel>
        <Panel title="Create internal admin" description="The initial SUPER_ADMIN should be provisioned by the protected bootstrap script.">
          <form onSubmit={(event) => void createUser(event)} className="space-y-4 p-5">
            <Field label="Full name"><TextInput required minLength={2} value={fullName} onChange={(event) => setFullName(event.target.value)} /></Field>
            <Field label="Admin email"><TextInput type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
            <Field label="Temporary password (12+ characters)"><TextInput type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
            <Field label="Role"><SelectInput className="w-full" value={role} onChange={(event) => setRole(event.target.value)}>{adminRoles.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</SelectInput></Field>
            <PrimaryButton type="submit" disabled={saving}>{saving ? "Creating…" : "Create platform admin"}</PrimaryButton>
          </form>
        </Panel>
      </div>
    </>
  );
}
