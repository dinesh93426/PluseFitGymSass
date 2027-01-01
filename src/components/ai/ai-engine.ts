import {
  AttendanceLog,
  ClassBooking,
  GymClass,
  Lead,
  LeadFollowUp,
  Member,
  MembershipPlan,
  PaymentTransaction,
  RevenueLeakageItem,
  Trainer,
  TrialBooking,
} from "@/types/gym";
import { formatINR } from "@/lib/format";

export interface MemberChurnAnalysis {
  member: Member;
  daysSinceLastVisit: number;
  daysUntilExpiry: number;
  attendanceTrend: "Declining" | "Steady" | "Strong";
  riskScore: number; // 0-100 rule-based demo score
  riskCategory: "High" | "Medium" | "Low";
  estimatedRevenueAtRisk: number;
  reasons: string[];
  ruleBreakdown: { factor: string; impactPoints: number; note: string }[];
}

export function evaluateMemberChurn(
  member: Member,
  plans: MembershipPlan[],
  inactivityThresholdDays = 10
): MemberChurnAnalysis {
  const now = new Date();
  const refMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const lastVisitMs = member.lastVisitDate ? new Date(member.lastVisitDate).getTime() : refMs - 20 * 86400000;
  const daysSinceLastVisit = Math.max(0, Math.floor((refMs - lastVisitMs) / 86400000));
  const endMs = new Date(member.planEndDate).getTime();
  const daysUntilExpiry = Math.ceil((endMs - refMs) / 86400000);

  let score = 10;
  const ruleBreakdown: { factor: string; impactPoints: number; note: string }[] = [];
  const reasons: string[] = [];

  if (daysSinceLastVisit >= 15) {
    score += 38;
    ruleBreakdown.push({
      factor: "Inactivity Window",
      impactPoints: 38,
      note: `${daysSinceLastVisit} days since last visit (>= 15 days)`,
    });
    reasons.push(`No visit in ${daysSinceLastVisit} days`);
  } else if (daysSinceLastVisit >= inactivityThresholdDays) {
    score += 24;
    ruleBreakdown.push({
      factor: "Inactivity Window",
      impactPoints: 24,
      note: `${daysSinceLastVisit} days since last visit`,
    });
    reasons.push(`${daysSinceLastVisit} days inactive`);
  } else {
    ruleBreakdown.push({
      factor: "Inactivity Window",
      impactPoints: 0,
      note: `Visited ${daysSinceLastVisit} day(s) ago (Healthy)`,
    });
  }

  if (member.visitsThisMonth <= 2) {
    score += 20;
    ruleBreakdown.push({
      factor: "Attendance Frequency",
      impactPoints: 20,
      note: `Only ${member.visitsThisMonth} visit(s) this month`,
    });
    reasons.push(`Low monthly attendance (${member.visitsThisMonth} visits)`);
  } else if (member.visitsThisMonth <= 5) {
    score += 10;
    ruleBreakdown.push({
      factor: "Attendance Frequency",
      impactPoints: 10,
      note: `${member.visitsThisMonth} visits this month`,
    });
  } else {
    ruleBreakdown.push({
      factor: "Attendance Frequency",
      impactPoints: 0,
      note: `${member.visitsThisMonth} visits this month (Consistent)`,
    });
  }

  if (member.status === "Expired" || daysUntilExpiry <= 0) {
    score += 22;
    ruleBreakdown.push({
      factor: "Membership Expiry",
      impactPoints: 22,
      note: `Expired (${Math.abs(daysUntilExpiry)}d past end date)`,
    });
    reasons.push("Membership expired");
  } else if (daysUntilExpiry <= 10) {
    score += 14;
    ruleBreakdown.push({
      factor: "Membership Expiry",
      impactPoints: 14,
      note: `Expires in ${daysUntilExpiry} day(s)`,
    });
    reasons.push(`Expiring in ${daysUntilExpiry} days`);
  } else {
    ruleBreakdown.push({
      factor: "Membership Expiry",
      impactPoints: 0,
      note: `${daysUntilExpiry} days remaining`,
    });
  }

  if (member.pendingDue > 0 || member.paymentStatus === "Pending" || member.paymentStatus === "Partial") {
    score += 15;
    ruleBreakdown.push({
      factor: "Payment History",
      impactPoints: 15,
      note: `Pending balance ${formatINR(member.pendingDue)}`,
    });
    reasons.push("Pending payment balance");
  }

  if (!member.workoutPlanId && !member.assignedTrainerId) {
    score += 8;
    ruleBreakdown.push({
      factor: "Engagement & Coaching",
      impactPoints: 8,
      note: "No assigned workout plan or trainer",
    });
    reasons.push("No assigned workout/trainer");
  }

  score = Math.min(98, Math.max(5, score));
  const riskCategory: "High" | "Medium" | "Low" =
    score >= 65 || member.churnRisk === "High"
      ? "High"
      : score >= 35 || member.churnRisk === "Medium"
        ? "Medium"
        : "Low";

  const planObj = plans.find((p) => p.id === member.currentPlanId);
  const estimatedRevenueAtRisk =
    riskCategory === "Low" ? 0 : (member.pendingDue || planObj?.priceInr || 3500);

  const attendanceTrend: "Declining" | "Steady" | "Strong" =
    daysSinceLastVisit >= 10 || member.visitsThisMonth <= 3
      ? "Declining"
      : member.visitsThisMonth >= 10
        ? "Strong"
        : "Steady";

  if (reasons.length === 0) {
    reasons.push("Consistent check-ins and paid status");
  }

  return {
    member,
    daysSinceLastVisit,
    daysUntilExpiry,
    attendanceTrend,
    riskScore: score,
    riskCategory,
    estimatedRevenueAtRisk,
    reasons,
    ruleBreakdown,
  };
}

