import { LeadScoreCategory, LeadSource, LeadStage, Prisma, TrialStatus } from "@prisma/client";

export interface LeadScoreResult {
  score: number;
  category: LeadScoreCategory;
  reasons: string[];
}

const SOURCE_POINTS: Record<LeadSource, number> = {
  REFERRAL: 20,
  WALK_IN: 18,
  WHATSAPP: 14,
  WEBSITE: 14,
  PHONE_CALL: 12,
  GOOGLE: 12,
  INSTAGRAM: 12,
  FACEBOOK: 10,
  ADVERTISEMENT: 8,
  OTHER: 6,
};

const STAGE_POINTS: Record<LeadStage, number> = {
  NEW: 5,
  CONTACTED: 12,
  FOLLOW_UP: 15,
  INTERESTED: 20,
  TRIAL_SCHEDULED: 24,
  TRIAL_COMPLETED: 28,
  NEGOTIATION: 30,
  CONVERTED: 100,
  LOST: 0,
};

/**
 * Transparent rule-based lead scoring engine (0–100).
 * Never considers sensitive personal attributes such as gender or age.
 */
export function calculateLeadScore(params: {
  source: LeadSource;
  stage: LeadStage;
  interestPlan?: string | null;
  interestedPlanId?: string | null;
  estimatedValueInr: number;
  lastContactedAt?: Date | null;
  completedFollowUps: number;
  trials: Array<{ status: TrialStatus }>;
  referenceNow?: Date;
}): LeadScoreResult {
  if (params.stage === "CONVERTED") {
    return { score: 100, category: "HOT", reasons: ["Lead converted to gym member"] };
  }
  if (params.stage === "LOST") {
    return { score: 0, category: "COLD", reasons: ["Lead marked as LOST"] };
  }

  const reasons: string[] = [];
  let total = 0;

  const srcPts = SOURCE_POINTS[params.source] ?? 6;
  total += srcPts;
  reasons.push(`Lead source (${params.source}): +${srcPts}`);

  const stagePts = STAGE_POINTS[params.stage] ?? 5;
  total += stagePts;
  reasons.push(`Pipeline stage (${params.stage}): +${stagePts}`);

  if (params.interestedPlanId || params.interestPlan) {
    total += 10;
    reasons.push("Membership plan interest specified: +10");
  }
  if (params.estimatedValueInr >= 5000) {
    total += 5;
    reasons.push("Higher estimated plan value (>= INR 5000): +5");
  }

  if (params.completedFollowUps > 0) {
    const fuPts = Math.min(15, params.completedFollowUps * 5);
    total += fuPts;
    reasons.push(`Completed follow-ups (${params.completedFollowUps}): +${fuPts}`);
  }

  const hasCompletedTrial = params.trials.some((t) => t.status === "COMPLETED");
  const hasScheduledTrial = params.trials.some(
    (t) => t.status === "SCHEDULED" || t.status === "CONFIRMED"
  );
  if (hasCompletedTrial) {
    total += 15;
    reasons.push("Attended gym trial session: +15");
  } else if (hasScheduledTrial) {
    total += 8;
    reasons.push("Trial session booked: +8");
  }

  if (params.lastContactedAt) {
    const now = params.referenceNow ?? new Date();
    const daysSinceContact = Math.floor(
      (now.getTime() - params.lastContactedAt.getTime()) / (24 * 60 * 60 * 1000)
    );
    if (daysSinceContact <= 3) {
      total += 10;
      reasons.push("Recent engagement within 3 days: +10");
    } else if (daysSinceContact <= 7) {
      total += 5;
      reasons.push("Engaged within last 7 days: +5");
    }
  }

  const score = Math.max(0, Math.min(100, total));
  const category: LeadScoreCategory = score >= 70 ? "HOT" : score >= 40 ? "WARM" : "COLD";

  return { score, category, reasons };
}

export async function recomputeAndPersistLeadScoreTx(
  tx: Prisma.TransactionClient,
  leadId: string,
  triggerEvent: string
) {
  const lead = await tx.lead.findUnique({
    where: { id: leadId },
    include: {
      followUps: { where: { status: "COMPLETED" }, select: { id: true } },
      trials: { select: { status: true } },
    },
  });
  if (!lead) return null;

  const computed = calculateLeadScore({
    source: lead.source,
    stage: lead.stage,
    interestPlan: lead.interestPlan,
    interestedPlanId: lead.interestedPlanId,
    estimatedValueInr: Number(lead.estimatedValueInr),
    lastContactedAt: lead.lastContactedAt,
    completedFollowUps: lead.followUps.length,
    trials: lead.trials,
  });

  const changed =
    lead.score !== computed.score ||
    lead.scoreCategory !== computed.category ||
    !lead.scoreUpdatedAt;

  const updated = await tx.lead.update({
    where: { id: lead.id },
    data: {
      score: computed.score,
      scoreCategory: computed.category,
      scoreReasons: computed.reasons,
      scoreUpdatedAt: new Date(),
    },
  });

  if (changed) {
    await tx.leadScoreHistory.create({
      data: {
        organizationId: lead.organizationId,
        leadId: lead.id,
        score: computed.score,
        category: computed.category,
        reasons: computed.reasons,
        triggerEvent,
      },
    });
  }

  return updated;
}
