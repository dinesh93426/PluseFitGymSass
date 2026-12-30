"use client";

import type {
  AppNotification,
  AttendanceLog,
  AiRecommendation,
  Branch,
  ClassBooking,
  DietPlan,
  Expense,
  ExpenseCategory,
  Exercise,
  FitnessAssessment,
  GymClass,
  GymClassCategory,
  GymOrganization,
  GymUserAccount,
  Invoice,
  Lead,
  LeadSource,
  LeadStage,
  Member,
  MembershipPlan,
  MemberStatus,
  PaymentTransaction,
  StaffMember,
  Trainer,
  TrainerSpecialization,
  UserRole,
  WhatsAppAutomation,
  WhatsAppMessageLog,
  WhatsAppTemplate,
  WorkoutPlan,
} from "@/types/gym";

type AnyRec = Record<string, unknown>;

const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : v == null ? fallback : String(v);

const num = (v: unknown, fallback = 0): number => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
};

const dateOnly = (v: unknown, fallback = ""): string => {
  if (!v) return fallback;
  const s = String(v);
  return s.length >= 10 ? s.slice(0, 10) : s;
};

export function mapRoleSlugToUiRole(slug?: string): UserRole {
  switch (slug) {
    case "GYM_OWNER":
      return "Gym Owner";
    case "BRANCH_MANAGER":
      return "Branch Manager";
    case "GYM_ADMIN":
      return "Gym Admin";
    case "TRAINER":
      return "Trainer";
    case "RECEPTIONIST":
    case "ACCOUNTANT":
      return "Front Desk";
    default:
      return "Owner";
  }
}

export function mapOrganization(org: AnyRec): GymOrganization {
  return {
    id: str(org.id),
    name: str(org.name),
    legalName: str(org.legalName || org.name),
    gstin: str(org.gstin || ""),
    email: str(org.email),
    phone: str(org.phone),
    website: str(org.website || ""),
    address: str(org.address || ""),
    city: str(org.city || ""),
    state: str(org.state || ""),
    tagline: str(org.tagline || ""),
    subscriptionTier: "Growth",
    monthlySaasFee: 4999,
  };
}

export function mapBranch(b: AnyRec, orgId: string): Branch {
  const status = str(b.status).toUpperCase();
  return {
    id: str(b.id),
    gymId: str(b.organizationId || orgId),
    code: str(b.code || "BR"),
    name: str(b.name),
    city: str(b.city || ""),
    address: str(b.address || ""),
    phone: str(b.phone || ""),
    email: b.email ? str(b.email) : undefined,
    managerName: str(b.managerName || "Branch Manager"),
    status:
      status === "INACTIVE"
        ? "Inactive"
        : status === "MAINTENANCE"
          ? "Maintenance"
          : status === "LAUNCHING_SOON"
            ? "Launching Soon"
            : "Active",
    capacity: num(b.capacity, 150),
    activeMembers: num(b.activeMembers, 0),
    monthlyRevenueTarget: num(b.monthlyRevenueTarget, 300000),
    openingDate: dateOnly(b.openingDate) || undefined,
    openHours: str(b.openHours, "06:00 AM - 10:00 PM"),
  };
}

function mapMemberStatus(status: unknown): MemberStatus {
  const s = str(status).toUpperCase();
  if (s === "ACTIVE") return "Active";
  if (s === "EXPIRING_SOON") return "Expiring Soon";
  if (s === "EXPIRED") return "Expired";
  if (s === "FROZEN") return "Frozen";
  return "Suspended";
}

function mapMemberGoal(goal: unknown): Member["goal"] {
  const g = str(goal).toLowerCase();
  if (g.includes("fat") || g.includes("weight loss")) return "Fat Loss";
  if (g.includes("muscle") || g.includes("bulk")) return "Muscle Gain";
  if (g.includes("strength")) return "Strength & Conditioning";
  if (g.includes("mobility") || g.includes("flex")) return "Mobility";
  return "General Fitness";
}

function mapMemberSource(src: unknown): Member["source"] {
  const s = str(src).toUpperCase();
  if (s === "INSTAGRAM") return "Instagram Ads";
  if (s === "REFERRAL") return "Referral";
  if (s === "GOOGLE") return "Google Maps";
  if (s === "WHATSAPP") return "WhatsApp Bot";
  if (s === "CORPORATE") return "Corporate";
  return "Walk-in";
}

