"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { adminRequest } from "@/lib/api";
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  MetricCard,
  PageHeader,
  Panel,
  PrimaryButton,
  SelectInput,
  StatusBadge,
  TableCell,
  TableHead,
  TextInput,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

const stages = ["NEW", "CONTACTED", "INTERESTED", "DEMO_SCHEDULED", "DEMO_COMPLETED", "TRIAL_STARTED", "CONVERTED", "NOT_INTERESTED"];

interface SalesActivity {
  id: string;
  action: string;
  details: unknown;
  createdAt: string;
  actorUserId: string | null;
}

interface Prospect {
  id: string;
  gymName: string;
  location: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  leadSource: string | null;
  websiteAvailable: boolean;
  currentSoftware: string | null;
  businessSize: string | null;
  estimatedMemberCount: number | null;
  status: string;
  followUpAt: string | null;
  demoScheduledAt: string | null;
  notes: string | null;
  activities: SalesActivity[];
}

interface SalesSummary {
  totalProspects: number;
  contacted: number;
  demosCompleted: number;
  trialsStarted: number;
  paidConversions: number;
  conversionRate: number;
  pipeline: Array<{ status: string; count: number }>;
}

interface ProspectForm {
  gymName: string;
  location: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  leadSource: string;
  websiteAvailable: boolean;
  currentSoftware: string;
  businessSize: string;
  estimatedMemberCount: string;
  followUpAt: string;
  demoScheduledAt: string;
  notes: string;
}

const emptyForm: ProspectForm = {
  gymName: "", location: "", ownerName: "", ownerEmail: "", ownerPhone: "", leadSource: "",
  websiteAvailable: false, currentSoftware: "", businessSize: "", estimatedMemberCount: "",
  followUpAt: "", demoScheduledAt: "", notes: "",
};

function isoIfSet(value: string) {
  return value ? new Date(value).toISOString() : null;
}

