"use client";

import React, { useMemo, useState } from "react";
import {
  Copy,
  Edit3,
  Eye,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { CommunicationChannel, TemplateCategory, WhatsAppTemplate } from "@/types/gym";
import {
  DYNAMIC_TEMPLATE_VARIABLES,
  renderTemplatePreview,
  TEMPLATE_CATEGORIES,
} from "./marketing-helpers";
import { toast } from "sonner";

export function TemplatesManager() {
  const { activeGym } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const waTemplates = useGymStore((s) => s.waTemplates);
  const commSettings = useGymStore((s) => s.commSettings);
  const addWaTemplate = useGymStore((s) => s.addWaTemplate);
  const updateWaTemplate = useGymStore((s) => s.updateWaTemplate);
  const deleteWaTemplate = useGymStore((s) => s.deleteWaTemplate);
  const duplicateWaTemplate = useGymStore((s) => s.duplicateWaTemplate);
  const toggleWaTemplateActive = useGymStore((s) => s.toggleWaTemplateActive);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [sampleMemberId, setSampleMemberId] = useState(members[0]?.id ?? "");

  // Create/Edit Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<WhatsAppTemplate | null>(null);
  const [name, setName] = useState("");
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory>("Membership Renewal Reminder");
  const [metaCategory, setMetaCategory] = useState<"Utility" | "Marketing" | "Authentication">("Utility");
  const [channel, setChannel] = useState<CommunicationChannel>("WhatsApp");
  const [body, setBody] = useState(
    "Hi {{member_name}}, your {{membership_plan}} at {{gym_name}} expires on {{expiry_date}}. Call {{gym_phone}} to renew."
  );

  // Preview Modal
  const [previewTpl, setPreviewTpl] = useState<WhatsAppTemplate | null>(null);

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<WhatsAppTemplate | null>(null);

  const sampleMember = useMemo(
    () => members.find((m) => m.id === sampleMemberId) ?? members[0] ?? null,
    [members, sampleMemberId]
  );

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return waTemplates.filter((t) => {
      const catMatch =
        categoryFilter === "All" || (t.templateCategory ?? "Promotional Offers") === categoryFilter;
      const textMatch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        (t.templateCategory ?? "").toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [waTemplates, search, categoryFilter]);

  const openCreate = () => {
    setEditingTpl(null);
    setName("");
    setTemplateCategory("Membership Renewal Reminder");
    setMetaCategory("Utility");
    setChannel("WhatsApp");
    setBody(
      "Hi {{member_name}}, your {{membership_plan}} at {{gym_name}} expires on {{expiry_date}}. Call {{gym_phone}} to renew."
    );
    setEditorOpen(true);
  };

  const openEdit = (tpl: WhatsAppTemplate) => {
    setEditingTpl(tpl);
    setName(tpl.name);
    setTemplateCategory(tpl.templateCategory ?? "Membership Renewal Reminder");
    setMetaCategory(tpl.category);
    setChannel(tpl.channel ?? "WhatsApp");
    setBody(tpl.body);
    setEditorOpen(true);
  };

  const insertVariable = (varKey: string) => {
    setBody((prev) => `${prev}${prev.endsWith(" ") || prev === "" ? "" : " "}{{${varKey}}}`);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().toLowerCase().replace(/\s+/g, "_");
    if (!cleanName || !body.trim()) return;
    const vars = Array.from(body.matchAll(/\{\{(\w+)\}\}/g)).map((m) => m[1]);

    if (editingTpl) {
      updateWaTemplate(editingTpl.id, {
        name: cleanName,
        category: metaCategory,
        templateCategory,
        channel,
        body,
        variables: vars,
      });
      toast.success(`Template "${cleanName}" updated`);
    } else {
      addWaTemplate({
        name: cleanName,
        category: metaCategory,
        templateCategory,
        channel,
        language: "English (IN)",
        body,
        isActive: true,
        variables: vars,
      });
      toast.success(`Template "${cleanName}" created`);
    }
    setEditorOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Controls */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-3 min-w-[260px]">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search templates or body..."
                className="pl-9"
              />
            </div>
            <div className="w-full sm:w-60">
              <SelectField
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                options={[
                  { label: "All Categories (10)", value: "All" },
                  ...TEMPLATE_CATEGORIES.map((c) => ({ label: c, value: c })),
                ]}
              />
            </div>
            <div className="w-full sm:w-52">
              <SelectField
                value={sampleMemberId}
                onChange={(e) => setSampleMemberId(e.target.value)}
                options={members.slice(0, 8).map((m) => ({
                  label: `Preview as: ${m.fullName}`,
                  value: m.id,
                }))}
              />
            </div>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create Template
          </Button>
        </CardContent>
      </Card>

      {/* Templates Grid */}
      {filteredTemplates.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[#84918D]">
            No templates match your current filter. Click &ldquo;Create Template&rdquo; to add one.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredTemplates.map((tpl) => {
            const active = tpl.isActive ?? true;
            const previewText = renderTemplatePreview(
              tpl.body,
              sampleMember,
              activeGym?.name ?? commSettings.businessProfileName,
              commSettings.whatsappPhoneNumber
            );
            return (
              <Card key={tpl.id} className={!active ? "opacity-75" : ""}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="font-mono text-sm">{tpl.name}</CardTitle>
                        <Badge variant="neutral">{tpl.channel ?? "WhatsApp"}</Badge>
                        <StatusBadge status={tpl.status} />
                      </div>
                      <CardDescription className="mt-1">
                        {tpl.templateCategory ?? "General"} · {tpl.category} · {tpl.language}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={active}
                        onCheckedChange={() => {
                          toggleWaTemplateActive(tpl.id);
                          toast.success(`Template "${tpl.name}" ${active ? "deactivated" : "activated"}`);
                        }}
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-xs leading-relaxed text-[#202C2B]">
                    {previewText}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-1">
                      {tpl.variables.map((v) => (
                        <code
                          key={v}
                          className="rounded bg-[#E8F3EF] px-1.5 py-0.5 text-[10px] font-medium text-[#EA580C]"
                        >
                          {`{{${v}}}`}
                        </code>
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setPreviewTpl(tpl)}>
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </Button>
                      <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => openEdit(tpl)}>
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2"
                        onClick={() => {
                          duplicateWaTemplate(tpl.id);
                          toast.success(`Duplicated "${tpl.name}"`);
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-[#D96C6C] hover:text-[#D96C6C]"
                        onClick={() => setDeleteTarget(tpl)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Template Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingTpl ? "Edit Message Template" : "Create Message Template"}</DialogTitle>
            <DialogDescription>
              Use dynamic variables so messages auto-populate member, plan, dues, and trainer details.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Template Key Name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., renewal_reminder_vip"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Business Category</Label>
                <SelectField
                  value={templateCategory}
                  onChange={(e) => setTemplateCategory(e.target.value as TemplateCategory)}
                  options={TEMPLATE_CATEGORIES.map((c) => ({ label: c, value: c }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Channel</Label>
                <SelectField
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as CommunicationChannel)}
                  options={[
                    { label: "WhatsApp", value: "WhatsApp" },
                    { label: "SMS", value: "SMS" },
                    { label: "Email", value: "Email" },
                  ]}
                />
              </div>
              <div className="space-y-1">
                <Label>Meta / DLT Classification</Label>
                <SelectField
                  value={metaCategory}
                  onChange={(e) => setMetaCategory(e.target.value as "Utility" | "Marketing" | "Authentication")}
                  options={[
                    { label: "Utility (Transactional)", value: "Utility" },
                    { label: "Marketing (Promotional)", value: "Marketing" },
                    { label: "Authentication", value: "Authentication" },
                  ]}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Click to Insert Dynamic Variable</Label>
              <div className="flex flex-wrap gap-1.5">
                {DYNAMIC_TEMPLATE_VARIABLES.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => insertVariable(v.key)}
                    className="rounded-md border border-[#E4EAE5] bg-[#EEF2EA] px-2 py-1 font-mono text-[11px] text-[#202C2B] hover:border-[#075B55] hover:bg-[#E8F3EF] hover:text-[#EA580C] cursor-pointer"
                  >
                    + {`{{${v.key}}}`}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <Label>Message Body</Label>
              <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} required />
            </div>

            <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                Live Sample Preview ({sampleMember?.fullName ?? "Aarav Sharma"})
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#202C2B]">
                {renderTemplatePreview(
                  body,
                  sampleMember,
                  activeGym?.name ?? commSettings.businessProfileName,
                  commSettings.whatsappPhoneNumber
                )}
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingTpl ? "Save Changes" : "Save Template"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Preview Modal */}
      <Dialog open={Boolean(previewTpl)} onOpenChange={(o) => !o && setPreviewTpl(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Message Preview (Simulated)</DialogTitle>
            <DialogDescription>
              Rendered with sample data for {sampleMember?.fullName ?? "Aarav Sharma"}
            </DialogDescription>
          </DialogHeader>
          {previewTpl ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#A8D5C8] bg-[#E8F3EF]/60 p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#065F46]">
                  <span className="font-semibold">{commSettings.whatsappDisplayName}</span>
                  <span>{previewTpl.channel ?? "WhatsApp"}</span>
                </div>
                <p className="text-xs leading-relaxed text-[#202C2B]">
                  {renderTemplatePreview(
                    previewTpl.body,
                    sampleMember,
                    activeGym?.name ?? commSettings.businessProfileName,
                    commSettings.whatsappPhoneNumber
                  )}
                </p>
                <p className="text-right text-[10px] text-[#84918D]">10:15 AM · Demo Preview</p>
              </div>
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setPreviewTpl(null)}>
                  Close
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Message Template</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete <strong>{deleteTarget?.name}</strong>? Existing logs remain untouched.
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
                  deleteWaTemplate(deleteTarget.id);
                  toast.success(`Deleted template "${deleteTarget.name}"`);
                  setDeleteTarget(null);
                }
              }}
            >
              Delete Template
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