export function mapMember(m: AnyRec, orgId: string): Member {
  const memberships = Array.isArray(m.memberships) ? (m.memberships as AnyRec[]) : [];
  const activeMs = memberships[0];
  const planObj = (activeMs?.membershipPlan as AnyRec | undefined) ?? undefined;
  const payStatusRaw = str(activeMs?.paymentStatus).toUpperCase();
  const paymentStatus: Member["paymentStatus"] =
    payStatusRaw === "PAID"
      ? "Paid"
      : payStatusRaw === "PARTIALLY_PAID"
        ? "Partial"
        : "Pending";

  const bioObj = (m.biometricStatus as AnyRec | undefined) ?? undefined;
  return {
    id: str(m.id),
    memberCode: str(m.memberCode),
    gymId: str(m.organizationId || orgId),
    branchId: str(m.branchId),
    fullName: str(m.fullName),
    avatarUrl: m.avatarUrl ? str(m.avatarUrl) : undefined,
    biometricStatus: bioObj
      ? {
          photoRegistered: Boolean(bioObj.photoRegistered ?? m.avatarUrl),
          fingerprintRegistered: Boolean(bioObj.fingerprintRegistered),
          fingerprintCount: num(bioObj.fingerprintCount, 0),
          faceRegistered: Boolean(bioObj.faceRegistered),
          consentGiven: Boolean(bioObj.consentGiven),
        }
      : {
          photoRegistered: Boolean(m.avatarUrl),
          fingerprintRegistered: false,
          fingerprintCount: 0,
          faceRegistered: false,
          consentGiven: false,
        },
    email: str(m.email || ""),
    phone: str(m.phone),
    gender:
      str(m.gender).toUpperCase() === "FEMALE"
        ? "Female"
        : str(m.gender).toUpperCase() === "OTHER"
          ? "Other"
          : "Male",
    dateOfBirth: dateOnly(m.dateOfBirth, "1995-01-01"),
    address: str(m.address || ""),
    city: str(m.city || ""),
    emergencyContact: str(m.emergencyContactPhone || m.emergencyContactName || ""),
    goal: mapMemberGoal(m.fitnessGoal),
    source: mapMemberSource(m.leadSource),
    status: mapMemberStatus(m.status),
    currentPlanId: str(activeMs?.membershipPlanId || ""),
    currentPlanName: str(planObj?.name || "No Active Plan"),
    planStartDate: dateOnly(activeMs?.startDate, dateOnly(m.joinDate)),
    planEndDate: dateOnly(activeMs?.endDate, ""),
    paymentStatus,
    assignedTrainerId: m.assignedTrainerId ? str(m.assignedTrainerId) : undefined,
    joinDate: dateOnly(m.joinDate || m.createdAt),
    lastVisitDate: dateOnly(m.lastVisitAt, ""),
    visitsThisMonth: num(m.visitsThisMonth, 0),
    pendingDue: num(m.pendingDueInr ?? activeMs?.dueAmountInr, 0),
    totalPaid: num(m.totalPaidInr ?? activeMs?.paidAmountInr, 0),
    renewalProbability: 75,
    churnRisk: "Low",
    medicalNotes: m.medicalNotes ? str(m.medicalNotes) : undefined,
    notes: m.internalNotes ? str(m.internalNotes) : undefined,
    membershipHistory: memberships.map((ms) => ({
      id: str(ms.id),
      planId: str(ms.membershipPlanId || ""),
      planName: str((ms.membershipPlan as AnyRec | undefined)?.name || "Plan"),
      startDate: dateOnly(ms.startDate),
      endDate: dateOnly(ms.endDate),
      amountPaid: num(ms.finalAmountInr),
      status: str(ms.status) === "ACTIVE" ? "Active" : str(ms.status) === "FROZEN" ? "Frozen" : "Expired",
    })),
    measurements: [],
  };
}

export function mapPlan(p: AnyRec, orgId: string): MembershipPlan {
  const days = num(p.durationDays, 30);
  const rawDurationUnit = str(p.durationUnit).toUpperCase();
  const durationUnit: MembershipPlan["durationUnit"] =
    rawDurationUnit === "DAYS"
      ? "days"
      : rawDurationUnit === "YEARS"
        ? "years"
        : rawDurationUnit === "MONTHS"
          ? "months"
          : days >= 365 && days % 365 === 0
            ? "years"
            : days >= 30 && days % 30 === 0
              ? "months"
              : "days";
  const calculatedDurationValue =
    durationUnit === "years"
      ? days / 365
      : durationUnit === "months"
        ? days / 30
        : days;
  const durationValue = num(p.durationValue, calculatedDurationValue);

  const catRaw = str(p.category).trim().toUpperCase().replace(/[\s-]+/g, "_");
  const category: MembershipPlan["category"] =
    catRaw === "PREMIUM"
      ? "Premium"
      : catRaw === "TRANSFORMATION"
        ? "Transformation"
        : catRaw === "PERSONAL_TRAINING"
          ? "Personal Training"
          : catRaw === "COUPLE"
            ? "Couple"
            : "Standard";

  const basePriceInr = num(p.basePriceInr ?? p.priceInr);
  const discountInr = num(p.defaultDiscountInr ?? p.discountInr);
  const allowedBranchIds = p.allowedBranchIds ?? p.branchIds;
  const rawAccessScope = str(p.accessScope);

  return {
    id: str(p.id),
    gymId: str(p.organizationId || orgId),
    name: str(p.name),
    code: str(p.code || str(p.name).slice(0, 4).toUpperCase()),
    description: str(p.description || ""),
    category,
    durationMonths: Math.max(1, Math.round(days / 30)),
    durationValue,
    durationUnit,
    priceInr: Math.max(0, basePriceInr - discountInr),
    originalPriceInr: basePriceInr,
    discountInr,
    gstPct: 0,
    setupFeeInr: num(p.registrationFeeInr ?? p.setupFeeInr),
    freezeLimitDays: num(p.freezeLimitDays ?? p.freezeMaxDays, 30),
    maxAttendancePerDay: num(p.maxAttendancePerDay ?? p.maxCheckInsPerDay, 1),
    allowedBranchIds: Array.isArray(allowedBranchIds) ? allowedBranchIds.map(String) : [],
    ptSessionsIncluded: num(p.ptSessionsIncluded, p.personalTrainingAccess ? 4 : 0),
    personalTrainingAccess: Boolean(p.personalTrainingAccess),
    groupClassAccess: Boolean(p.groupClassAccess),
    lockerAccess: Boolean(p.lockerAccess),
    freezeAvailable: Boolean(p.freezeAvailable ?? p.freezeAllowed),
    transferAvailable: Boolean(p.transferAvailable ?? p.transferAllowed),
    accessScope:
      rawAccessScope === "Single Branch" || rawAccessScope === "All Branches"
        ? rawAccessScope
        : p.allBranches === false
          ? "Single Branch"
          : "All Branches",
    isActive: p.isActive !== false,
    activeSubscribers: num(
      p.membershipCount ?? (p._count as AnyRec | undefined)?.memberships,
      0
    ),
  };
}

