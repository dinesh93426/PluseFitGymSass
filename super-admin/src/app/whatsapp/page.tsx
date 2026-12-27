"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Coins,
  MessageSquareText,
  PauseCircle,
  Phone,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { adminRequest } from "@/lib/api";
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  MetricCard,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SelectInput,
  StatusBadge,
  TableCell,
  TableHead,
  TextInput,
  formatCurrency,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

interface GymWhatsAppRow {
  organizationId: string;
  organizationName: string;
  organizationStatus: string;
  ownerEmail: string;
  connection: {
    id: string;
    onboardingMode: string;
    coexistenceEnabled: boolean;
    businessId: string | null;
    wabaId: string;
    phoneNumberId: string;
    displayPhoneNumber: string;
    verifiedBusinessName: string;
    phoneVerified: boolean;
    status: string;
    messagingPaused: boolean;
    pauseReason: string | null;
    lastConnectedAt: string | null;
  } | null;
  walletBalance: number;
  totalCredited: number;
  totalDebited: number;
  autoPaused: boolean;
  adminSuspended: boolean;
  pauseReason: string | null;
  messagesSent: number;
  successfulMessages: number;
  failedMessages: number;
  queuedMessages: number;
  metaExpenditureInr: number;
}

interface WhatsAppOverviewResponse {
  summary: {
    totalConnectedGyms: number;
    activeWhatsappNumbers: number;
    totalMessagesSent: number;
    successfulMessages: number;
    failedMessages: number;
    totalMetaExpenditureInr: number;
    totalCreditsCollected: number;
    totalCreditsConsumed: number;
  };
  gyms: GymWhatsAppRow[];
}

interface AdminMessageLog {
  id: string;
  organizationId: string;
  direction: string;
  recipientPhone: string;
  senderPhone: string | null;
  templateName: string | null;
  status: string;
  creditsCharged: number;
  metaEstimatedCostInr: number;
  metaActualCostInr: number | null;
  errorMessage: string | null;
  createdAt: string;
  organization?: { id: string; name: string };
  member?: { id: string; fullName: string; memberCode: string } | null;
}

interface AdminWalletTransaction {
  id: string;
  organizationId: string;
  type: string;
  amountCredits: number;
  previousBalance: number;
  newBalance: number;
  metaCostInr: number | null;
  reason: string;
  createdAt: string;
  organization?: { id: string; name: string };
}

