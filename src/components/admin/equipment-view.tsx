"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Dumbbell,
  Pencil,
  Plus,
  Wrench,
} from "lucide-react";
import { useTenantContext } from "@/hooks/useFilteredData";
import { useGymStore } from "@/store/useGymStore";
import { EquipmentCondition, EquipmentItem } from "@/types/gym";
import { KpiCard } from "@/components/shared/kpi-card";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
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
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

const CONDITIONS: EquipmentCondition[] = [
  "Excellent",
  "Good",
  "Needs Maintenance",
  "Under Repair",
  "Retired",
];

const EQ_CATEGORIES: EquipmentItem["category"][] = [
  "Cardio",
  "Strength",
  "Free Weights",
  "Functional",
  "Recovery",
  "Facility",
];

function EquipmentFormDialog({
  open,
  onOpenChange,
  initial,
  branches,
  staffNames,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: EquipmentItem | null;
  branches: { id: string; name: string }[];
  staffNames: string[];
  onSave: (payload: Omit<EquipmentItem, "id" | "gymId">) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState<EquipmentItem["category"]>(initial?.category ?? "Cardio");
  const [serialNumber, setSerialNumber] = useState(initial?.serialNumber ?? "");
  const [branchId, setBranchId] = useState(initial?.branchId ?? branches[0]?.id ?? "br-1");
  const [purchaseDate, setPurchaseDate] = useState(initial?.purchaseDate ?? "2026-01-15");
  const [purchasePrice, setPurchasePrice] = useState(String(initial?.purchasePrice ?? 150000));
  const [condition, setCondition] = useState<EquipmentCondition>(initial?.condition ?? "Excellent");
  const [lastMaintenanceDate, setLastMaintenanceDate] = useState(initial?.lastMaintenanceDate ?? "2026-11-15");
  const [nextMaintenanceDate, setNextMaintenanceDate] = useState(initial?.nextMaintenanceDate ?? "2027-01-15");
  const [assignedStaff, setAssignedStaff] = useState(initial?.assignedStaff ?? staffNames[0] ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !serialNumber.trim()) {
      toast.error("Equipment name and serial number are required.");
      return;
    }
    onSave({
      name: name.trim(),
      category,
      serialNumber: serialNumber.trim(),
      branchId,
      purchaseDate,
      purchasePrice: Math.max(0, Number(purchasePrice) || 0),
      condition,
      lastMaintenanceDate,
      nextMaintenanceDate,
      assignedStaff: assignedStaff || undefined,
      notes: notes || undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit Gym Equipment" : "Add Gym Equipment"}</DialogTitle>
          <DialogDescription>Track asset value, assigned branch, condition & service schedule.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Equipment Name *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Precor Elliptical EFX" />
            </div>
            <div className="space-y-1.5">
              <Label>Serial Number *</Label>
              <Input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="PR-EFX-102" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <SelectField
                value={category}
                onChange={(e) => setCategory(e.target.value as EquipmentItem["category"])}
                options={EQ_CATEGORIES.map((c) => ({ label: c, value: c }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Branch</Label>
              <SelectField
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                options={branches.map((b) => ({ label: b.name, value: b.id }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Condition</Label>
              <SelectField
                value={condition}
                onChange={(e) => setCondition(e.target.value as EquipmentCondition)}
                options={CONDITIONS.map((c) => ({ label: c, value: c }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Purchase Date</Label>
              <Input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Purchase Price (₹)</Label>
              <Input type="number" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Last Service</Label>
              <Input type="date" value={lastMaintenanceDate} onChange={(e) => setLastMaintenanceDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Next Service</Label>
              <Input type="date" value={nextMaintenanceDate} onChange={(e) => setNextMaintenanceDate(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Assigned Caretaker</Label>
              <SelectField
                value={assignedStaff}
                onChange={(e) => setAssignedStaff(e.target.value)}
                options={staffNames.map((n) => ({ label: n, value: n }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Warranty or vendor remarks" />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="bg-[#075B55] text-white hover:bg-[#064943]">
              {initial ? "Save Equipment" : "Add Equipment"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EquipmentMaintenanceView() {
  const { activeGymId, activeBranchId, gymBranches } = useTenantContext();
  const allEquipment = useGymStore((s) => s.equipment);
  const allMaintenance = useGymStore((s) => s.maintenanceLogs);
  const staff = useGymStore((s) => s.staff);
  const addEquipment = useGymStore((s) => s.addEquipment);
  const updateEquipment = useGymStore((s) => s.updateEquipment);
  const scheduleEquipmentMaintenance = useGymStore((s) => s.scheduleEquipmentMaintenance);
  const completeEquipmentMaintenance = useGymStore((s) => s.completeEquipmentMaintenance);

  const [conditionFilter, setConditionFilter] = useState<string>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentItem | null>(null);
  const [maintTarget, setMaintTarget] = useState<EquipmentItem | null>(null);
  const [serviceDate, setServiceDate] = useState("2026-12-15");
  const [technician, setTechnician] = useState("FitCare Pro Engineers");
  const [costInr, setCostInr] = useState("4500");
  const [summary, setSummary] = useState("");

  const scopedEquipment = useMemo(
    () =>
      allEquipment.filter(
        (eq) =>
          eq.gymId === activeGymId &&
          (activeBranchId === "all" || eq.branchId === activeBranchId) &&
          (conditionFilter === "all" || eq.condition === conditionFilter)
      ),
    [allEquipment, activeGymId, activeBranchId, conditionFilter]
  );

  const upcomingAlerts = useMemo(
    () =>
      scopedEquipment.filter(
        (eq) =>
          eq.condition === "Needs Maintenance" ||
          eq.condition === "Under Repair" ||
          eq.nextMaintenanceDate <= "2026-12-20"
      ),
    [scopedEquipment]
  );

  const staffNames = useMemo(
    () => staff.filter((s) => s.gymId === activeGymId).map((s) => s.name),
    [staff, activeGymId]
  );

  const assetValue = scopedEquipment.reduce((s, e) => s + e.purchasePrice, 0);

  const columns: ColumnDef<EquipmentItem>[] = [
    {
      key: "name",
      header: "Equipment & Serial",
      sortable: true,
      sortValue: (eq) => eq.name,
      render: (eq) => (
        <div>
          <p className="font-medium text-[#202C2B]">{eq.name}</p>
          <p className="text-xs text-[#84918D]">{eq.serialNumber} · {eq.category}</p>
        </div>
      ),
    },
    {
      key: "branch",
      header: "Branch",
      render: (eq) => (
        <span className="text-xs text-[#84918D]">
          {gymBranches.find((b) => b.id === eq.branchId)?.name ?? eq.branchId}
        </span>
      ),
    },
    {
      key: "purchase",
      header: "Purchased",
      render: (eq) => (
        <div className="text-xs">
          <p className="font-medium text-[#202C2B]">{formatINR(eq.purchasePrice)}</p>
          <p className="text-[#84918D]">{formatDate(eq.purchaseDate)}</p>
        </div>
      ),
    },
    {
      key: "schedule",
      header: "Maintenance Window",
      render: (eq) => (
        <div className="text-xs">
          <p className="text-[#202C2B]">Next: {formatDate(eq.nextMaintenanceDate)}</p>
          <p className="text-[#84918D]">Last: {formatDate(eq.lastMaintenanceDate)}</p>
        </div>
      ),
    },
    {
      key: "condition",
      header: "Condition",
      render: (eq) => <StatusBadge status={eq.condition} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (eq) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setMaintTarget(eq);
              setServiceDate("2026-12-16");
              setSummary("");
            }}
          >
            <Wrench className="mr-1 h-3.5 w-3.5" />
            Service
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              setEditing(eq);
              setFormOpen(true);
            }}
          >
            <Pencil className="h-4 w-4 text-[#84918D]" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {upcomingAlerts.length > 0 && (
        <Card className="border-[#075B55]/30 bg-[#E8F3EF] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-[#075B55]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#075B55]" />
            <span>
              <strong>{upcomingAlerts.length} maintenance alert(s):</strong>{" "}
              {upcomingAlerts.map((e) => `${e.name} (${e.condition})`).join(" · ")}
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => setConditionFilter("Needs Maintenance")}>
            View Due Machines
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Tracked Equipment" value={String(scopedEquipment.length)} subtitle="Active floor machines" icon={Dumbbell} />
        <KpiCard title="Total Asset Value (Demo)" value={formatINR(assetValue)} subtitle="Purchase value basis" icon={Dumbbell} />
        <KpiCard
          title="Maintenance Alerts"
          value={String(upcomingAlerts.length)}
          delta={upcomingAlerts.length > 0 ? "Due / Under Repair" : "All clear"}
          deltaType={upcomingAlerts.length > 0 ? "down" : "up"}
          subtitle="Next 10 days or flagged"
          icon={CalendarClock}
        />
        <KpiCard
          title="Service Tickets"
          value={String(allMaintenance.length)}
          subtitle={`${allMaintenance.filter((m) => m.status === "Scheduled").length} scheduled`}
          icon={Wrench}
        />
      </div>

      <DataTable
        data={scopedEquipment}
        columns={columns}
        searchPlaceholder="Search equipment name, serial, or caretaker..."
        searchPredicate={(e, q) => `${e.name} ${e.serialNumber} ${e.assignedStaff ?? ""}`.toLowerCase().includes(q)}
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
            <SelectField
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="w-[180px]"
              options={[
                { label: "All Conditions", value: "all" },
                ...CONDITIONS.map((c) => ({ label: c, value: c })),
              ]}
            />
            <Button
              size="sm"
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Equipment
            </Button>
          </div>
        }
      />

      {/* Maintenance History & Tasks */}
      <Card className="p-5 border-[#E4EAE5] space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#202C2B]">Maintenance Schedule & Service History</h3>
            <p className="text-xs text-[#84918D]">Assign vendor servicing & mark completed tasks (Demo)</p>
          </div>
          <Badge variant="neutral">{allMaintenance.length} logs</Badge>
        </div>
        <div className="divide-y divide-[#EEF2EA]">
          {allMaintenance.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
              <div>
                <p className="font-medium text-[#202C2B]">
                  {m.equipmentName} <span className="text-[#84918D]">· {m.technician}</span>
                </p>
                <p className="text-[#84918D]">{m.summary} · Service Date: {formatDate(m.serviceDate)}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#202C2B]">{formatINR(m.costInr)}</span>
                <StatusBadge status={m.status} />
                {m.status === "Scheduled" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      completeEquipmentMaintenance(m.id);
                      toast.success(`Marked ${m.equipmentName} maintenance completed.`);
                    }}
                  >
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-[#27845C]" />
                    Mark Done
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <EquipmentFormDialog
        key={editing?.id ?? (formOpen ? "new-eq" : "closed-eq")}
        open={formOpen}
        onOpenChange={(o) => {
          setFormOpen(o);
          if (!o) setEditing(null);
        }}
        initial={editing}
        branches={gymBranches}
        staffNames={staffNames}
        onSave={(payload) => {
          if (editing) {
            updateEquipment(editing.id, payload);
            toast.success(`Updated ${payload.name}`);
          } else {
            addEquipment({ ...payload, gymId: activeGymId });
            toast.success(`Added ${payload.name} to equipment registry`);
          }
          setFormOpen(false);
          setEditing(null);
        }}
      />

      <Dialog open={Boolean(maintTarget)} onOpenChange={(o) => !o && setMaintTarget(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Schedule Maintenance — {maintTarget?.name}</DialogTitle>
            <DialogDescription>Assign technician and service date in local demo ledger.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Service Date</Label>
                <Input type="date" value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Estimated Cost (₹)</Label>
                <Input type="number" value={costInr} onChange={(e) => setCostInr(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Technician / Vendor</Label>
              <Input value={technician} onChange={(e) => setTechnician(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Maintenance Task Summary</Label>
              <Input
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Belt calibration, motor check, cable tension..."
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMaintTarget(null)}>Cancel</Button>
            <Button
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => {
                if (!maintTarget) return;
                scheduleEquipmentMaintenance({
                  equipmentId: maintTarget.id,
                  equipmentName: maintTarget.name,
                  branchId: maintTarget.branchId,
                  serviceDate,
                  technician,
                  costInr: Number(costInr) || 0,
                  summary: summary || "Scheduled preventive maintenance",
                  status: "Scheduled",
                });
                toast.success(`Maintenance scheduled for ${maintTarget.name}`);
                setMaintTarget(null);
              }}
            >
              Schedule Task
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