export function mapPayment(p: AnyRec, orgId: string): PaymentTransaction {
  const memberObj = (p.member as AnyRec | undefined) ?? {};
  const msObj = (p.membership as AnyRec | undefined) ?? {};
  const planObj = (msObj.membershipPlan as AnyRec | undefined) ?? {};
  const methodRaw = str(p.method).toUpperCase();
  const method: PaymentTransaction["method"] =
    methodRaw === "UPI"
      ? "UPI"
      : methodRaw === "CASH"
        ? "Cash"
        : methodRaw === "CARD"
          ? "Credit/Debit Card"
          : methodRaw === "BANK_TRANSFER"
            ? "Bank Transfer"
            : "Razorpay";
  const statusRaw = str(p.status).toUpperCase();
  const status: PaymentTransaction["status"] =
    statusRaw === "REFUNDED" || statusRaw === "PARTIALLY_REFUNDED"
      ? "Refunded"
      : statusRaw === "PENDING"
        ? "Pending"
        : statusRaw === "OVERDUE"
          ? "Overdue"
          : statusRaw === "PARTIALLY_PAID"
            ? "Partially Paid"
            : "Paid";

  return {
    id: str(p.id),
    receiptNo: str(p.receiptNo || p.id),
    gymId: str(p.organizationId || orgId),
    branchId: str(p.branchId),
    memberId: str(p.memberId),
    memberName: str(memberObj.fullName || "Member"),
    planName: str(planObj.name || "Membership / Service"),
    subtotal: num(p.amountInr) - num(p.gstAmountInr),
    discountAmount: 0,
    taxPct: 18,
    amount: num(p.amountInr),
    amountPaid: num(p.amountInr),
    gstAmount: num(p.gstAmountInr),
    method,
    status,
    date: dateOnly(p.paidAt || p.createdAt),
    dueDate: dateOnly(p.paidAt || p.createdAt),
    referenceId: str(p.referenceId || p.receiptNo || ""),
    notes: p.notes ? str(p.notes) : undefined,
  };
}

export function mapExpense(expense: AnyRec, orgId: string): Expense {
  const categoryMap: Record<string, ExpenseCategory> = {
    RENT: "Rent",
    ELECTRICITY: "Electricity",
    WATER: "Water",
    EQUIPMENT: "Equipment",
    EQUIPMENT_EMI: "Equipment EMI",
    STAFF_SALARY: "Staff Salary",
    MARKETING: "Marketing",
    MAINTENANCE: "Maintenance",
    INTERNET: "Internet",
    CLEANING: "Cleaning",
    SOFTWARE: "Software",
    UTILITIES: "Utilities",
    HOUSEKEEPING: "Housekeeping",
    OTHER: "Other",
  };
  const category = str(expense.category).toUpperCase();
  const paymentMode = str(expense.paymentMode).toUpperCase();

  return {
    id: str(expense.id),
    gymId: str(expense.organizationId || orgId),
    branchId: str(expense.branchId),
    title: str(expense.title),
    category: categoryMap[category] ?? "Other",
    vendor: str(expense.vendor),
    amount: num(expense.amountInr),
    date: dateOnly(expense.expenseDate),
    paymentMode:
      paymentMode === "UPI"
        ? "UPI"
        : paymentMode === "CARD"
          ? "Corporate Card"
          : paymentMode === "CASH"
            ? "Cash"
            : "Bank Transfer",
    status: str(expense.status).toUpperCase() === "SCHEDULED" ? "Scheduled" : "Paid",
    notes: expense.notes ? str(expense.notes) : undefined,
    receiptFileName: expense.receiptFileName ? str(expense.receiptFileName) : undefined,
  };
}