export default function SuperAdminWhatsAppPage() {
  const { user } = useAdminAuth();
  const canManageCredits = ["SUPER_ADMIN", "BILLING_ADMIN"].includes(user?.role ?? "");
  const canSuspend = ["SUPER_ADMIN", "OPERATIONS_ADMIN", "SUPPORT_ADMIN"].includes(user?.role ?? "");

  const [tab, setTab] = useState<"gyms" | "messages" | "transactions">("gyms");
  const [search, setSearch] = useState("");
  const [overview, setOverview] = useState<WhatsAppOverviewResponse | null>(null);
  const [messages, setMessages] = useState<AdminMessageLog[]>([]);
  const [transactions, setTransactions] = useState<AdminWalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Credit form state
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [creditAction, setCreditAction] = useState<"ADD" | "DEDUCT">("ADD");
  const [amountCredits, setAmountCredits] = useState("100");
  const [creditReason, setCreditReason] = useState("");
  const [submittingCredit, setSubmittingCredit] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const [ov, msgs, txns] = await Promise.all([
        adminRequest<WhatsAppOverviewResponse>(`/admin/whatsapp/overview${q}`),
        adminRequest<{ items: AdminMessageLog[] }>("/admin/whatsapp/messages?limit=40"),
        adminRequest<{ items: AdminWalletTransaction[] }>("/admin/whatsapp/transactions?limit=40"),
      ]);
      setOverview(ov);
      setMessages(msgs.items ?? []);
      setTransactions(txns.items ?? []);
      if (!selectedOrgId && ov.gyms[0]) {
        setSelectedOrgId(ov.gyms[0].organizationId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load platform WhatsApp analytics.");
    } finally {
      setLoading(false);
    }
  }, [search, selectedOrgId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadAll(), 150);
    return () => window.clearTimeout(timer);
  }, [loadAll]);

  const handleAdjustCredits = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrgId || !creditReason.trim()) {
      setError("Select a gym organization and provide an audit reason.");
      return;
    }
    setSubmittingCredit(true);
    setError("");
    setNotice("");
    try {
      await adminRequest(`/admin/whatsapp/wallets/${selectedOrgId}/credits`, {
        method: "POST",
        body: JSON.stringify({
          action: creditAction,
          amountCredits: Number(amountCredits),
          reason: creditReason.trim(),
          idempotencyKey: `sa-wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      setNotice(
        `${creditAction === "ADD" ? "Added" : "Deducted"} ${amountCredits} WhatsApp credits successfully.`
      );
      setCreditReason("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Credit adjustment failed.");
    } finally {
      setSubmittingCredit(false);
    }
  };

  const handleToggleSuspend = async (gym: GymWhatsAppRow) => {
    const nextSuspended = !gym.adminSuspended;
    const reason = window.prompt(
      nextSuspended
        ? `Enter reason to suspend WhatsApp automation for ${gym.organizationName}:`
        : `Enter reason to resume WhatsApp automation for ${gym.organizationName}:`,
      nextSuspended ? "Suspended by VYQORA Super Admin review" : "Resumed after billing verification"
    );
    if (!reason || reason.trim().length < 3) return;
    try {
      await adminRequest(`/admin/whatsapp/connections/${gym.organizationId}/suspension`, {
        method: "PATCH",
        body: JSON.stringify({ suspended: nextSuspended, reason: reason.trim() }),
      });
      setNotice(
        `${gym.organizationName} WhatsApp automation ${nextSuspended ? "suspended" : "resumed"}.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update WhatsApp suspension status.");
    }
  };

  const s = overview?.summary;

  return (
    <AdminShell>
      <PageHeader
        title="WhatsApp Business & Billing Control"
        description="Monitor gym WABA onboarding, Coexistence accounts, prepaid WhatsApp wallets, Meta API spend reconciliation, and automated messaging logs."
        action={
          <SecondaryButton onClick={() => void loadAll()}>
            <RefreshCw size={15} /> Refresh
          </SecondaryButton>
        }
      />

      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => void loadAll()} /></div>}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* KPI Metrics (Phase 5) */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Connected Gym Accounts"
          value={formatNumber(s?.totalConnectedGyms)}
          note={`${formatNumber(s?.activeWhatsappNumbers)} active phone numbers`}
          icon={<Phone size={19} />}
          tone="teal"
        />
        <MetricCard
          label="Messages Sent"
          value={formatNumber(s?.totalMessagesSent)}
          note={`${formatNumber(s?.successfulMessages)} successful · ${formatNumber(s?.failedMessages)} failed`}
          icon={<MessageSquareText size={19} />}
          tone="mint"
        />
        <MetricCard
          label="Total Credits Collected"
          value={formatNumber(s?.totalCreditsCollected)}
          note={`${formatNumber(s?.totalCreditsConsumed)} credits consumed`}
          icon={<Coins size={19} />}
          tone="blue"
        />
        <MetricCard
          label="Total Meta Expenditure"
          value={`₹${(s?.totalMetaExpenditureInr ?? 0).toFixed(2)}`}
          note="Reconciled against Meta usage"
          icon={<TrendingUp size={19} />}
          tone="amber"
        />
      </div>

      {/* Add / Deduct Credits Panel */}
      {canManageCredits && (
        <div className="mb-6">
          <Panel
            title="Manage Gym WhatsApp Credit Wallet"
            description="Top up prepaid credits or record an audited deduction"
          >
            <form onSubmit={handleAdjustCredits} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
              <Field label="Gym Organization">
                <SelectInput
                  value={selectedOrgId}
                  onChange={(e) => setSelectedOrgId(e.target.value)}
                  className="w-full"
                >
                  {(overview?.gyms ?? []).map((g) => (
                    <option key={g.organizationId} value={g.organizationId}>
                      {g.organizationName} ({g.walletBalance} cr)
                    </option>
                  ))}
                </SelectInput>
              </Field>

              <Field label="Action">
                <SelectInput
                  value={creditAction}
                  onChange={(e) => setCreditAction(e.target.value as "ADD" | "DEDUCT")}
                  className="w-full"
                >
                  <option value="ADD">Add Credits</option>
                  <option value="DEDUCT">Deduct Credits</option>
                </SelectInput>
              </Field>

              <Field label="Credits">
                <TextInput
                  type="number"
                  min={1}
                  value={amountCredits}
                  onChange={(e) => setAmountCredits(e.target.value)}
                  required
                />
              </Field>

              <Field label="Audit Reason">
                <TextInput
                  value={creditReason}
                  onChange={(e) => setCreditReason(e.target.value)}
                  placeholder="e.g. Monthly 1000 WA pack"
                  required
                />
              </Field>

              <PrimaryButton type="submit" disabled={submittingCredit}>
                {submittingCredit ? "Saving..." : creditAction === "ADD" ? "Add Credits" : "Deduct Credits"}
              </PrimaryButton>
            </form>
          </Panel>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["gyms", "Gym Wallets & Connections"],
              ["messages", "Message Logs"],
              ["transactions", "Billing Ledger"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                tab === key
                  ? "bg-[#075B55] text-white"
                  : "border border-[#E4EAE5] bg-white text-[#202C2B] hover:bg-[#F4F5E9]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <TextInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search gym organization..."
          className="max-w-xs"
        />
      </div>

      {loading && !overview ? (
        <LoadingState label="Loading platform WhatsApp telemetry..." />
      ) : tab === "gyms" ? (
        <Panel title="Individual Gym WhatsApp Accounts & Wallets">
          {(overview?.gyms ?? []).length === 0 ? (
            <EmptyState>No gym organizations found.</EmptyState>
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <TableHead>Gym</TableHead>
                  <TableHead>WhatsApp Number / Mode</TableHead>
                  <TableHead>Wallet Balance</TableHead>
                  <TableHead>Usage (Sent / Failed)</TableHead>
                  <TableHead>Meta Spend</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </tr>
              </thead>
              <tbody>
                {(overview?.gyms ?? []).map((gym) => (
                  <tr key={gym.organizationId}>
                    <TableCell>
                      <p className="font-semibold text-[#202C2B]">{gym.organizationName}</p>
                      <p className="text-[11px] text-[#84918D]">{gym.ownerEmail}</p>
                    </TableCell>
                    <TableCell>
                      {gym.connection ? (
                        <div>
                          <p className="font-mono font-semibold">{gym.connection.displayPhoneNumber}</p>
                          <p className="text-[11px] text-[#84918D]">
                            {gym.connection.onboardingMode}
                            {gym.connection.coexistenceEnabled ? " · Coexistence" : ""} · WABA {gym.connection.wabaId}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[#84918D]">Not Connected</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <p className="font-bold tabular-nums">{formatNumber(gym.walletBalance)} cr</p>
                      <p className="text-[11px] text-[#84918D]">
                        +{formatNumber(gym.totalCredited)} / -{formatNumber(gym.totalDebited)}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="font-semibold text-emerald-700">{formatNumber(gym.successfulMessages)} sent</p>
                      <p className="text-[11px] text-rose-600">{formatNumber(gym.failedMessages)} failed</p>
                    </TableCell>
                    <TableCell className="font-mono">₹{gym.metaExpenditureInr.toFixed(2)}</TableCell>
                    <TableCell>
                      {gym.adminSuspended ? (
                        <StatusBadge value="SUSPENDED" />
                      ) : gym.autoPaused ? (
                        <StatusBadge value="LOW" />
                      ) : (
                        <StatusBadge value={gym.connection?.status ?? "DISCONNECTED"} />
                      )}
                    </TableCell>
                    <TableCell>
                      {canSuspend && (
                        <button
                          type="button"
                          onClick={() => void handleToggleSuspend(gym)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                            gym.adminSuspended
                              ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                          }`}
                        >
                          {gym.adminSuspended ? <ShieldAlert size={13} /> : <PauseCircle size={13} />}
                          {gym.adminSuspended ? "Resume" : "Suspend"}
                        </button>
                      )}
                    </TableCell>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>
      ) : tab === "messages" ? (
        <Panel title="Platform WhatsApp Delivery Logs">
          {messages.length === 0 ? (
            <EmptyState>No WhatsApp messages logged yet.</EmptyState>
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <TableHead>Gym</TableHead>
                  <TableHead>Member / Phone</TableHead>
                  <TableHead>Template</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Credits</TableHead>
                  <TableHead>Meta Cost</TableHead>
                  <TableHead>Timestamp</TableHead>
                </tr>
              </thead>
              <tbody>
                {messages.map((m) => (
                  <tr key={m.id}>
                    <TableCell className="font-semibold">{m.organization?.name ?? "Gym"}</TableCell>
                    <TableCell>
                      <p className="font-medium">{m.member?.fullName ?? "Guest"}</p>
                      <p className="font-mono text-[11px] text-[#84918D]">{m.recipientPhone}</p>
                    </TableCell>
                    <TableCell className="font-mono text-[11px]">{m.templateName ?? "Text"}</TableCell>
                    <TableCell>
                      <StatusBadge value={m.status} />
                      {m.errorMessage && <p className="mt-1 max-w-xs truncate text-[10px] text-rose-600">{m.errorMessage}</p>}
                    </TableCell>
                    <TableCell className="tabular-nums">{m.creditsCharged}</TableCell>
                    <TableCell className="font-mono">
                      ₹{(m.metaActualCostInr ?? m.metaEstimatedCostInr ?? 0).toFixed(2)}
                    </TableCell>
                    <TableCell>{formatDate(m.createdAt)}</TableCell>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>
      ) : (
        <Panel title="WhatsApp Wallet Billing Transactions">
          {transactions.length === 0 ? (
            <EmptyState>No WhatsApp billing transactions recorded yet.</EmptyState>
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <TableHead>Gym</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Balance (Prev → New)</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Date</TableHead>
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <TableCell className="font-semibold">{t.organization?.name ?? "Gym"}</TableCell>
                    <TableCell><StatusBadge value={t.type} /></TableCell>
                    <TableCell className="font-bold tabular-nums">{formatNumber(t.amountCredits)} cr</TableCell>
                    <TableCell className="font-mono">
                      {t.previousBalance} → {t.newBalance}
                    </TableCell>
                    <TableCell>{t.reason}</TableCell>
                    <TableCell>{formatDate(t.createdAt)}</TableCell>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>
      )}
    </AdminShell>
  );
}
