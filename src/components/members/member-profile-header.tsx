"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronDown,
  Dumbbell,
  Edit2,
  Mail,
  MessageSquare,
  PauseCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MembershipBadge } from "./membership-badge";
import { Member } from "@/types/gym";
import { getInitials } from "@/lib/format";

export function MemberProfileHeader({
  member,
  branchName,
  onEdit,
  onRenew,
  onFreeze,
  onTransfer,
  onChangeTrainer,
  onUpdateStatus,
  onWhatsApp,
  onDelete,
}: {
  member: Member;
  branchName: string;
  onEdit: () => void;
  onRenew: () => void;
  onFreeze: () => void;
  onTransfer: () => void;
  onChangeTrainer: () => void;
  onUpdateStatus: () => void;
  onWhatsApp: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="space-y-3">
      <Link
        href="/members"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#84918D] hover:text-[#202C2B]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to All Members
      </Link>

      <div className="flex flex-col gap-4 rounded-xl border border-[#E4EAE5] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          {member.avatarUrl ? (
            <Image
              src={member.avatarUrl}
              alt={member.fullName}
              width={64}
              height={64}
              unoptimized
              className="h-16 w-16 shrink-0 rounded-2xl border border-[#E4EAE5] object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#075B55] text-xl font-bold text-white shadow-xs">
              {getInitials(member.fullName)}
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-[#202C2B]">{member.fullName}</h1>
              <span className="rounded-md border border-[#E4EAE5] bg-[#EEF2EA] px-2 py-0.5 font-mono text-xs font-semibold text-[#202C2B]">
                {member.memberCode}
              </span>
              <MembershipBadge status={member.status} />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#84918D]">
              <span className="inline-flex items-center gap-1 font-mono">
                <Phone className="h-3.5 w-3.5 text-[#A3ADA8]" />
                {member.phone}
              </span>
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5 text-[#A3ADA8]" />
                {member.email}
              </span>
              <span>Branch: <strong className="text-[#202C2B]">{branchName}</strong></span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onWhatsApp}>
            <MessageSquare className="h-3.5 w-3.5 text-[#27845C]" />
            WhatsApp
          </Button>
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Edit2 className="h-3.5 w-3.5" />
            Edit Member
          </Button>
          <Button size="sm" onClick={onRenew}>
            <RefreshCw className="h-3.5 w-3.5" />
            Renew Membership
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                Actions
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-52">
              <DropdownMenuItem onClick={onFreeze}>
                <PauseCircle className="h-3.5 w-3.5 text-[#6D9FC4]" />
                Freeze Membership
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onTransfer}>
                <ArrowLeftRight className="h-3.5 w-3.5 text-[#84918D]" />
                Transfer Membership
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onChangeTrainer}>
                <Dumbbell className="h-3.5 w-3.5 text-[#075B55]" />
                Change Assigned Trainer
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onUpdateStatus}>
                <ShieldCheck className="h-3.5 w-3.5 text-[#27845C]" />
                Update Member Status
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onDelete}
                className="text-[#D96C6C] focus:bg-[#F9EBEB] focus:text-[#D96C6C]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Member
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}