export function mapInvoice(inv: AnyRec, orgId: string): Invoice {
  const memberObj = (inv.member as AnyRec | undefined) ?? {};
  const items = Array.isArray(inv.items) ? (inv.items as AnyRec[]) : [];
  const statusRaw = str(inv.status).toUpperCase();
  const total = num(inv.totalInr);
  const amountPaid = num(inv.amountPaidInr);
  const status: Invoice["status"] =
    statusRaw === "PAID" || (total > 0 && amountPaid >= total)
      ? "Paid"
      : statusRaw === "PARTIALLY_PAID" || amountPaid > 0
        ? "Partially Paid"
        : statusRaw === "OVERDUE"
          ? "Overdue"
          : "Pending";

  return {
    id: str(inv.id),
    invoiceNo: str(inv.invoiceNo),
    gymId: str(inv.organizationId || orgId),
    branchId: str(inv.branchId),
    memberId: str(inv.memberId),
    memberName: str(memberObj.fullName || "Member"),
    memberPhone: str(memberObj.phone || ""),
    planName: items.map((item) => str(item.description)).filter(Boolean).join(", ") || "Membership / Service",
    subtotal: num(inv.subtotalInr),
    discount: num(inv.discountInr),
    cgst: num(inv.cgstInr),
    sgst: num(inv.sgstInr),
    igst: num(inv.igstInr),
    total,
    amountPaid,
    balanceDue: num(inv.balanceDueInr),
    issueDate: dateOnly(inv.issueDate),
    dueDate: dateOnly(inv.dueDate),
    status,
    gstin: str(inv.organizationGstin || ""),
  };
}

export function mapAttendance(a: AnyRec, orgId: string): AttendanceLog {
  const memberObj = (a.member as AnyRec | undefined) ?? {};
  const methodRaw = str(a.method).toUpperCase();
  const method: AttendanceLog["method"] =
    methodRaw === "QR_CODE" || methodRaw === "QR_SCAN"
      ? "QR Scan"
      : methodRaw === "FINGERPRINT"
        ? "Fingerprint"
        : methodRaw === "FACE_RECOGNITION" ||
            methodRaw === "BIOMETRIC_FACE_ID" ||
            methodRaw === "BIOMETRIC"
          ? "Face Recognition"
          : methodRaw === "RFID" || methodRaw === "RFID_CARD"
            ? "RFID Card"
            : "Manual Desk";
  const statusRaw = str(a.status).toUpperCase();
  const status: AttendanceLog["status"] =
    statusRaw === "CANCELLED" ? "Denied - Expired" : "Granted";

  return {
    id: str(a.id),
    gymId: str(a.organizationId || orgId),
    branchId: str(a.branchId),
    memberId: str(a.memberId),
    memberCode: str(memberObj.memberCode || ""),
    memberName: str(memberObj.fullName || "Member"),
    planName: "Membership",
    checkInTime: a.checkInTime ? new Date(String(a.checkInTime)).toISOString() : "",
    checkOutTime: a.checkOutTime ? new Date(String(a.checkOutTime)).toISOString() : undefined,
    method,
    deviceId: str(a.deviceLabel || "dev-1"),
    status,
    overrideUsed: Boolean(a.overrideUsed),
  };
}

function mapLeadStage(stage: unknown): LeadStage {
  switch (str(stage).toUpperCase()) {
    case "NEW":
      return "New";
    case "CONTACTED":
      return "Contacted";
    case "INTERESTED":
      return "Interested";
    case "TRIAL_SCHEDULED":
      return "Trial Scheduled";
    case "TRIAL_COMPLETED":
      return "Trial Completed";
    case "NEGOTIATION":
      return "Negotiation";
    case "CONVERTED":
      return "Converted";
    case "LOST":
      return "Lost";
    default:
      return "New";
  }
}

function mapLeadSource(src: unknown): LeadSource {
  switch (str(src).toUpperCase()) {
    case "WEBSITE":
      return "Website";
    case "INSTAGRAM":
      return "Instagram";
    case "FACEBOOK":
      return "Facebook";
    case "GOOGLE":
      return "Google";
    case "REFERRAL":
      return "Referral";
    case "WHATSAPP":
      return "WhatsApp";
    case "ADVERTISEMENT":
      return "Advertisement";
    case "WALK_IN":
      return "Walk-in";
    default:
      return "Other";
  }
}

export function mapLead(l: AnyRec, orgId: string): Lead {
  return {
    id: str(l.id),
    gymId: str(l.organizationId || orgId),
    branchId: str(l.branchId),
    fullName: str(l.fullName),
    phone: str(l.phone),
    email: str(l.email || ""),
    gender: str(l.gender || "Male") as Lead["gender"],
    source: mapLeadSource(l.source),
    interestPlan: str(l.interestPlan || (l.interestedPlan as AnyRec | undefined)?.name || "General"),
    fitnessGoal: str(l.fitnessGoal || "General Fitness"),
    preferredJoiningDate: dateOnly(l.preferredJoiningDate, ""),
    preferredContactMethod: "WhatsApp",
    assignedTo: str((l.assignedStaff as AnyRec | undefined)?.fullName || "Unassigned"),
    stage: mapLeadStage(l.stage),
    nextFollowUp: dateOnly(l.nextFollowUpAt, ""),
    lastContacted: dateOnly(l.lastContactedAt, ""),
    estimatedValue: num(l.estimatedValueInr),
    notes: str(l.notes || ""),
    createdAt: dateOnly(l.createdAt),
    activities: [],
  };
}

