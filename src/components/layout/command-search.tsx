"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Kanban, Search, Sparkles, User, Dumbbell } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useGymStore } from "@/store/useGymStore";
import { SIDEBAR_NAV } from "@/config/navigation";

export function CommandSearch() {
  const router = useRouter();
  const open = useGymStore((s) => s.commandSearchOpen);
  const setOpen = useGymStore((s) => s.setCommandSearchOpen);
  const members = useGymStore((s) => s.members);
  const leads = useGymStore((s) => s.leads);
  const trainers = useGymStore((s) => s.trainers);
  const activeGymId = useGymStore((s) => s.activeGymId);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  const allPages = useMemo(
    () => SIDEBAR_NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group }))),
    []
  );

  const q = query.trim().toLowerCase();

  const matchingPages = useMemo(
    () =>
      allPages
        .filter((p) => !q || p.label.toLowerCase().includes(q) || p.group.toLowerCase().includes(q))
        .slice(0, 6),
    [allPages, q]
  );

  const matchingMembers = useMemo(
    () =>
      members
        .filter(
          (m) =>
            m.gymId === activeGymId &&
            (!q ||
              m.fullName.toLowerCase().includes(q) ||
              m.memberCode.toLowerCase().includes(q) ||
              m.phone.includes(q))
        )
        .slice(0, 4),
    [members, activeGymId, q]
  );

  const matchingLeads = useMemo(
    () =>
      leads
        .filter(
          (l) =>
            l.gymId === activeGymId &&
            (!q || l.fullName.toLowerCase().includes(q) || l.phone.includes(q))
        )
        .slice(0, 3),
    [leads, activeGymId, q]
  );

  const matchingTrainers = useMemo(
    () =>
      trainers
        .filter(
          (t) =>
            t.gymId === activeGymId &&
            (!q || t.name.toLowerCase().includes(q) || t.specialty.toLowerCase().includes(q))
        )
        .slice(0, 3),
    [trainers, activeGymId, q]
  );

  const navigate = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="p-0 max-w-xl overflow-hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>Global Search</DialogTitle>
        </DialogHeader>
        <div className="flex items-center border-b border-[#E4EAE5] px-4 py-3">
          <Search className="mr-2.5 h-4 w-4 text-[#A3ADA8]" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to module, member, lead, or trainer..."
            className="border-0 px-0 focus-visible:ring-0 shadow-none"
          />
        </div>
        <div className="max-h-96 overflow-y-auto p-3 space-y-4">
          {matchingMembers.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#A3ADA8]">
                Members
              </p>
              {matchingMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => navigate(`/members/${m.id}`)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#EEF2EA] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <User className="h-3.5 w-3.5 text-[#075B55]" />
                    <span className="font-medium text-[#202C2B]">{m.fullName}</span>
                    <span className="font-mono text-[#84918D]">{m.memberCode}</span>
                  </span>
                  <span className="text-[#84918D]">{m.currentPlanName}</span>
                </button>
              ))}
            </div>
          )}

          {matchingLeads.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#A3ADA8]">
                CRM Leads
              </p>
              {matchingLeads.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => navigate(`/crm/${l.id}`)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#EEF2EA] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Kanban className="h-3.5 w-3.5 text-[#6D9FC4]" />
                    <span className="font-medium text-[#202C2B]">{l.fullName}</span>
                  </span>
                  <span className="text-[#84918D]">{l.stage}</span>
                </button>
              ))}
            </div>
          )}

          {matchingTrainers.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#A3ADA8]">
                Trainers
              </p>
              {matchingTrainers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigate(`/staff/${t.id}`)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#EEF2EA] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Dumbbell className="h-3.5 w-3.5 text-[#27845C]" />
                    <span className="font-medium text-[#202C2B]">{t.name}</span>
                  </span>
                  <span className="text-[#84918D]">{t.specialty}</span>
                </button>
              ))}
            </div>
          )}

          {matchingPages.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#A3ADA8]">
                Modules
              </p>
              {matchingPages.map((p) => (
                <button
                  key={p.href}
                  type="button"
                  onClick={() => navigate(p.href)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#EEF2EA] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-[#84918D]" />
                    <span className="font-medium text-[#202C2B]">{p.label}</span>
                    <span className="text-[#A3ADA8]">· {p.group}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#A3ADA8]" />
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
