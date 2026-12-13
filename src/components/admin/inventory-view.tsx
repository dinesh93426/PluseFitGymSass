"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  Download,
  IndianRupee,
  PackagePlus,
  Pencil,
  Trash2,
} from "lucide-react";
import { useTenantContext } from "@/hooks/useFilteredData";
import { useGymStore } from "@/store/useGymStore";
import { InventoryCategory, InventoryItem } from "@/types/gym";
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
import { formatINR } from "@/lib/format";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { toast } from "sonner";

const INV_CATEGORIES: InventoryCategory[] = [
  "Supplements",
  "Merchandise",
  "Accessories",
  "Towels",
  "Cleaning Supplies",
  "Equipment",
  "Other",
];

function ProductFormDialog({
  open,
  onOpenChange,
  initial,
  branches,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: InventoryItem | null;
  branches: { id: string; name: string }[];
  onSave: (payload: Omit<InventoryItem, "id" | "gymId" | "status" | "updatedAt">) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [sku, setSku] = useState(initial?.sku ?? "");
  const [category, setCategory] = useState<InventoryCategory>(initial?.category ?? "Supplements");
  const [branchId, setBranchId] = useState(initial?.branchId ?? branches[0]?.id ?? "br-1");
  const [quantity, setQuantity] = useState(String(initial?.quantity ?? 10));
  const [reorderLevel, setReorderLevel] = useState(String(initial?.reorderLevel ?? 5));
  const [purchasePrice, setPurchasePrice] = useState(String(initial?.purchasePrice ?? 500));
  const [sellingPrice, setSellingPrice] = useState(String(initial?.sellingPrice ?? 950));
  const [supplier, setSupplier] = useState(initial?.supplier ?? "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sku.trim() || !supplier.trim()) {
      toast.error("Please fill in Product Name, SKU, and Supplier.");
      return;
    }
    onSave({
      name: name.trim(),
      sku: sku.trim().toUpperCase(),
      category,
      branchId,
      quantity: Math.max(0, Number(quantity) || 0),
      reorderLevel: Math.max(0, Number(reorderLevel) || 0),
      purchasePrice: Math.max(0, Number(purchasePrice) || 0),
      sellingPrice: Math.max(0, Number(sellingPrice) || 0),
      supplier: supplier.trim(),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit Inventory Product" : "Add Inventory Product"}</DialogTitle>
          <DialogDescription>Track local branch stock, cost basis, and retail price (Demo).</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Product Name *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Whey Isolate 1kg" />
            </div>
            <div className="space-y-1.5">
              <Label>SKU *</Label>
              <Input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SUP-WH-01" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <SelectField
                value={category}
                onChange={(e) => setCategory(e.target.value as InventoryCategory)}
                options={INV_CATEGORIES.map((c) => ({ label: c, value: c }))}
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
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Quantity</Label>
              <Input type="number" min={0} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Reorder Alert</Label>
              <Input type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Purchase (₹)</Label>
              <Input type="number" min={0} value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Selling (₹)</Label>
              <Input type="number" min={0} value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Supplier *</Label>
            <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="e.g., Bright Lifecare Dist." />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="bg-[#075B55] text-white hover:bg-[#064943]">
              {initial ? "Update Product" : "Add Product"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function InventoryView() {
  const { activeGymId, activeBranchId, gymBranches } = useTenantContext();
  const allInventory = useGymStore((s) => s.inventory);
  const allMovements = useGymStore((s) => s.stockMovements);
  const addInventoryItem = useGymStore((s) => s.addInventoryItem);
  const updateInventoryItem = useGymStore((s) => s.updateInventoryItem);
  const deleteInventoryItem = useGymStore((s) => s.deleteInventoryItem);
  const recordStockMovement = useGymStore((s) => s.recordStockMovement);

  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [movementTarget, setMovementTarget] = useState<InventoryItem | null>(null);
  const [movementType, setMovementType] = useState<"Purchase" | "Sale" | "Adjustment">("Purchase");
  const [movementQty, setMovementQty] = useState("5");
  const [movementNote, setMovementNote] = useState("");

  const scopedItems = useMemo(
    () =>
      allInventory.filter(
        (it) =>
          it.gymId === activeGymId &&
          (activeBranchId === "all" || it.branchId === activeBranchId) &&
          (categoryFilter === "all" || it.category === categoryFilter) &&
          (statusFilter === "all" || it.status === statusFilter)
      ),
    [allInventory, activeGymId, activeBranchId, categoryFilter, statusFilter]
  );

  const lowOrOutItems = useMemo(
    () => scopedItems.filter((i) => i.status === "Low Stock" || i.status === "Out of Stock"),
    [scopedItems]
  );

  const totalUnits = scopedItems.reduce((s, i) => s + i.quantity, 0);
  const costValuation = scopedItems.reduce((s, i) => s + i.quantity * i.purchasePrice, 0);
  const retailValuation = scopedItems.reduce((s, i) => s + i.quantity * (i.sellingPrice || i.purchasePrice), 0);

  const columns: ColumnDef<InventoryItem>[] = [
    {
      key: "name",
      header: "Product & SKU",
      sortable: true,
      sortValue: (it) => it.name,
      render: (it) => (
        <div>
          <p className="font-medium text-[#202C2B]">{it.name}</p>
          <p className="text-xs text-[#84918D]">{it.sku} · {it.supplier}</p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (it) => <Badge variant="neutral">{it.category}</Badge>,
    },
    {
      key: "branch",
      header: "Branch",
      render: (it) => (
        <span className="text-xs text-[#84918D]">
          {gymBranches.find((b) => b.id === it.branchId)?.name ?? it.branchId}
        </span>
      ),
    },
    {
      key: "qty",
      header: "Qty",
      sortable: true,
      sortValue: (it) => it.quantity,
      render: (it) => (
        <span className="font-semibold text-[#202C2B]">
          {it.quantity} <span className="text-[11px] font-normal text-[#84918D]">(min {it.reorderLevel})</span>
        </span>
      ),
    },
    {
      key: "price",
      header: "Cost / Sell",
      render: (it) => (
        <div className="text-xs">
          <p className="text-[#202C2B] font-medium">{it.sellingPrice > 0 ? formatINR(it.sellingPrice) : "Internal Use"}</p>
          <p className="text-[#84918D]">Buy: {formatINR(it.purchasePrice)}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Stock Status",
      render: (it) => <StatusBadge status={it.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (it) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setMovementTarget(it);
              setMovementType(it.sellingPrice > 0 ? "Sale" : "Purchase");
              setMovementQty("2");
              setMovementNote("");
            }}
          >
            <ArrowDownUp className="mr-1 h-3.5 w-3.5" />
            Stock
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              setEditing(it);
              setProductDialogOpen(true);
            }}
          >
            <Pencil className="h-4 w-4 text-[#84918D]" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(it)}>
            <Trash2 className="h-4 w-4 text-[#D96C6C]" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {lowOrOutItems.length > 0 && (
        <Card className="border-[#D4A72C]/40 bg-[#FAF3D4] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[#7A5E0B]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#B88D1B]" />
            <span>
              <strong>{lowOrOutItems.length} item(s)</strong> need restocking:{" "}
              {lowOrOutItems.map((i) => `${i.name} (${i.quantity} left)`).join(", ")}
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => setStatusFilter("Low Stock")}>
            Filter Low Stock
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Total SKUs" value={String(scopedItems.length)} subtitle={`${totalUnits} total units`} icon={Boxes} />
        <KpiCard title="Cost Valuation (Demo)" value={formatINR(costValuation)} subtitle="Purchase inventory value" icon={IndianRupee} />
        <KpiCard title="Retail Valuation (Demo)" value={formatINR(retailValuation)} subtitle="Potential sell value" icon={IndianRupee} />
        <KpiCard
          title="Low / Out of Stock"
          value={String(lowOrOutItems.length)}
          delta={lowOrOutItems.length > 0 ? "Action needed" : "Healthy"}
          deltaType={lowOrOutItems.length > 0 ? "down" : "up"}
          subtitle="Below reorder threshold"
          icon={AlertTriangle}
        />
      </div>

      <DataTable
        data={scopedItems}
        columns={columns}
        searchPlaceholder="Search product name, SKU, or supplier..."
        searchPredicate={(i, q) => `${i.name} ${i.sku} ${i.supplier}`.toLowerCase().includes(q)}
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
            <SelectField
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-[160px]"
              options={[
                { label: "All Categories", value: "all" },
                ...INV_CATEGORIES.map((c) => ({ label: c, value: c })),
              ]}
            />
            <SelectField
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-[150px]"
              options={[
                { label: "All Statuses", value: "all" },
                { label: "In Stock", value: "In Stock" },
                { label: "Low Stock", value: "Low Stock" },
                { label: "Out of Stock", value: "Out of Stock" },
              ]}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                exportRowsToCsv(
                  "pulsefit-inventory-demo.csv",
                  ["SKU", "Product", "Category", "Qty", "Purchase Price", "Selling Price", "Supplier", "Status"],
                  scopedItems.map((i) => [i.sku, i.name, i.category, i.quantity, i.purchasePrice, i.sellingPrice, i.supplier, i.status])
                );
                toast.success("Inventory exported to CSV.");
              }}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => {
                setEditing(null);
                setProductDialogOpen(true);
              }}
            >
              <PackagePlus className="mr-1.5 h-3.5 w-3.5" />
              Add Product
            </Button>
          </div>
        }
      />

      {/* Stock Movement Log */}
      <Card className="p-5 border-[#E4EAE5] space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#202C2B]">Recent Stock Movements</h3>
            <p className="text-xs text-[#84918D]">Purchases, member POS sales & stock adjustments (Local Demo)</p>
          </div>
          <Badge variant="neutral">{allMovements.length} entries</Badge>
        </div>
        <div className="divide-y divide-[#EEF2EA]">
          {allMovements.slice(0, 8).map((mv) => (
            <div key={mv.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
              <div>
                <p className="font-medium text-[#202C2B]">
                  {mv.itemName} <Badge variant="neutral" className="ml-1.5">{mv.type}</Badge>
                </p>
                <p className="text-[#84918D]">{mv.note || "Stock adjustment"} · {mv.date}</p>
              </div>
              <div className="text-right">
                <p className={`font-semibold ${mv.quantityChange >= 0 ? "text-[#27845C]" : "text-[#D96C6C]"}`}>
                  {mv.quantityChange >= 0 ? `+${mv.quantityChange}` : mv.quantityChange} units
                </p>
                <p className="text-[#84918D]">{formatINR(mv.totalValue)}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <ProductFormDialog
        key={editing?.id ?? (productDialogOpen ? "new-prod" : "closed-prod")}
        open={productDialogOpen}
        onOpenChange={(o) => {
          setProductDialogOpen(o);
          if (!o) setEditing(null);
        }}
        initial={editing}
        branches={gymBranches}
        onSave={(payload) => {
          if (editing) {
            updateInventoryItem(editing.id, payload);
            toast.success(`Updated ${payload.name}`);
          } else {
            addInventoryItem({ ...payload, gymId: activeGymId });
            toast.success(`Added ${payload.name} to inventory`);
          }
          setProductDialogOpen(false);
          setEditing(null);
        }}
      />

      {/* Stock Purchase / Sale Dialog */}
      <Dialog open={Boolean(movementTarget)} onOpenChange={(o) => !o && setMovementTarget(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Update Stock — {movementTarget?.name}</DialogTitle>
            <DialogDescription>Current available stock: {movementTarget?.quantity} units</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Movement Type</Label>
              <SelectField
                value={movementType}
                onChange={(e) => setMovementType(e.target.value as typeof movementType)}
                options={[
                  { label: "Record Stock Purchase (+)", value: "Purchase" },
                  { label: "Record Stock Sale (−)", value: "Sale" },
                  { label: "Inventory Adjustment (+)", value: "Adjustment" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Quantity</Label>
              <Input type="number" min={1} value={movementQty} onChange={(e) => setMovementQty(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Note / Reference</Label>
              <Input
                value={movementNote}
                onChange={(e) => setMovementNote(e.target.value)}
                placeholder="Supplier bill # or member POS note"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMovementTarget(null)}>Cancel</Button>
            <Button
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => {
                if (!movementTarget) return;
                const qty = Math.max(1, Number(movementQty) || 1);
                const unitPrice =
                  movementType === "Sale"
                    ? movementTarget.sellingPrice || movementTarget.purchasePrice
                    : movementTarget.purchasePrice;
                const res = recordStockMovement({
                  itemId: movementTarget.id,
                  type: movementType,
                  quantity: qty,
                  unitPrice,
                  note: movementNote || `${movementType} recorded via Inventory UI`,
                });
                if (!res.ok) {
                  toast.error(res.message);
                } else {
                  toast.success(res.message);
                  setMovementTarget(null);
                }
              }}
            >
              Confirm Movement
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Delete Inventory Product?</DialogTitle>
            <DialogDescription>Remove {deleteTarget?.name} ({deleteTarget?.sku}) from demo stock?</DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  deleteInventoryItem(deleteTarget.id);
                  toast.success("Product deleted.");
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