export function mapStaff(s: AnyRec, orgId: string): StaffMember {
  const deptRaw = str(s.department).toUpperCase();
  const department: NonNullable<StaffMember["department"]> =
    deptRaw === "FRONT_DESK" || deptRaw === "RECEPTION"
      ? "Front Desk"
      : deptRaw === "SALES_CRM" || deptRaw === "SALES"
        ? "Sales & CRM"
        : deptRaw === "NUTRITION"
          ? "Nutrition"
          : deptRaw === "HOUSEKEEPING"
            ? "Housekeeping"
            : deptRaw === "TRAINING"
              ? "Training"
              : "Operations";
  const roleFromDesignation = str(s.designation || s.jobTitle);
  const role: StaffMember["role"] =
    roleFromDesignation === "Branch Manager" ||
    roleFromDesignation === "Front Desk Executive" ||
    roleFromDesignation === "Sales Consultant" ||
    roleFromDesignation === "Housekeeping Lead" ||
    roleFromDesignation === "Nutritionist"
      ? roleFromDesignation
      : deptRaw === "MANAGEMENT"
        ? "Branch Manager"
        : deptRaw === "SALES" || deptRaw === "SALES_CRM"
          ? "Sales Consultant"
          : deptRaw === "NUTRITION"
            ? "Nutritionist"
            : deptRaw === "HOUSEKEEPING"
              ? "Housekeeping Lead"
              : "Front Desk Executive";
  const employmentType = str(s.employmentType).toUpperCase();
  const employmentStatus = str(s.employmentStatus).toUpperCase();

  return {
    id: str(s.id),
    employeeCode: str(s.employeeCode),
    gymId: str(s.organizationId || orgId),
    branchId: str(s.branchId),
    name: str(s.fullName),
    avatarUrl: str(s.profileImageUrl || "") || undefined,
    role,
    department,
    employmentType:
      employmentType === "PART_TIME"
        ? "Part-time"
        : employmentType === "CONTRACT"
          ? "Contract"
          : "Full-time",
    phone: str(s.phone),
    email: str(s.email),
    address: str(s.address || "") || undefined,
    emergencyContact: str(s.emergencyContactPhone || "") || undefined,
    joinDate: dateOnly(s.joinDate || s.joiningDate),
    baseSalary: num(s.baseSalaryInr, 0),
    allowances: num(s.allowancesInr, 0),
    salaryNotes: str(s.salaryNotes || "") || undefined,
    paymentFrequency: "Monthly",
    commissionEligible: false,
    employmentStatus:
      employmentStatus === "ACTIVE" || employmentStatus === "PROBATION"
        ? "Active"
        : s.isActive === false
          ? "Inactive"
          : "Active",
    shift: "General (9 AM - 6 PM)",
    attendanceToday: s.isActive === false ? "Off Shift" : "Checked In",
  };
}

function mapSpecialty(s: string): TrainerSpecialization {
  const up = s.toUpperCase();
  if (up.includes("YOGA")) return "Yoga";
  if (up.includes("CROSSFIT")) return "CrossFit";
  if (up.includes("CARDIO")) return "Cardio";
  if (up.includes("WEIGHT_LOSS")) return "Weight Loss";
  if (up.includes("STRENGTH")) return "Strength & Conditioning";
  if (up.includes("FUNCTIONAL")) return "Functional Training";
  return "Personal Training";
}

export function mapTrainer(t: AnyRec, orgId: string): Trainer {
  const specsRaw = Array.isArray(t.specializations)
    ? t.specializations.map((x) => mapSpecialty(String(x)))
    : t.specialty
      ? [mapSpecialty(str(t.specialty))]
      : (["Personal Training"] as TrainerSpecialization[]);

  return {
    id: str(t.id),
    gymId: str(t.organizationId || orgId),
    branchId: str(t.branchId),
    employeeCode: str(t.employeeCode || ""),
    name: str(t.fullName),
    phone: str(t.phone || ""),
    email: str(t.email || ""),
    specialty: specsRaw[0] || "Personal Training",
    specializations: specsRaw,
    experienceYears: num(t.experienceYears, 2),
    certifications: Array.isArray(t.certifications) ? t.certifications.map(String) : [],
    activeClients: num(t.assignedMembersCount ?? (t._count as AnyRec | undefined)?.assignments, 0),
    maxClients: num(t.maxActiveMembers, 25),
    rating: 4.8,
    monthlySessionsCompleted: num((t._count as AnyRec | undefined)?.classSessions, 0),
    commissionPct: num(t.commissionPct, 15),
    baseSalary: num(t.baseSalaryInr, 0),
    status:
      str(t.status).toUpperCase() === "INACTIVE"
        ? "Inactive"
        : str(t.status).toUpperCase() === "ON_LEAVE"
          ? "On Leave"
          : "Active",
  };
}