function dateTimeFieldValue(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function SalesPage() {
  const [summary, setSummary] = useState<SalesSummary | null>(null);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [form, setForm] = useState<ProspectForm>(emptyForm);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [activities, setActivities] = useState<SalesActivity[]>([]);
  const [activityText, setActivityText] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [demoScheduledAt, setDemoScheduledAt] = useState("");
  const [prospectNotes, setProspectNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: "1", limit: "100" });
    if (search.trim()) query.set("search", search.trim());
    if (statusFilter) query.set("status", statusFilter);
    try {
      const [summaryResponse, prospectsResponse] = await Promise.all([
        adminRequest<SalesSummary>("/admin/sales/summary"),
        adminRequest<{ items: Prospect[] }>(`/admin/sales?${query}`),
      ]);
      setSummary(summaryResponse);
      setProspects(prospectsResponse.items);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load sales pipeline.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const createProspect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await adminRequest("/admin/sales", {
        method: "POST",
        body: {
          ...form,
          ownerEmail: form.ownerEmail.trim() || undefined,
          estimatedMemberCount: form.estimatedMemberCount ? Number(form.estimatedMemberCount) : undefined,
          followUpAt: isoIfSet(form.followUpAt) ?? undefined,
          demoScheduledAt: isoIfSet(form.demoScheduledAt) ?? undefined,
        },
      });
      setForm(emptyForm);
      setNotice("Prospect created in the FitBoat sales pipeline.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create prospect.");
    } finally {
      setSaving(false);
    }
  };

  const saveStage = async (prospect: Prospect, status: string) => {
    setError("");
    try {
      await adminRequest(`/admin/sales/${prospect.id}`, { method: "PATCH", body: { status } });
      setNotice(`${prospect.gymName} moved to ${status.replaceAll("_", " ")}.`);
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update prospect status.");
    }
  };

  const toggleTimeline = async (prospect: Prospect) => {
    if (selectedId === prospect.id) {
      setSelectedId("");
      setActivities([]);
      return;
    }
    setSelectedId(prospect.id);
    setFollowUpAt(dateTimeFieldValue(prospect.followUpAt));
    setDemoScheduledAt(dateTimeFieldValue(prospect.demoScheduledAt));
    setProspectNotes(prospect.notes ?? "");
    setError("");
    try {
      setActivities(await adminRequest<SalesActivity[]>(`/admin/sales/${prospect.id}/activities`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load prospect activity.");
    }
  };

  const updateProspect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedId) return;
    setSaving(true);
    setError("");
    try {
      await adminRequest(`/admin/sales/${selectedId}`, {
        method: "PATCH",
        body: {
          followUpAt: isoIfSet(followUpAt),
          demoScheduledAt: isoIfSet(demoScheduledAt),
          notes: prospectNotes,
        },
      });
      setNotice("Prospect notes and follow-up schedule saved.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update prospect details.");
    } finally {
      setSaving(false);
    }
  };

  const addActivity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedId) return;
    setSaving(true);
    setError("");
    try {
      await adminRequest(`/admin/sales/${selectedId}/activities`, {
        method: "POST",
        body: { action: "FOLLOW_UP_NOTE", details: { note: activityText.trim() } },
      });
      setActivityText("");
      setActivities(await adminRequest<SalesActivity[]>(`/admin/sales/${selectedId}/activities`));
      setNotice("Activity added to the prospect timeline.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not add activity.");
    } finally {
      setSaving(false);
    }
  };

  const updateForm = <K extends keyof ProspectForm>(key: K, value: ProspectForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  return (
    <>
      <PageHeader title="Customer acquisition" description="FitBoat’s internal prospect pipeline. This data is available only through the separate platform admin application." />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => void load()} /></div>}
      {notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</p>}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Total prospects" value={formatNumber(summary?.totalProspects)} icon={<span className="text-sm font-bold">P</span>} />
        <MetricCard label="Contacted" value={formatNumber(summary?.contacted)} icon={<span className="text-sm font-bold">C</span>} tone="blue" />
        <MetricCard label="Demos completed" value={formatNumber(summary?.demosCompleted)} icon={<span className="text-sm font-bold">D</span>} tone="mint" />
        <MetricCard label="Trials started" value={formatNumber(summary?.trialsStarted)} icon={<span className="text-sm font-bold">T</span>} tone="amber" />
        <MetricCard label="Paid conversions" value={formatNumber(summary?.paidConversions)} note={`${summary?.conversionRate ?? 0}% of all prospects`} icon={<span className="text-sm font-bold">₹</span>} />
      </div>
      {summary && <div className="mb-5 flex flex-wrap gap-2">{summary.pipeline.map((stage) => <span key={stage.status} className="rounded-full border bg-white px-3 py-1.5 text-[10px] font-medium text-[#687c7e]">{stage.status.replaceAll("_", " ")} <strong className="ml-1 text-[#29494a]">{stage.count}</strong></span>)}</div>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <Panel title="Prospect pipeline" description="Lead sources, owner contacts, current software, and next actions">
          <div className="grid gap-2 p-4 sm:grid-cols-[1fr_auto]">
            <TextInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search gym, location, owner, or email" />
            <SelectInput value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All stages</option>{stages.map((stage) => <option key={stage} value={stage}>{stage.replaceAll("_", " ")}</option>)}</SelectInput>
          </div>
          {loading ? <div className="p-8 text-sm text-[#718587]">Loading prospects…</div> : !prospects.length ? <EmptyState>No prospects match the current filters.</EmptyState> : (
            <DataTable>
              <thead><tr><TableHead>Gym / contact</TableHead><TableHead>Location / source</TableHead><TableHead>Stage</TableHead><TableHead>Follow-up / demo</TableHead><TableHead>Timeline</TableHead></tr></thead>
              <tbody>{prospects.map((prospect) => (
                <tr key={prospect.id} className="align-top">
                  <TableCell><p className="font-semibold text-[#29494a]">{prospect.gymName}</p><p className="mt-1">{prospect.ownerName ?? "Owner unknown"}</p><p className="mt-1 text-[10px] text-[#829394]">{prospect.ownerEmail ?? prospect.ownerPhone ?? "No contact details"}</p><p className="mt-1 text-[10px] text-[#91a0a0]">{prospect.estimatedMemberCount === null ? "Size not estimated" : `${formatNumber(prospect.estimatedMemberCount)} estimated members`} · {prospect.websiteAvailable ? "Website" : "No website"}</p></TableCell>
                  <TableCell>{prospect.location ?? "—"}<p className="mt-1 text-[10px] text-[#91a0a0]">Source: {prospect.leadSource ?? "Unknown"}</p><p className="mt-1 text-[10px] text-[#91a0a0]">Current system: {prospect.currentSoftware ?? "Unknown"}</p></TableCell>
                  <TableCell><SelectInput value={prospect.status} onChange={(event) => void saveStage(prospect, event.target.value)}>{stages.map((stage) => <option key={stage} value={stage}>{stage.replaceAll("_", " ")}</option>)}</SelectInput><div className="mt-2"><StatusBadge value={prospect.status} /></div></TableCell>
                  <TableCell><p>{formatDate(prospect.followUpAt)}</p><p className="mt-1 text-[10px] text-[#91a0a0]">Demo: {formatDate(prospect.demoScheduledAt)}</p><p className="mt-1 text-[10px] text-[#829394]">{prospect.businessSize ?? "Business size unknown"}</p></TableCell>
                  <TableCell><button type="button" onClick={() => void toggleTimeline(prospect)} className="text-[11px] font-semibold text-[#087c78] hover:underline">{selectedId === prospect.id ? "Hide" : "View"} activity ({prospect.activities.length})</button></TableCell>
                </tr>
              ))}</tbody>
            </DataTable>
          )}
          {selectedId && <div className="border-t bg-[#fbfdfc] p-5">
            <h3 className="text-xs font-semibold text-[#29494a]">Activity timeline</h3>
            <form onSubmit={(event) => void updateProspect(event)} className="mt-3 grid gap-2 sm:grid-cols-2">
              <Field label="Follow-up reminder"><TextInput type="datetime-local" value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} /></Field>
              <Field label="Demo schedule"><TextInput type="datetime-local" value={demoScheduledAt} onChange={(event) => setDemoScheduledAt(event.target.value)} /></Field>
              <div className="sm:col-span-2"><Field label="Prospect notes"><textarea rows={3} value={prospectNotes} onChange={(event) => setProspectNotes(event.target.value)} className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#61b9ad] focus:ring-4 focus:ring-[#dff4ef]" /></Field></div>
              <div className="sm:col-span-2"><PrimaryButton type="submit" disabled={saving}>{saving ? "Saving…" : "Save prospect details"}</PrimaryButton></div>
            </form>
            <div className="mt-3 space-y-3">
              {activities.map((activity) => {
                const details = activity.details && typeof activity.details === "object" ? activity.details as { note?: string } : {};
                return <div key={activity.id} className="border-l-2 border-[#b8ded5] pl-3"><p className="text-xs font-semibold text-[#466264]">{activity.action.replaceAll("_", " ")}</p><p className="mt-1 text-xs text-[#718587]">{details.note ?? "No note details"}</p><p className="mt-1 text-[10px] text-[#91a0a0]">{formatDate(activity.createdAt)}</p></div>;
              })}
            </div>
            <form onSubmit={(event) => void addActivity(event)} className="mt-4 flex flex-col gap-2 sm:flex-row">
              <TextInput required minLength={2} maxLength={1000} value={activityText} onChange={(event) => setActivityText(event.target.value)} placeholder="Add a follow-up note to this timeline" />
              <PrimaryButton type="submit" disabled={saving}>{saving ? "Adding…" : "Add note"}</PrimaryButton>
            </form>
          </div>}
        </Panel>

        <Panel title="Add prospect" description="Create an internal sales lead. It does not create a gym organization account.">
          <form onSubmit={(event) => void createProspect(event)} className="space-y-3 p-5">
            <Field label="Gym name"><TextInput required minLength={2} maxLength={160} value={form.gymName} onChange={(event) => updateForm("gymName", event.target.value)} /></Field>
            <Field label="Location"><TextInput value={form.location} onChange={(event) => updateForm("location", event.target.value)} placeholder="City, state" /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="Owner name"><TextInput value={form.ownerName} onChange={(event) => updateForm("ownerName", event.target.value)} /></Field><Field label="Lead source"><TextInput value={form.leadSource} onChange={(event) => updateForm("leadSource", event.target.value)} placeholder="Referral, web…" /></Field></div>
            <Field label="Owner email"><TextInput type="email" value={form.ownerEmail} onChange={(event) => updateForm("ownerEmail", event.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="Owner phone"><TextInput value={form.ownerPhone} onChange={(event) => updateForm("ownerPhone", event.target.value)} /></Field><Field label="Estimated members"><TextInput type="number" min={0} step={1} value={form.estimatedMemberCount} onChange={(event) => updateForm("estimatedMemberCount", event.target.value)} /></Field></div>
            <div className="grid grid-cols-2 gap-2"><Field label="Current software"><TextInput value={form.currentSoftware} onChange={(event) => updateForm("currentSoftware", event.target.value)} /></Field><Field label="Business size"><TextInput value={form.businessSize} onChange={(event) => updateForm("businessSize", event.target.value)} placeholder="Single location, chain…" /></Field></div>
            <div className="grid grid-cols-2 gap-2"><Field label="Follow-up reminder"><TextInput type="datetime-local" value={form.followUpAt} onChange={(event) => updateForm("followUpAt", event.target.value)} /></Field><Field label="Demo schedule"><TextInput type="datetime-local" value={form.demoScheduledAt} onChange={(event) => updateForm("demoScheduledAt", event.target.value)} /></Field></div>
            <label className="flex items-center gap-2 text-xs text-[#607779]"><input type="checkbox" checked={form.websiteAvailable} onChange={(event) => updateForm("websiteAvailable", event.target.checked)} /> Website available</label>
            <Field label="Notes"><textarea rows={3} value={form.notes} onChange={(event) => updateForm("notes", event.target.value)} className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#61b9ad] focus:ring-4 focus:ring-[#dff4ef]" /></Field>
            <PrimaryButton type="submit" disabled={saving}>{saving ? "Saving…" : "Create prospect"}</PrimaryButton>
          </form>
        </Panel>
      </div>
    </>
  );
}
