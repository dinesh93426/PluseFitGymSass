import {
  AudienceSegmentFilters,
  CommunicationChannel,
  Lead,
  Member,
  OptOutContact,
  TemplateCategory,
} from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  "Membership Renewal Reminder",
  "Payment Due Reminder",
  "Welcome Message",
  "Birthday Wishes",
  "Trial Booking Confirmation",
  "Lead Follow-up",
  "Payment Confirmation",
  "Membership Expired",
  "Inactive Member Reminder",
  "Promotional Offers",
];

export const DYNAMIC_TEMPLATE_VARIABLES = [
  { key: "member_name", label: "Member Name", sample: "Aarav Sharma" },
  { key: "gym_name", label: "Gym Name", sample: "IronPeak Fitness" },
  { key: "membership_plan", label: "Membership Plan", sample: "Annual Elite" },
  { key: "expiry_date", label: "Expiry Date", sample: "28 Dec 2026" },
  { key: "amount_due", label: "Amount Due", sample: "₹4,500" },
  { key: "trainer_name", label: "Trainer Name", sample: "Vikramjeet Singh" },
  { key: "gym_phone", label: "Gym Phone", sample: "+91 22 4890 7700" },
] as const;

export const PRESET_AUDIENCES = [
  "All members",
  "All active members",
  "Expiring members",
  "Expired members",
  "Inactive members",
  "Members with pending payments",
  "New leads",
  "Trial users",
  "Members with birthdays this month",
] as const;

export type PresetAudience = (typeof PRESET_AUDIENCES)[number];

export interface AudienceMatchItem {
  id: string;
  name: string;
  phone: string;
  email: string;
  type: "Member" | "Lead";
  detail: string;
  branchId: string;
}

export function normalizePhone(phone: string): string {
  return phone.replace(/\s+/g, "").trim();
}

export function isOptedOut(
  phone: string,
  optOuts: OptOutContact[],
  channel?: CommunicationChannel,
  autoExclude = true
): boolean {
  if (!autoExclude) return false;
  const target = normalizePhone(phone);
  return optOuts.some((o) => {
    if (normalizePhone(o.phone) !== target) return false;
    if (!channel) return true;
    return o.channels.includes(channel);
  });
}

export function renderTemplatePreview(
  body: string,
  sampleMember?: Member | null,
  gymName = "IronPeak Fitness",
  gymPhone = "+91 22 4890 7700",
  extra?: {
    variables?: string[];
    offerDetails?: string;
    offerValidTill?: string;
  }
): string {
  const vars: Record<string, string> = {
    member_name: sampleMember?.fullName ?? "Aarav Sharma",
    name: sampleMember?.fullName ?? "Aarav Sharma",
    gym_name: gymName,
    gym: gymName,
    branch: "Bandra West",
    membership_plan: sampleMember?.currentPlanName ?? "Annual Elite",
    plan: sampleMember?.currentPlanName ?? "Annual Elite",
    expiry_date: sampleMember ? formatDate(sampleMember.planEndDate) : "28 Dec 2026",
    amount_due: sampleMember && sampleMember.pendingDue > 0 ? formatINR(sampleMember.pendingDue) : "₹2,500",
    trainer_name: "Vikramjeet Singh",
    trainer: "Vikramjeet Singh",
    gym_phone: gymPhone,
    pay_link: "https://pay.pulsefit.demo/upi/inv104",
    offer_details: extra?.offerDetails?.trim() || "Flat 20% off annual renewal this week!",
    offer_valid_till: extra?.offerValidTill?.trim() || "31 Dec 2026",
  };
  return body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (/^\d+$/.test(key) && extra?.variables) {
      const varName = extra.variables[Number(key) - 1];
      if (varName && vars[varName]) return vars[varName];
    }
    return vars[key] ?? `{{${key}}}`;
  });
}

export function getAgeGroup(dob?: string): string {
  if (!dob) return "Unknown";
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return "Unknown";
  const age = Math.floor((new Date("2026-12-11").getTime() - birth.getTime()) / (365.25 * 86400000));
  if (age <= 25) return "18-25";
  if (age <= 35) return "26-35";
  if (age <= 45) return "36-45";
  return "46+";
}