export function mapWorkoutPlan(w: AnyRec, orgId: string): WorkoutPlan {
  const flatExercises: WorkoutPlan["exercises"] = [];
  if (Array.isArray(w.days)) {
    for (const d of w.days as AnyRec[]) {
      const dayLabel = str(d.title || `Day ${num(d.dayNumber, 1)}`);
      if (Array.isArray(d.exercises)) {
        for (const ex of d.exercises as AnyRec[]) {
          flatExercises.push({
            day: dayLabel,
            exerciseName: str(ex.exerciseName || (ex.exercise as AnyRec | undefined)?.name || ex.name || "Exercise"),
            sets: num(ex.sets, 3),
            reps: str(ex.repetitions || ex.reps || "10-12"),
            restSec: num(ex.restSeconds, 60),
            durationMin: ex.durationMinutes ? num(ex.durationMinutes, 10) : undefined,
          });
        }
      }
    }
  }

  const rawGoal = str(w.goal || "MUSCLE_GAIN").toUpperCase();
  const goalMap: Record<string, WorkoutPlan["goal"]> = {
    WEIGHT_LOSS: "Weight Loss",
    FAT_LOSS: "Weight Loss",
    MUSCLE_GAIN: "Muscle Gain",
    STRENGTH: "Strength",
    ENDURANCE: "Endurance",
    GENERAL_FITNESS: "General Fitness",
    BODY_RECOMPOSITION: "Body Recomposition",
  };

  const rawLevel = str(w.level || "INTERMEDIATE").toUpperCase();
  const levelMap: Record<string, WorkoutPlan["level"]> = {
    BEGINNER: "Beginner",
    INTERMEDIATE: "Intermediate",
    ADVANCED: "Advanced",
  };

  return {
    id: str(w.id),
    gymId: str(w.organizationId || orgId),
    name: str(w.name),
    description: str(w.description || ""),
    goal: goalMap[rawGoal] ?? "Muscle Gain",
    level: levelMap[rawLevel] ?? "Intermediate",
    durationWeeks: num(w.durationWeeks, 8),
    daysPerWeek: num(w.daysPerWeek, 4),
    trainerInstructions: str(w.instructions || ""),
    assignedMemberCount: num((w._count as AnyRec | undefined)?.assignments, 0),
    createdBy: str((w.trainer as AnyRec | undefined)?.fullName || "Coach"),
    exercises: flatExercises,
  };
}

export function mapDietPlan(d: AnyRec, orgId: string): DietPlan {
  const meals = Array.isArray(d.meals)
    ? (d.meals as AnyRec[]).map((m) => {
        const items = Array.isArray(m.foodItems) ? (m.foodItems as AnyRec[]) : [];
        const first = items[0];
        return {
          slot: (str(m.mealName || "Breakfast") as DietPlan["meals"][number]["slot"]),
          time: str(m.mealTiming || m.mealTime || "08:00 AM"),
          foodName: first ? str(first.foodName || first.name || "") : str(m.mealName || ""),
          quantity: first ? str(first.portionSize || first.quantity || "1 serving") : "1 serving",
          items:
            items.length > 0
              ? items.map((fi) => `${str(fi.foodName || fi.name)} (${str(fi.portionSize || fi.quantity || "1")})`).join(", ")
              : str(m.mealName || "Meal"),
          calories:
            items.length > 0
              ? items.reduce((s, fi) => s + num(fi.calories), 0)
              : 400,
          proteinGrams: items.reduce((s, fi) => s + num(fi.proteinGrams), 0),
          carbsGrams: items.reduce((s, fi) => s + num(fi.carbsGrams), 0),
          fatsGrams: items.reduce((s, fi) => s + num(fi.fatsGrams), 0),
          notes: str(m.notes || first?.notes || ""),
        };
      })
    : [];

  return {
    id: str(d.id),
    gymId: str(d.organizationId || orgId),
    name: str(d.name),
    description: str(d.description || ""),
    preference: (str(d.preference || "Vegetarian") as DietPlan["preference"]),
    goal: (str(d.goal || "General Fitness") as DietPlan["goal"]),
    calories: num(d.calories ?? d.dailyCalories, 2200),
    proteinGrams: num(d.proteinGrams, 150),
    carbsGrams: num(d.carbsGrams, 220),
    fatsGrams: num(d.fatsGrams, 70),
    trainerNotes: str(d.instructions || ""),
    disclaimer: str(d.disclaimer || ""),
    assignedMemberCount: num((d._count as AnyRec | undefined)?.assignments, 0),
    meals,
  };
}