export interface LeadConversionAnalysis {
  lead: Lead;
  probabilityPct: number;
  bucket: "Likely to Convert" | "Immediate Follow-up" | "Trial Pending Conversion" | "Low Engagement";
  reasons: string[];
}

export function evaluateLeadConversion(
  lead: Lead,
  followUps: LeadFollowUp[],
  trialBookings: TrialBooking[]
): LeadConversionAnalysis {
  const leadFUs = followUps.filter((f) => f.leadId === lead.id);
  const leadTrials = trialBookings.filter((t) => t.leadId === lead.id);

  let score = 25;
  const reasons: string[] = [];

  if (lead.source === "Referral" || lead.source === "Walk-in") {
    score += 22;
    reasons.push(`High-intent source (${lead.source})`);
  } else if (lead.source === "Instagram" || lead.source === "Google") {
    score += 14;
    reasons.push(`Active digital source (${lead.source})`);
  }

  if (lead.stage === "Negotiation" || lead.stage === "Trial Completed") {
    score += 32;
    reasons.push(`Advanced pipeline stage (${lead.stage})`);
  } else if (lead.stage === "Trial Scheduled" || lead.stage === "Interested") {
    score += 18;
    reasons.push(`Active interest (${lead.stage})`);
  } else if (lead.stage === "New") {
    score += 8;
    reasons.push("Fresh enquiry awaiting fast response");
  }

  if (leadTrials.some((t) => t.status === "Completed" || t.status === "Confirmed")) {
    score += 15;
    reasons.push("Trial session confirmed/completed");
  }

  if (leadFUs.some((f) => f.status === "Completed")) {
    score += 8;
    reasons.push("Completed follow-up touchpoint");
  } else if (leadFUs.some((f) => f.status === "Overdue")) {
    score -= 10;
    reasons.push("Overdue follow-up task needs immediate action");
  }

  const probabilityPct = Math.min(95, Math.max(12, score));
  let bucket: LeadConversionAnalysis["bucket"] = "Low Engagement";
  if (lead.stage === "Trial Completed" || lead.stage === "Trial Scheduled") {
    bucket = "Trial Pending Conversion";
  } else if (probabilityPct >= 65) {
    bucket = "Likely to Convert";
  } else if (lead.stage === "New" || leadFUs.some((f) => f.status === "Overdue")) {
    bucket = "Immediate Follow-up";
  }

  return {
    lead,
    probabilityPct,
    bucket,
    reasons,
  };
}

export interface CopilotContextData {
  activeGymName: string;
  members: Member[];
  plans: MembershipPlan[];
  payments: PaymentTransaction[];
  leads: Lead[];
  trainers: Trainer[];
  classes: GymClass[];
  classBookings: ClassBooking[];
  attendance: AttendanceLog[];
  leakageItems: RevenueLeakageItem[];
}