export function evaluateAudienceSegment(
  filters: AudienceSegmentFilters,
  members: Member[],
  leads: Lead[],
  optOuts: OptOutContact[],
  gymId: string,
  channel?: CommunicationChannel,
  autoExcludeOptOuts = true
): { matched: AudienceMatchItem[]; excludedCount: number } {
  const results: AudienceMatchItem[] = [];
  let excludedCount = 0;

  if (filters.entityScope === "Members" || filters.entityScope === "Both") {
    for (const m of members) {
      if (m.gymId !== gymId) continue;
      if (filters.branchId && filters.branchId !== "all" && m.branchId !== filters.branchId) continue;
      if (filters.membershipStatus && filters.membershipStatus !== "All" && m.status !== filters.membershipStatus) continue;
      if (filters.membershipPlanId && filters.membershipPlanId !== "All" && m.currentPlanId !== filters.membershipPlanId) continue;
      if (filters.paymentStatus && filters.paymentStatus !== "All" && (m.paymentStatus ?? "Paid") !== filters.paymentStatus) continue;
      if (filters.trainerName && filters.trainerName !== "All" && (m.assignedTrainerId ?? "Unassigned") !== filters.trainerName) continue;
      if (filters.joinedAfter && m.joinDate < filters.joinedAfter) continue;
      if (filters.ageGroup && filters.ageGroup !== "All" && getAgeGroup(m.dateOfBirth) !== filters.ageGroup) continue;
      if (filters.lastAttendanceDays && filters.lastAttendanceDays !== "Any") {
        const minDays = Number(filters.lastAttendanceDays.replace("+", ""));
        const lastVisit = m.lastVisitDate ? new Date(m.lastVisitDate).getTime() : 0;
        const diffDays = Math.floor((new Date("2026-12-11").getTime() - lastVisit) / 86400000);
        if (diffDays < minDays) continue;
      }

      if (isOptedOut(m.phone, optOuts, channel, autoExcludeOptOuts)) {
        excludedCount += 1;
        continue;
      }

      results.push({
        id: m.id,
        name: m.fullName,
        phone: m.phone,
        email: m.email,
        type: "Member",
        detail: `${m.currentPlanName} · ${m.status}`,
        branchId: m.branchId,
      });
    }
  }

  if (filters.entityScope === "Leads" || filters.entityScope === "Both") {
    for (const l of leads) {
      if (l.gymId !== gymId) continue;
      if (filters.branchId && filters.branchId !== "all" && l.branchId !== filters.branchId) continue;
      if (filters.leadSource && filters.leadSource !== "All" && l.source !== filters.leadSource) continue;
      if (filters.joinedAfter && l.createdAt < filters.joinedAfter) continue;

      if (isOptedOut(l.phone, optOuts, channel, autoExcludeOptOuts)) {
        excludedCount += 1;
        continue;
      }

      results.push({
        id: l.id,
        name: l.fullName,
        phone: l.phone,
        email: l.email,
        type: "Lead",
        detail: `${l.source} · ${l.stage}`,
        branchId: l.branchId,
      });
    }
  }

  return { matched: results, excludedCount };
}

export function evaluatePresetAudience(
  preset: string,
  members: Member[],
  leads: Lead[],
  optOuts: OptOutContact[],
  gymId: string,
  branchId: string,
  channel?: CommunicationChannel,
  autoExcludeOptOuts = true
): { count: number; excluded: number } {
  const branchMatch = (bId: string) => branchId === "all" || bId === branchId;
  let candidates: { phone: string }[] = [];

  switch (preset) {
    case "All members":
      candidates = members.filter((m) => m.gymId === gymId && branchMatch(m.branchId) && Boolean(m.phone));
      break;
    case "All active members":
      candidates = members.filter((m) => m.gymId === gymId && branchMatch(m.branchId) && m.status === "Active");
      break;
    case "Expiring members":
      candidates = members.filter((m) => m.gymId === gymId && branchMatch(m.branchId) && m.status === "Expiring Soon");
      break;
    case "Expired members":
      candidates = members.filter((m) => m.gymId === gymId && branchMatch(m.branchId) && m.status === "Expired");
      break;
    case "Inactive members":
      candidates = members.filter((m) => {
        if (m.gymId !== gymId || !branchMatch(m.branchId)) return false;
        const lastVisit = m.lastVisitDate ? new Date(m.lastVisitDate).getTime() : 0;
        return Math.floor((new Date("2026-12-11").getTime() - lastVisit) / 86400000) >= 7;
      });
      break;
    case "Members with pending payments":
      candidates = members.filter(
        (m) => m.gymId === gymId && branchMatch(m.branchId) && (m.pendingDue > 0 || m.paymentStatus === "Pending" || m.paymentStatus === "Partial")
      );
      break;
    case "New leads":
      candidates = leads.filter(
        (l) => l.gymId === gymId && branchMatch(l.branchId) && (l.stage === "New" || l.stage === "Contacted" || l.stage === "Interested")
      );
      break;
    case "Trial users":
      candidates = leads.filter(
        (l) => l.gymId === gymId && branchMatch(l.branchId) && (l.stage === "Trial Scheduled" || l.stage === "Trial Completed")
      );
      break;
    case "Members with birthdays this month":
      candidates = members.filter((m) => {
        if (m.gymId !== gymId || !branchMatch(m.branchId)) return false;
        if (!m.dateOfBirth) return false;
        return m.dateOfBirth.slice(5, 7) === "12";
      });
      break;
    default:
      candidates = members.filter((m) => m.gymId === gymId && branchMatch(m.branchId));
  }

  let excluded = 0;
  let valid = 0;
  for (const item of candidates) {
    if (isOptedOut(item.phone, optOuts, channel, autoExcludeOptOuts)) {
      excluded += 1;
    } else {
      valid += 1;
    }
  }
  return { count: valid, excluded };
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const csv = [headers, ...rows]
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