export function mapAssessment(a: AnyRec, orgId: string): FitnessAssessment {
  return {
    id: str(a.id),
    gymId: str(a.organizationId || orgId),
    memberId: str(a.memberId),
    memberName: str((a.member as AnyRec | undefined)?.fullName || "Member"),
    trainerId: str(a.trainerId || ""),
    trainerName: str((a.trainer as AnyRec | undefined)?.fullName || "Trainer"),
    date: dateOnly(a.assessedAt || a.createdAt),
    fitnessGoal: "General Fitness",
    fitnessLevel: "Intermediate",
    weightKg: num(a.weightKg),
    bodyFatPct: num(a.bodyFatPct, 18),
    waistCm: num(a.waistCm),
    strengthScore: "Good",
    cardioEndurance: "Good",
    flexibility: "Moderate",
    mobility: "Good",
    observations: str(a.notes || ""),
  };
}

export function mapExercise(e: AnyRec): Exercise {
  const diffRaw = str(e.difficulty || "INTERMEDIATE").toUpperCase();
  const difficulty: Exercise["difficulty"] =
    diffRaw === "BEGINNER" ? "Beginner" : diffRaw === "ADVANCED" ? "Advanced" : "Intermediate";
  const sets = e.defaultSets !== undefined ? num(e.defaultSets, 3) : 3;
  const reps = str(e.defaultReps || "10-12");
  const durSec = e.defaultDurationSec ? num(e.defaultDurationSec, 0) : 0;
  return {
    id: str(e.id),
    name: str(e.name),
    muscleGroup: (str(e.muscleGroup || e.category || "Full Body") as Exercise["muscleGroup"]),
    category: str(e.category || e.muscleGroup || "Full Body"),
    targetMuscle: str(e.muscleGroup || e.targetMuscle || "Core"),
    equipment: (str(e.equipment || "Bodyweight") as Exercise["equipment"]),
    difficulty,
    defaultSetsReps: str(e.suggestedSetsReps || `${sets} × ${reps}`),
    durationLabel: durSec > 0 ? `${Math.max(1, Math.round(durSec / 60))} min` : "10 min",
    coachingCue: str(e.instructions || ""),
    safetyNotes: str(e.safetyNotes || ""),
    isFavorite: false,
  };
}

export function mapClass(c: AnyRec, orgId: string): GymClass {
  return {
    id: str(c.id),
    gymId: str(c.organizationId || orgId),
    branchId: str(c.branchId),
    title: str(c.title || c.name),
    description: str(c.description || ""),
    category: (str(c.category || "HIIT") as GymClassCategory),
    difficulty: "Intermediate",
    trainerId: str(c.trainerId),
    trainerName: str((c.trainer as AnyRec | undefined)?.fullName || "Coach"),
    dayOfWeek: "Mon",
    sessionDate: dateOnly(c.createdAt),
    startTime: "07:00 AM",
    endTime: "07:45 AM",
    durationMin: num(c.durationMin, 45),
    studioRoom: "Studio A",
    capacity: num(c.capacity, 20),
    minParticipants: 3,
    waitlistCapacity: num(c.waitlistCapacity, 5),
    isPaid: num(c.priceInr, 0) > 0,
    priceInr: num(c.priceInr, 0),
    isActive: c.isActive !== false,
    bookedMemberIds: [],
    waitlistMemberIds: [],
    attendedMemberIds: [],
    status: "Scheduled",
  };
}

export function mapClassBooking(b: AnyRec, orgId: string): ClassBooking {
  const sessionObj = (b.classSession as AnyRec | undefined) ?? {};
  const classObj = (sessionObj.gymClass as AnyRec | undefined) ?? {};
  const memberObj = (b.member as AnyRec | undefined) ?? {};
  const statusRaw = str(b.status).toUpperCase();
  const status: ClassBooking["status"] =
    statusRaw === "WAITLISTED"
      ? "Waitlisted"
      : statusRaw === "CANCELLED"
        ? "Cancelled"
        : statusRaw === "ATTENDED"
          ? "Attended"
          : statusRaw === "NO_SHOW"
            ? "No-show"
            : "Confirmed";

  return {
    id: str(b.id),
    bookingCode: str(b.bookingCode || str(b.id).slice(0, 8).toUpperCase()),
    gymId: str(b.organizationId || orgId),
    branchId: str(sessionObj.branchId || ""),
    classId: str(classObj.id || ""),
    className: str(classObj.title || "Group Class"),
    trainerName: str((sessionObj.trainer as AnyRec | undefined)?.fullName || "Coach"),
    memberId: str(b.memberId),
    memberName: str(memberObj.fullName || "Member"),
    sessionDate: dateOnly(sessionObj.startsAt),
    bookingDate: dateOnly(b.createdAt),
    status,
    paymentStatus: "Paid",
    amountInr: num(b.amountInr, 0),
  };
}

