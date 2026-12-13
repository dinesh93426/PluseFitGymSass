"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { adminRequest } from "@/lib/api";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { useAdminResource } from "@/hooks/use-admin-resource";
import {
  ErrorState,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  TextInput,
  formatDate,
} from "@/components/admin-ui";

interface AdminSession {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
}

function GlobalMaintenanceSettings() {
  const { data, loading, error, reload } = useAdminResource<{ enabled: boolean; message: string }>("/admin/settings/maintenance");
  const [enabledOverride, setEnabledOverride] = useState<boolean | null>(null);
  const [messageOverride, setMessageOverride] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const enabled = enabledOverride ?? data?.enabled ?? false;
  const message = messageOverride ?? data?.message ?? "";

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setSaveError("");
    setNotice("");
    try {
      await adminRequest("/admin/settings/maintenance", {
        method: "PUT",
        body: { enabled, message },
      });
      setEnabledOverride(null);
      setMessageOverride(null);
      setNotice("Platform maintenance settings updated and audited.");
      await reload();
    } catch (requestError) {
      setSaveError(requestError instanceof Error ? requestError.message : "Could not update maintenance settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="Platform maintenance mode" description="This platform-wide switch is managed only from the separate FitBoat admin application.">
      {loading ? <div className="p-5 text-sm text-[#718587]">Loading maintenance settings…</div> : (
        <form onSubmit={(event) => void save(event)} className="space-y-4 p-5">
          {error && <ErrorState message={error} onRetry={() => void reload()} />}
          {saveError && <ErrorState message={saveError} />}
          {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</p>}
          <label className="flex items-center gap-2 text-xs font-medium text-[#466264]">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabledOverride(event.target.checked)} />
            Enable maintenance mode for gym portal access
          </label>
          <Field label="Maintenance notice">
            <TextInput value={message} minLength={3} maxLength={500} required onChange={(event) => setMessageOverride(event.target.value)} />
          </Field>
          <PrimaryButton type="submit" disabled={saving || Boolean(error)}>{saving ? "Saving…" : "Save platform setting"}</PrimaryButton>
        </form>
      )}
    </Panel>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, logout } = useAdminAuth();
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await adminRequest<{ sessions: AdminSession[] }>("/admin/auth/sessions");
      setSessions(response.sessions);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load active sessions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const revoke = async (session: AdminSession) => {
    if (!window.confirm("Revoke this admin session? The device will need to sign in again.")) return;
    try {
      await adminRequest(`/admin/auth/sessions/${session.id}`, { method: "DELETE" });
      if (session.id === user?.sessionId) {
        await logout();
        router.replace("/login");
        return;
      }
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not revoke session.");
    }
  };

  return (
    <>
      <PageHeader title="Account & security" description="Review your FitBoat platform-admin identity and revoke active sessions." />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => void load()} /></div>}
      <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
        <Panel title="Signed-in administrator" description="Platform-only identity; separate from gym organization accounts.">
          <div className="space-y-3 p-5 text-xs">
            <div><p className="text-[#91a0a0]">Name</p><p className="mt-1 font-semibold text-[#29494a]">{user?.fullName}</p></div>
            <div><p className="text-[#91a0a0]">Email</p><p className="mt-1 font-semibold text-[#29494a]">{user?.email}</p></div>
            <div><p className="text-[#91a0a0]">Role</p><p className="mt-1 font-semibold text-[#29494a]">{user?.role.replaceAll("_", " ")}</p></div>
            <PrimaryButton onClick={() => router.push("/change-password")}>Change password</PrimaryButton>
          </div>
        </Panel>
        <Panel title="Active sessions" description="Revoke any device you no longer recognize.">
          {loading ? <div className="p-8 text-sm text-[#718587]">Loading sessions…</div> : sessions.length === 0 ? <EmptyState>No active admin sessions.</EmptyState> : (
            <div className="divide-y">
              {sessions.map((session) => (
                <div key={session.id} className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0 text-xs">
                    <p className="font-semibold text-[#355355]">{session.id === user?.sessionId ? "This device" : session.userAgent ?? "Unknown device"}</p>
                    <p className="mt-1 break-all text-[10px] text-[#829394]">{session.id === user?.sessionId ? session.userAgent ?? "Current browser session" : session.userAgent ?? "Unknown browser"} · IP {session.ipAddress ?? "unavailable"}</p>
                    <p className="mt-1 text-[10px] text-[#91a0a0]">Created {formatDate(session.createdAt)} · expires {formatDate(session.expiresAt)}</p>
                  </div>
                  <button type="button" onClick={() => void revoke(session)} className="self-start rounded-lg border px-3 py-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 sm:self-auto">Revoke</button>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      {user?.role === "SUPER_ADMIN" && <div className="mt-5"><GlobalMaintenanceSettings /></div>}
    </>
  );
}
