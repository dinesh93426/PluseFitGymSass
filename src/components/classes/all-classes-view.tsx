"use client";

import React, { useMemo, useState } from "react";
import {
  Copy,
  Dumbbell,
  Edit3,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  Power,
  Search,
  Trash2,
} from "lucide-react";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { GymClass } from "@/types/gym";
import { formatINR } from "@/lib/format";
import { CLASS_CATEGORIES, ClassFormDialog } from "./class-form-dialog";
import { toast } from "sonner";

export function AllClassesView() {
  const { filterByScope, getBranchName } = useTenantContext();
  const classes = useGymStore((s) => s.classes);
  const duplicateClass = useGymStore((s) => s.duplicateClass);
  const deleteClass = useGymStore((s) => s.deleteClass);
  const toggleClassActive = useGymStore((s) => s.toggleClassActive);

  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const [formOpen, setFormOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<GymClass | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GymClass | null>(null);

  const scopedClasses = useMemo(() => filterByScope(classes), [filterByScope, classes]);

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedClasses.filter((c) => {
      if (categoryFilter !== "All" && c.category !== categoryFilter) return false;
      if (statusFilter !== "All" && c.status !== statusFilter) return false;
      if (
        q &&
        !c.title.toLowerCase().includes(q) &&
        !c.trainerName.toLowerCase().includes(q) &&
        !c.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedClasses, search, categoryFilter, statusFilter]);

  const columns: ColumnDef<GymClass>[] = [
    {
      key: "title",
      header: "Class Name",
      sortable: true,
      sortValue: (c) => c.title,
      render: (c) => (
        <div>
          <p className="font-medium text-[#202C2B]">{c.title}</p>
          <p className="text-[11px] text-[#84918D]">
            {c.dayOfWeek} · {c.startTime} · {c.studioRoom}
          </p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (c) => <Badge variant="default">{c.category}</Badge>,
    },
    {
      key: "trainer",
      header: "Trainer",
      sortable: true,
      sortValue: (c) => c.trainerName,
      render: (c) => <span className="text-xs text-[#202C2B]">{c.trainerName}</span>,
    },
    {
      key: "duration",
      header: "Duration",
      render: (c) => <span className="text-xs font-mono">{c.durationMin} min</span>,
    },
    {
      key: "bookings",
      header: "Bookings / Cap",
      render: (c) => (
        <span className="text-xs font-semibold tabular-nums">
          {c.bookedMemberIds.length} / {c.capacity}
        </span>
      ),
    },
    {
      key: "branch",
      header: "Branch",
      render: (c) => <span className="text-xs text-[#84918D]">{getBranchName(c.branchId)}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (c) => <StatusBadge status={(c.isActive ?? true) ? c.status : "Inactive"} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (c) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => {
              setEditingClass(c);
              setFormOpen(true);
            }}
          >
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => {
              duplicateClass(c.id);
              toast.success(`Duplicated "${c.title}"`);
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => {
              toggleClassActive(c.id);
              toast.success(`${c.title} ${(c.isActive ?? true) ? "deactivated" : "activated"}`);
            }}
          >
            <Power className={`h-3.5 w-3.5 ${(c.isActive ?? true) ? "text-[#27845C]" : "text-[#A3ADA8]"}`} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-[#D96C6C] hover:text-[#D96C6C]"
            onClick={() => setDeleteTarget(c)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[260px]">
            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search class, trainer..."
                className="pl-9"
              />
            </div>
            <div className="w-44">
              <SelectField
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                options={[
                  { label: "All Categories", value: "All" },
                  ...CLASS_CATEGORIES.map((c) => ({ label: c, value: c })),
                ]}
              />
            </div>
            <div className="w-36">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "All Statuses", value: "All" },
                  { label: "Scheduled", value: "Scheduled" },
                  { label: "Completed", value: "Completed" },
                  { label: "Cancelled", value: "Cancelled" },
                ]}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`rounded-md p-1.5 cursor-pointer ${viewMode === "cards" ? "bg-white shadow-xs" : "text-[#84918D]"}`}
                aria-label="Card view"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`rounded-md p-1.5 cursor-pointer ${viewMode === "table" ? "bg-white shadow-xs" : "text-[#84918D]"}`}
                aria-label="Table view"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
            <Button
              onClick={() => {
                setEditingClass(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Create Class
            </Button>
          </div>
        </CardContent>
      </Card>

      {viewMode === "table" ? (
        <DataTable data={filteredClasses} columns={columns} pageSize={8} emptyMessage="No classes match your filters." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredClasses.map((cls) => {
            const active = cls.isActive ?? true;
            const fillPct = Math.min(100, Math.round((cls.bookedMemberIds.length / cls.capacity) * 100));
            return (
              <Card key={cls.id} className={`flex flex-col justify-between ${!active ? "opacity-70" : ""}`}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="default">{cls.category}</Badge>
                      <StatusBadge status={active ? cls.status : "Inactive"} />
                      {cls.isPaid ? (
                        <Badge variant="info">{formatINR(cls.priceInr ?? 0)}</Badge>
                      ) : (
                        <Badge variant="neutral">Included</Badge>
                      )}
                    </div>
                    <span className="text-xs font-mono text-[#84918D]">{cls.durationMin}m</span>
                  </div>

                  <div className="mt-2.5 flex h-16 items-center justify-between rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3">
                    <div className="flex items-center gap-2.5">
                      <Dumbbell className="h-5 w-5 text-[#075B55]" />
                      <div>
                        <p className="text-xs font-semibold text-[#202C2B]">{cls.studioRoom}</p>
                        <p className="text-[11px] text-[#84918D]">{cls.difficulty ?? "All Levels"}</p>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[#202C2B]">
                      {cls.dayOfWeek} · {cls.startTime}
                    </span>
                  </div>

                  <CardTitle className="mt-2.5 text-base">{cls.title}</CardTitle>
                  <CardDescription className="flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {getBranchName(cls.branchId)} · Coach {cls.trainerName}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#84918D]">
                        Bookings: <strong className="text-[#202C2B]">{cls.bookedMemberIds.length}/{cls.capacity}</strong>
                      </span>
                      <span className="text-[#84918D]">Waitlist: {cls.waitlistMemberIds.length}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
                      <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${fillPct}%` }} />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1 border-t border-[#EEF2EA] pt-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        setEditingClass(cls);
                        setFormOpen(true);
                      }}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        duplicateClass(cls.id);
                        toast.success(`Duplicated "${cls.title}"`);
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        toggleClassActive(cls.id);
                        toast.success(`${cls.title} ${active ? "deactivated" : "activated"}`);
                      }}
                    >
                      <Power className={`h-3.5 w-3.5 ${active ? "text-[#27845C]" : "text-[#A3ADA8]"}`} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-[#D96C6C] hover:text-[#D96C6C]"
                      onClick={() => setDeleteTarget(cls)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ClassFormDialog
        key={editingClass?.id ?? (formOpen ? "new-open" : "new-closed")}
        open={formOpen}
        onOpenChange={setFormOpen}
        editingClass={editingClass}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Class</DialogTitle>
            <DialogDescription>
              Remove <strong>{deleteTarget?.title}</strong> from your group studio catalog?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  deleteClass(deleteTarget.id);
                  toast.success(`Deleted "${deleteTarget.title}"`);
                  setDeleteTarget(null);
                }
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