export function mapWhatsAppTemplate(t: AnyRec): WhatsAppTemplate {
  const catRaw = str(t.category).toUpperCase();
  const category: WhatsAppTemplate["category"] =
    catRaw === "MARKETING"
      ? "Marketing"
      : catRaw === "AUTHENTICATION"
        ? "Authentication"
        : "Utility";
  const variables = Array.isArray(t.variables)
    ? t.variables.map((v) => str(v)).filter(Boolean)
    : [];
  const headerTypeRaw = str(t.headerType).toUpperCase();
  return {
    id: str(t.id),
    name: str(t.name),
    category,
    language: str(t.language || "en"),
    headerType: headerTypeRaw || null,
    body: str(t.bodyText || t.body || ""),
    variables,
    status: str(t.approvalStatus).toUpperCase() === "APPROVED" ? "Approved" : "Pending Review",
    isActive: t.isActive !== false,
  };
}

export function mapAutomation(a: AnyRec, orgId: string): WhatsAppAutomation {
  return {
    id: str(a.id),
    gymId: str(a.organizationId || orgId),
    name: str(a.name),
    triggerType: "Renewal Reminder",
    timingRule: a.delayMinutes ? `${num(a.delayMinutes)} mins` : "Immediate",
    templateName: str((a.template as AnyRec | undefined)?.name || "Template"),
    targetAudience: str(a.targetAudience || "All Members"),
    isActive: str(a.status).toUpperCase() === "ACTIVE",
    sentCount: num(a.executionCount, 0),
    readRatePct: 0,
    conversionRatePct: 0,
    lastTriggeredAt: dateOnly(a.lastExecutedAt, ""),
  };
}

export function mapWhatsAppMessage(m: AnyRec, orgId: string): WhatsAppMessageLog {
  const statusRaw = str(m.status).toUpperCase();
  const status: WhatsAppMessageLog["status"] =
    statusRaw === "READ"
      ? "Read"
      : statusRaw === "DELIVERED"
        ? "Delivered"
        : statusRaw === "FAILED"
          ? "Failed"
          : "Sent";
  return {
    id: str(m.id),
    gymId: str(m.organizationId || orgId),
    recipientName: str(m.recipientPhone || "Contact"),
    phone: str(m.recipientPhone || ""),
    channel: "WhatsApp",
    automationName: str(m.templateKey || "Direct Message"),
    templateName: str(m.templateKey || "Custom"),
    messagePreview: str(m.bodyText || ""),
    status,
    timestamp: dateOnly(m.createdAt),
  };
}

export function mapNotification(n: AnyRec): AppNotification {
  const typeRaw = str(n.type).toUpperCase();
  const category: AppNotification["category"] =
    typeRaw === "PAYMENT"
      ? "Payment"
      : typeRaw === "MEMBERSHIP"
        ? "Renewal"
        : typeRaw === "AI"
          ? "AI Alert"
          : "System";
  return {
    id: str(n.id),
    title: str(n.title),
    description: str(n.description),
    category,
    timestamp: n.createdAt ? new Date(String(n.createdAt)).toLocaleString("en-IN") : "",
    read: Boolean(n.isRead),
    href: n.href ? str(n.href) : undefined,
  };
}

export function mapAiRecommendation(r: AnyRec, orgId: string): AiRecommendation {
  const prioRaw = str(r.priority).toUpperCase();
  const priority: AiRecommendation["priority"] =
    prioRaw === "URGENT" || prioRaw === "HIGH" ? "High" : prioRaw === "MEDIUM" ? "Medium" : "Low";
  const statusRaw = str(r.status).toUpperCase();
  const status: AiRecommendation["status"] =
    statusRaw === "COMPLETED" ? "Completed" : statusRaw === "DISMISSED" ? "Dismissed" : "Pending";

  return {
    id: str(r.id),
    gymId: str(r.organizationId || orgId),
    title: str(r.title),
    targetAudience: "Active Organization Scope",
    explanation: str(r.description),
    supportingData: JSON.stringify(r.supportingMetricsJson || {}),
    estimatedImpact: str(r.suggestedAction || "Actionable insight"),
    recommendedAction: str(r.suggestedAction || "Review"),
    priority,
    category: "Member Retention",
    status,
  };
}

export function mapGymUser(u: AnyRec): GymUserAccount {
  const roles = Array.isArray(u.roles) ? (u.roles as AnyRec[]) : [];
  const branches = Array.isArray(u.branches) ? (u.branches as AnyRec[]) : [];
  const roleObj = roles[0] ?? {};
  const roleSlug = str(roleObj.slug);
  const branchLimited =
    roleSlug === "BRANCH_MANAGER" || roleSlug === "TRAINER";
  const branchNames = branches.map((branch) => str(branch.name)).filter(Boolean);
  return {
    id: str(u.id),
    name: str(u.fullName),
    email: str(u.email),
    phone: u.phone ? str(u.phone) : undefined,
    role: mapRoleSlugToUiRole(roleSlug),
    branchScope: u.allBranchesAccess && !branchLimited
      ? "All Branches"
      : branchNames.join(", ") || "No branch assigned",
    assignedBranchId: str(branches[0]?.id) || undefined,
    status:
      str(u.status).toUpperCase() === "ACTIVE"
        ? "Active"
        : str(u.status).toUpperCase() === "INVITED"
          ? "Invited"
          : "Inactive",
    lastActive: dateOnly(u.lastLoginAt || u.updatedAt),
  };
}