export function generateSimulatedCopilotReply(
  prompt: string,
  ctx: CopilotContextData
): { content: string; metrics: { label: string; value: string }[] } {
  const lower = prompt.toLowerCase();
  const activePlans = ctx.plans;

  const paidRevenue = ctx.payments
    .filter((p) => p.status === "Paid" || p.status === "Partially Paid")
    .reduce((s, p) => s + (p.amountPaid ?? p.amount), 0);
  const pendingDues = ctx.payments
    .filter((p) => p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid")
    .reduce((s, p) => s + (p.amount - (p.amountPaid ?? 0)), 0);

  const churnList = ctx.members.map((m) => evaluateMemberChurn(m, activePlans));
  const highRisk = churnList.filter((c) => c.riskCategory === "High");
  const expiringWeek = churnList.filter((c) => c.daysUntilExpiry >= 0 && c.daysUntilExpiry <= 7);

  // Top plan by member count * price
  const planRevMap = new Map<string, { name: string; rev: number; count: number }>();
  ctx.members.forEach((m) => {
    const plan = activePlans.find((p) => p.id === m.currentPlanId);
    const val = plan?.priceInr ?? 3000;
    const prev = planRevMap.get(m.currentPlanName) ?? { name: m.currentPlanName, rev: 0, count: 0 };
    planRevMap.set(m.currentPlanName, { name: m.currentPlanName, rev: prev.rev + val, count: prev.count + 1 });
  });
  const topPlan = Array.from(planRevMap.values()).sort((a, b) => b.rev - a.rev)[0];

  const topTrainer = [...ctx.trainers].sort((a, b) => b.monthlySessionsCompleted - a.monthlySessionsCompleted)[0];
  const openLeads = ctx.leads.filter((l) => l.stage !== "Converted" && l.stage !== "Lost");
  const openLeakage = ctx.leakageItems.filter((l) => l.status === "Open");
  const leakageSum = openLeakage.reduce((s, l) => s + l.estimatedLossInr, 0);

  if (lower.includes("cancel") || lower.includes("churn") || lower.includes("risk")) {
    return {
      content: `Rule-based demo churn analysis identified **${highRisk.length} high-risk members**: ${
        highRisk.slice(0, 4).map((h) => `${h.member.fullName} (Score ${h.riskScore})`).join(", ") || "None"
      }. Key drivers are 10–17 days of inactivity, expiring monthly plans, and unpaid balances.`,
      metrics: [
        { label: "High-Risk Members", value: String(highRisk.length) },
        { label: "Revenue at Risk", value: formatINR(highRisk.reduce((s, h) => s + h.estimatedRevenueAtRisk, 0)) },
        { label: "Top Reason", value: "Inactivity >=10d" },
      ],
    };
  }

  if (lower.includes("expire") && lower.includes("week")) {
    return {
      content: `There are **${expiringWeek.length} memberships expiring within 7 days** (${
        expiringWeek.slice(0, 4).map((e) => e.member.fullName).join(", ") || "none in current filter"
      }). Sending the 7-day renewal reminder template ahead of expiry typically lifts renewals above 80% (demo benchmark).`,
      metrics: [
        { label: "Expiring (7 Days)", value: String(expiringWeek.length) },
        { label: "Est. Renewal Value", value: formatINR(expiringWeek.reduce((s, e) => s + (e.estimatedRevenueAtRisk || 3500), 0)) },
        { label: "Recommended Flow", value: "7d WhatsApp" },
      ],
    };
  }

  if (lower.includes("which membership plan") || lower.includes("most revenue")) {
    return {
      content: `**${topPlan?.name ?? "Annual All-Access"}** generates the highest demo membership value (${formatINR(
        topPlan?.rev ?? 180000
      )} across ${topPlan?.count ?? 8} active members), driven by strong upfront annual retention and lower churn.`,
      metrics: [
        { label: "Top Plan", value: topPlan?.name ?? "Annual All-Access" },
        { label: "Est. Plan Value", value: formatINR(topPlan?.rev ?? 180000) },
        { label: "Enrolled Members", value: String(topPlan?.count ?? 8) },
      ],
    };
  }

  if (lower.includes("highest attendance") || lower.includes("days")) {
    return {
      content: `**Saturday (468 check-ins, 89% capacity)** and **Wednesday (438 check-ins, 83% capacity)** record the highest floor attendance, with peak rush between **6:00 PM – 8:00 PM** and **7:00 AM – 9:00 AM** (demo occupancy data).`,
      metrics: [
        { label: "Peak Day", value: "Saturday (468)" },
        { label: "Peak Window", value: "6 PM – 8 PM" },
        { label: "Lowest Day", value: "Sunday (245)" },
      ],
    };
  }

  if (lower.includes("leads") && lower.includes("contact")) {
    const priorityLeads = openLeads
      .filter((l) => l.stage === "New" || l.stage === "Trial Completed" || l.stage === "Negotiation")
      .slice(0, 4);
    return {
      content: `Staff should prioritize **${priorityLeads.length} high-priority leads today**: ${
        priorityLeads.map((l) => `${l.fullName} (${l.stage})`).join(", ") || "No urgent leads"
      }. Trial Completed and New leads contacted within 4 hours show the strongest demo conversion.`,
      metrics: [
        { label: "Open Pipeline", value: String(openLeads.length) },
        { label: "Priority Today", value: String(priorityLeads.length) },
        { label: "Est. Pipeline", value: formatINR(openLeads.reduce((s, l) => s + l.estimatedValue, 0)) },
      ],
    };
  }

  if (lower.includes("decrease") || lower.includes("leak")) {
    return {
      content: `Any short-term collection dip in demo logs stems from **${formatINR(
        pendingDues
      )} in pending/overdue dues** and **${formatINR(leakageSum)} in open revenue leakage** (${openLeakage.length} flagged issues such as unpaid gate check-ins and unbilled PT sessions).`,
      metrics: [
        { label: "Pending Dues", value: formatINR(pendingDues) },
        { label: "Open Leakage", value: formatINR(leakageSum) },
        { label: "Flagged Alerts", value: String(openLeakage.length) },
      ],
    };
  }

  if (lower.includes("improve") && lower.includes("retention")) {
    return {
      content: `Three high-leverage retention steps grounded in your store data: (1) Trigger 7-day & 15-day inactivity coach check-ins for **${highRisk.length} high-risk members**, (2) Enroll solo gym floor members into Wed/Thu group classes (pilates & spin have open slots), and (3) Convert monthly payers into quarterly/annual plans.`,
      metrics: [
        { label: "High-Risk Target", value: String(highRisk.length) },
        { label: "Class Open Cap", value: "35% Wed/Thu" },
        { label: "Target Uplift (Demo)", value: "+12% retention" },
      ],
    };
  }

  if (lower.includes("trainer") && lower.includes("workload")) {
    return {
      content: `**${topTrainer?.name ?? "Zaid Khan"}** carries the highest PT workload with **${
        topTrainer?.monthlySessionsCompleted ?? 124
      } monthly sessions** and **${topTrainer?.activeClients ?? 15}/${topTrainer?.maxClients ?? 18}** active PT clients. Consider balancing new PT inquiries toward trainers under 75% capacity.`,
      metrics: [
        { label: "Highest Load", value: topTrainer?.name ?? "Zaid Khan" },
        { label: "Monthly Sessions", value: String(topTrainer?.monthlySessionsCompleted ?? 124) },
        { label: "Active PT Load", value: `${topTrainer?.activeClients ?? 15}/${topTrainer?.maxClients ?? 18}` },
      ],
    };
  }

  // Default / "How much revenue did my gym generate this month?"
  return {
    content: `${ctx.activeGymName} recorded **${formatINR(paidRevenue)}** across tracked local transactions (with **₹24.85 L** aggregate monthly branch benchmark in demo analytics) and **${formatINR(
      pendingDues
    )}** in pending collections. Simulated next-month forecast points to **₹29.20 L**.`,
    metrics: [
      { label: "Ledger Collected", value: formatINR(paidRevenue) },
      { label: "Pending Dues", value: formatINR(pendingDues) },
      { label: "Dec Benchmark (Demo)", value: "₹24.85 L" },
    ],
  };
}
