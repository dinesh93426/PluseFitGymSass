import { AiRiskLevel } from "@prisma/client";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface ChurnScoringInput {
  visitCount30d: number;
  prevVisitCount30d: number;
  daysSinceLastVisit: number | null;
  daysToExpiry: number | null;
  renewalCount: number;
  overdueAmountInr: number;
  daysPastDue: number;
  classBookings30d: number;
  memberStatus: string;
}

export interface ChurnScoringResult {
  score: number;
  riskLevel: AiRiskLevel;
  factors: string[];
  recommendedAction: string;
  disclaimer: string;
}

/**
 * Transparent heuristic churn-risk scorer (0–100).
 * Heuristic indicator only — not a statistically calibrated probability of cancellation.
 */
export function computeMemberChurnRisk(input: ChurnScoringInput): ChurnScoringResult {
  let score = 10; // Baseline operational churn exposure
  const factors: string[] = [];

  // 1. Inactivity & Days since last visit
  if (input.daysSinceLastVisit === null) {
    score += 22;
    factors.push("No recorded gym check-ins yet");
  } else if (input.daysSinceLastVisit >= 21) {
    score += 32;
    factors.push(`No visit in ${input.daysSinceLastVisit} days (>= 21 days)`);
  } else if (input.daysSinceLastVisit >= 14) {
    score += 22;
    factors.push(`No visit in ${input.daysSinceLastVisit} days (14-20 days)`);
  } else if (input.daysSinceLastVisit >= 7) {
    score += 10;
    factors.push(`Moderate gap since last visit (${input.daysSinceLastVisit} days)`);
  }

  // 2. Attendance decline vs prior 30-day window
  if (input.prevVisitCount30d >= 4 && input.visitCount30d < input.prevVisitCount30d * 0.5) {
    score += 18;
    factors.push(
      `Visit frequency declined from ${input.prevVisitCount30d} to ${input.visitCount30d} visits/30d`
    );
  } else if (input.visitCount30d <= 2) {
    score += 10;
    factors.push(`Low recent utilization (${input.visitCount30d} visits in last 30 days)`);
  }

  // 3. Membership expiry proximity
  if (input.daysToExpiry !== null) {
    if (input.daysToExpiry <= 0) {
      score += 18;
      factors.push("Current membership has expired");
    } else if (input.daysToExpiry <= 7) {
      score += 14;
      factors.push(`Membership expires in ${input.daysToExpiry} day(s)`);
    } else if (input.daysToExpiry <= 15) {
      score += 8;
      factors.push(`Membership expires within 15 days (${input.daysToExpiry} days left)`);
    }
  } else {
    score += 15;
    factors.push("No active membership plan found");
  }

  // 4. Payment delays & overdue balance
  if (input.overdueAmountInr > 0) {
    score += input.daysPastDue >= 7 ? 16 : 10;
    factors.push(
      `Overdue invoice balance of INR ${round2(input.overdueAmountInr)} (${input.daysPastDue}d overdue)`
    );
  }

  // 5. Retention stabilizers (loyalty & group engagement)
  if (input.renewalCount >= 1) {
    score -= 10;
  }
  if (input.classBookings30d >= 2) {
    score -= 8;
  }
  if (input.memberStatus === "FROZEN") {
    score = Math.min(score, 55);
    factors.push("Membership is currently FROZEN (monitor return-date engagement)");
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const riskLevel: AiRiskLevel =
    finalScore >= 70 ? "HIGH" : finalScore >= 40 ? "MEDIUM" : "LOW";

  let recommendedAction = "Continue standard onboarding/engagement touchpoints.";
  if (riskLevel === "HIGH") {
    recommendedAction =
      input.overdueAmountInr > 0
        ? "Schedule a personal call to resolve overdue dues and offer a trainer check-in session."
        : "Assign trainer/staff for an immediate check-in call and complimentary goal review.";
  } else if (riskLevel === "MEDIUM") {
    recommendedAction =
      input.daysToExpiry !== null && input.daysToExpiry <= 15
        ? "Reach out with early renewal options and class recommendations."
        : "Send an encouraging check-in prompt or suggest a group fitness session.";
  }

  return {
    score: finalScore,
    riskLevel,
    factors: factors.length > 0 ? factors : ["Healthy attendance and current payment standing"],
    recommendedAction,
    disclaimer:
      "Transparent rule-based heuristic score (0-100); not a statistically validated probability of cancellation.",
  };
}

export function computeRenewalInsight(params: {
  churn: ChurnScoringResult;
  daysToExpiry: number | null;
  renewalCount: number;
  overdueAmountInr: number;
  visitCount30d: number;
}) {
  let suggestedFollowUpTiming = "14 days before expiry";
  if (params.daysToExpiry === null || params.daysToExpiry <= 0) {
    suggestedFollowUpTiming = "Immediate win-back outreach today";
  } else if (params.daysToExpiry <= 3) {
    suggestedFollowUpTiming = "Within 24 hours (urgent renewal window)";
  } else if (params.daysToExpiry <= 7) {
    suggestedFollowUpTiming = "Within 48 hours";
  }

  const retentionAction =
    params.renewalCount === 0 && params.visitCount30d < 4
      ? "Book a 1-on-1 fitness reassessment to demonstrate value before presenting renewal pricing."
      : params.overdueAmountInr > 0
        ? "Clear pending invoice balance first and offer structured installment/quarterly renewal."
        : "Share personalized multi-month renewal incentive aligned with attended classes/trainer.";

  return {
    renewalRiskCategory: params.churn.riskLevel,
    reasons: params.churn.factors,
    suggestedFollowUpTiming,
    recommendedRetentionAction: retentionAction,
    disclaimer:
      "Advisory insight only; no membership status or message is altered automatically.",
  };
}

export interface MonthlyRevenuePoint {
  month: string; // YYYY-MM
  revenueInr: number;
}

export function computeRevenueForecast(params: {
  monthlySeries: MonthlyRevenuePoint[];
  upcomingExpiringValueInr: number;
  overdueRecoveryInr: number;
  forecastPeriod: string;
}) {
  const n = params.monthlySeries.length;
  const historicalTotal = params.monthlySeries.reduce((s, p) => s + p.revenueInr, 0);
  const insufficientData = n < 3;

  if (n === 0) {
    return {
      forecastPeriod: params.forecastPeriod,
      historicalRevenueInr: 0,
      forecastedRevenueInr: round2(params.upcomingExpiringValueInr * 0.6),
      expectedGrowthPct: 0,
      confidenceLowInr: 0,
      confidenceHighInr: round2(params.upcomingExpiringValueInr),
      contributingFactors: ["No historical settled payment records found yet"],
      limitations:
        "Insufficient historical payment data (0 months). Forecast relies only on upcoming expiring plan value and is not guaranteed revenue.",
      isEstimateOnly: true,
    };
  }

  // Weighted moving average giving more weight to recent months + clamped linear slope
  let weightSum = 0;
  let weightedSum = 0;
  for (let i = 0; i < n; i += 1) {
    const w = i + 1;
    weightSum += w;
    weightedSum += params.monthlySeries[i]!.revenueInr * w;
  }
  const wma = weightedSum / weightSum;

  const lastMonthRev = params.monthlySeries[n - 1]!.revenueInr;
  const prevMonthRev = n >= 2 ? params.monthlySeries[n - 2]!.revenueInr : lastMonthRev;
  const rawSlope = n >= 2 ? (lastMonthRev - params.monthlySeries[0]!.revenueInr) / Math.max(1, n - 1) : 0;
  const boundedTrend = Math.max(-wma * 0.25, Math.min(wma * 0.25, rawSlope * 0.5));

  const pipelineLift =
    params.upcomingExpiringValueInr * 0.2 + params.overdueRecoveryInr * 0.35;

  const baseForecast = Math.max(0, wma + boundedTrend + (wma === 0 ? pipelineLift : pipelineLift * 0.25));

  // Sample standard deviation for uncertainty band
  const mean = historicalTotal / n;
  const variance =
    params.monthlySeries.reduce((sum, p) => sum + Math.pow(p.revenueInr - mean, 2), 0) /
    Math.max(1, n);
  const stdDev = Math.sqrt(variance);
  const uncertaintySpread = Math.max(baseForecast * 0.12, stdDev);

  const baselineComp = lastMonthRev > 0 ? lastMonthRev : mean;
  const expectedGrowthPct =
    baselineComp > 0 ? round2(((baseForecast - baselineComp) / baselineComp) * 100) : 0;

  const factors: string[] = [
    `Weighted moving average across ${n} month(s): INR ${round2(wma)}`,
    `Upcoming 30-day renewal pipeline value: INR ${round2(params.upcomingExpiringValueInr)}`,
  ];
  if (params.overdueRecoveryInr > 0) {
    factors.push(`Recoverable overdue invoice dues: INR ${round2(params.overdueRecoveryInr)}`);
  }
  if (n >= 2 && lastMonthRev !== prevMonthRev) {
    factors.push(
      `Latest month trend vs prior month: ${lastMonthRev >= prevMonthRev ? "+" : ""}${round2(lastMonthRev - prevMonthRev)} INR`
    );
  }

  return {
    forecastPeriod: params.forecastPeriod,
    historicalRevenueInr: round2(historicalTotal),
    forecastedRevenueInr: round2(baseForecast),
    expectedGrowthPct,
    confidenceLowInr: round2(Math.max(0, baseForecast - uncertaintySpread)),
    confidenceHighInr: round2(baseForecast + uncertaintySpread),
    contributingFactors: factors,
    limitations: insufficientData
      ? `Limited historical data (${n} month(s); 3+ months recommended for seasonal stability). Estimate is statistical guidance, not guaranteed revenue.`
      : "Based on historical collections, linear trend, and pending renewals/dues; not guaranteed revenue.",
    isEstimateOnly: true,
  };
}

export function computeBusinessHealthScore(params: {
  revenueGrowthPct: number;
  retentionRatePct: number;
  attendanceEngagementPct: number;
  leadConversionPct: number;
  collectionRatePct: number;
  renewalRatePct: number;
}) {
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

  const revenueScore = clamp(65 + Math.max(-45, Math.min(35, params.revenueGrowthPct)));
  const retentionScore = clamp(params.retentionRatePct);
  const attendanceScore = clamp(params.attendanceEngagementPct);
  const leadScore = clamp(params.leadConversionPct * 2.5); // 40% conversion = 100
  const collectionScore = clamp(params.collectionRatePct);
  const renewalScore = clamp(params.renewalRatePct);

  const overallScore = Math.round(
    revenueScore * 0.22 +
      retentionScore * 0.2 +
      attendanceScore * 0.16 +
      leadScore * 0.14 +
      collectionScore * 0.14 +
      renewalScore * 0.14
  );

  const categoryScores = {
    revenuePerformance: revenueScore,
    membershipRetention: retentionScore,
    memberAttendance: attendanceScore,
    leadConversion: leadScore,
    paymentCollection: collectionScore,
    membershipRenewalPerformance: renewalScore,
  };

  const labels: Array<[string, number, string]> = [
    ["Revenue performance", revenueScore, "Review pricing tiers and PT add-on packages to lift monthly revenue."],
    ["Membership retention", retentionScore, "Engage high-churn members early before plan expiration."],
    ["Member attendance", attendanceScore, "Launch 14-day inactive outreach and promote group classes."],
    ["Lead conversion", leadScore, "Tighten 15-minute CRM lead follow-ups and trial booking conversions."],
    ["Payment collection", collectionScore, "Follow up on pending/overdue invoices to improve cash collection."],
    ["Membership renewals", renewalScore, "Start renewal conversations 7 days before expiry."],
  ];

  const strongAreas = labels.filter(([, s]) => s >= 75).map(([name]) => name);
  const weakAreas = labels.filter(([, s]) => s < 60).map(([name]) => name);
  const risks = labels
    .filter(([, s]) => s < 55)
    .map(([name, s]) => `${name} score is low (${s}/100)`);
  const recommendedActions = labels
    .filter(([, s]) => s < 75)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 4)
    .map(([, , action]) => action);

  return {
    overallScore,
    categoryScores,
    strongAreas,
    weakAreas,
    risks,
    recommendedActions,
    methodology:
      "Weighted heuristic index (22% revenue growth, 20% retention, 16% attendance usage, 14% lead conversion, 14% collection rate, 14% renewal rate). Internal operational indicator only; not an official financial or credit rating.",
  };
}
