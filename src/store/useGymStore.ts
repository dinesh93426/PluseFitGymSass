"use client";

import { create } from "zustand";
import { useAuthStore } from "@/store/useAuthStore";
import {
  mapAiRecommendation,
  mapAssessment,
  mapAttendance,
  mapAutomation,
  mapBranch,
  mapClass,
  mapClassBooking,
  mapDietPlan,
  mapExpense,
  mapExercise,
  mapGymUser,
  mapInvoice,
  mapLead,
  mapMember,
  mapNotification,
  mapOrganization,
  mapPayment,
  mapPlan,
  mapStaff,
  mapTrainer,
  mapWhatsAppMessage,
  mapWhatsAppTemplate,
  mapWorkoutPlan,
} from "@/lib/backend-mappers";
import { membersService } from "@/services/members.service";
import { membershipsService } from "@/services/memberships.service";
import { paymentsService } from "@/services/payments.service";
import { expensesService } from "@/services/expenses.service";
import { attendanceService } from "@/services/attendance.service";
import { crmService } from "@/services/crm.service";
import { whatsappService } from "@/services/whatsapp.service";
import { staffService } from "@/services/staff.service";
import { trainersService } from "@/services/trainers.service";
import { fitnessService } from "@/services/fitness.service";
import { classesService } from "@/services/classes.service";
import { aiService } from "@/services/ai.service";
import { notificationsService } from "@/services/notifications.service";
import { organizationsService } from "@/services/organizations.service";
import { getLocalYmd } from "@/lib/format";
import { toast } from "sonner";
import {
  AccessDevice,
  AiAutomationSuggestion,
  AIChatMessage,
  AiRecommendation,
  AiSettings,
  AppNotification,
  AttendanceLog,
  AttendanceSettings,
  AudienceSegment,
  BodyMeasurement,
  Branch,
  ClassBooking,
  ClassBookingStatus,
  ClassSettings,
  CommunicationChannel,
  CommunicationSettings,
  CrmSettings,
  DietPlan,
  EquipmentCondition,
  EquipmentItem,
  Exercise,
  Expense,
  ExportHistoryItem,
  ExtendedBusinessSettings,
  FitnessAssessment,
  FitnessGoalItem,
  FreezeHistoryItem,
  GymClass,
  GymOrganization,
  GymUserAccount,
  IntegrationItem,
  InventoryItem,
  Invoice,
  Lead,
  LeadFollowUp,
  LeadStage,
  MaintenanceRecord,
  Member,
  MemberActivityItem,
  MembershipPlan,
  MemberStatus,
  OptOutContact,
  PaymentTransaction,
  PayrollEntry,
  PermissionCategory,
  RefundRecord,
  RevenueLeakageItem,
  RolePermissionMatrixRow,
  StaffAttendanceRecord,
  StaffMember,
  StockMovement,
  Trainer,
  TrainerSession,
  TransferHistoryItem,
  TrialBooking,
  UserRole,
  WhatsAppAutomation,
  WhatsAppCampaign,
  WhatsAppMessageLog,
  WhatsAppTemplate,
  WorkoutAssignment,
  WorkoutPlan,
} from "@/types/gym";
import {
  INITIAL_BUSINESS_SETTINGS,
  INITIAL_INTEGRATIONS,
  INITIAL_ROLE_PERMISSIONS,
} from "@/data/gyms-and-branches";
import { INITIAL_CLASS_SETTINGS } from "@/data/operations";
import {
  INITIAL_AI_SETTINGS,
  INITIAL_COMM_SETTINGS,
  INITIAL_AI_CHAT,
} from "@/data/engagement-fitness-ai";

let activeHydrationVersion = 0;

interface GymState {
  // Multi-tenant / multi-branch / role context
  gyms: GymOrganization[];
  branches: Branch[];
  activeGymId: string;
  activeBranchId: string; // "all" or specific branchId
  activeRole: UserRole;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  commandSearchOpen: boolean;

  // Core entities
  members: Member[];
  plans: MembershipPlan[];
  freezeHistory: FreezeHistoryItem[];
  transferHistory: TransferHistoryItem[];
  attendance: AttendanceLog[];
  attendanceSettings: AttendanceSettings;
  contactedInactiveIds: string[];
  devices: AccessDevice[];
  classes: GymClass[];
  classBookings: ClassBooking[];
  classSettings: ClassSettings;
  leads: Lead[];
  followUps: LeadFollowUp[];
  trialBookings: TrialBooking[];
  crmSettings: CrmSettings;
  payments: PaymentTransaction[];
  invoices: Invoice[];
  refunds: RefundRecord[];
  expenses: Expense[];
  waAutomations: WhatsAppAutomation[];
  waTemplates: WhatsAppTemplate[];
  waCampaigns: WhatsAppCampaign[];
  waLogs: WhatsAppMessageLog[];
  audienceSegments: AudienceSegment[];
  optOuts: OptOutContact[];
  commSettings: CommunicationSettings;
  trainers: Trainer[];
  staff: StaffMember[];
  trainerSessions: TrainerSession[];
  staffAttendance: StaffAttendanceRecord[];
  payroll: PayrollEntry[];
  exercises: Exercise[];
  customExerciseCategories: string[];
  workoutPlans: WorkoutPlan[];
  workoutAssignments: WorkoutAssignment[];
  dietPlans: DietPlan[];
  fitnessAssessments: FitnessAssessment[];
  fitnessGoals: FitnessGoalItem[];
  notifications: AppNotification[];
  leakageItems: RevenueLeakageItem[];
  aiRecommendations: AiRecommendation[];
  aiAutomationSuggestions: AiAutomationSuggestion[];
  aiSettings: AiSettings;
  users: GymUserAccount[];
  integrations: IntegrationItem[];
  aiChat: AIChatMessage[];
  portalMemberId: string | null;
  memberWorkoutCompletions: { id: string; memberId: string; planName: string; dayLabel: string; completedAt: string }[];
  memberRenewalRequests: { id: string; memberId: string; planId: string; planName: string; requestedAt: string; status: "Requested (Pending Staff Review)" }[];
  memberNotifItems: {
    id: string;
    memberId: string;
    type: "Expiry" | "Payment" | "Class" | "Workout" | "Trainer" | "Announcement" | "Promo";
    title: string;
    body: string;
    timestamp: string;
    read: boolean;
  }[];

  // Backend hydration state & actions
  isHydrating: boolean;
  hydrationError: string | null;
  lastSyncedAt: string | null;
  hydrateFromBackend: (branchOverride?: string) => Promise<void>;

  // Context actions
  setActiveGym: (gymId: string) => void;
  setActiveBranch: (branchId: string) => void;
  setActiveRole: (role: UserRole) => void;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setCommandSearchOpen: (open: boolean) => void;

  // Member actions
  addMember: (member: Omit<Member, "id" | "memberCode" | "membershipHistory" | "measurements">) => Member;
  updateMember: (id: string, patch: Partial<Member>) => void;
  deleteMember: (id: string) => void;
  updateMemberStatus: (id: string, status: MemberStatus) => void;
  freezeMember: (id: string, days: number) => void;
  transferMemberBranch: (id: string, targetBranchId: string) => void;
  renewMemberPlan: (id: string, planId: string, method: PaymentTransaction["method"]) => void;
  addMeasurement: (memberId: string, measurement: Omit<BodyMeasurement, "id">) => void;
  addMemberNote: (memberId: string, title: string, description: string, type?: MemberActivityItem["type"]) => void;
  bulkSendWhatsApp: (memberIds: string[], message: string) => void;

  // Plan actions
  addPlan: (plan: MembershipPlan) => void;
  updatePlan: (id: string, patch: Partial<MembershipPlan>) => void;
  deletePlan: (id: string) => void;

  // Advanced Membership Lifecycle actions
  freezeMembershipWithDates: (memberId: string, startDate: string, endDate: string, reason: string) => { ok: boolean; message: string };
  resumeMembership: (memberId: string) => void;
  transferMembershipWithDetails: (memberId: string, toBranchId: string, transferDate: string, reason: string) => void;
  renewMembershipAdvanced: (payload: {
    memberId: string;
    planId: string;
    startDate: string;
    endDate: string;
    planName: string;
    finalAmount: number;
    paymentStatus: "Paid" | "Partial" | "Pending";
    method: PaymentTransaction["method"];
  }) => { ok: boolean; message: string };

  // Attendance & Devices
  recordCheckIn: (
    memberId: string,
    method: AttendanceLog["method"],
    deviceId?: string,
    options?: { override?: boolean }
  ) => { granted: boolean; warning?: string; message: string };
  checkOutMember: (attendanceId: string) => void;
  updateAttendanceSettings: (patch: Partial<AttendanceSettings>) => void;
  markInactiveContacted: (memberId: string) => void;
  toggleDeviceStatus: (deviceId: string) => void;

  // Classes
  addClass: (cls: Omit<GymClass, "id" | "bookedMemberIds" | "waitlistMemberIds" | "attendedMemberIds">) => void;
  createOrUpdateClass: (
    cls: Omit<GymClass, "id" | "bookedMemberIds" | "waitlistMemberIds" | "attendedMemberIds">,
    editId?: string
  ) => { ok: boolean; message: string };
  deleteClass: (classId: string) => void;
  duplicateClass: (classId: string) => void;
  toggleClassActive: (classId: string) => void;
  updateClassStatus: (classId: string, status: GymClass["status"]) => void;
  assignClassTrainer: (classId: string, trainerId: string, trainerName: string) => { ok: boolean; message: string };
  bookMemberToClass: (classId: string, memberId: string) => "booked" | "waitlisted" | "already";
  bookClassWithDetails: (
    classId: string,
    memberId: string
  ) => { ok: boolean; outcome: "booked" | "waitlisted" | "duplicate" | "ineligible" | "limit" | "full"; message: string; waitlistPosition?: number };
  updateClassBookingStatus: (
    bookingId: string,
    status: ClassBookingStatus,
    attendanceNote?: ClassBooking["attendanceNote"]
  ) => void;
  promoteFromWaitlist: (bookingId: string) => void;
  markClassAttendance: (classId: string, memberId: string) => void;
  updateClassSettings: (patch: Partial<ClassSettings>) => void;

  // CRM Leads
  addLead: (lead: Omit<Lead, "id" | "createdAt">) => { ok: boolean; message: string; lead?: Lead };
  updateLeadStage: (leadId: string, stage: LeadStage) => void;
  updateLead: (leadId: string, patch: Partial<Lead>) => void;
  deleteLead: (leadId: string) => void;
  addLeadNote: (leadId: string, title: string, description: string) => void;
  assignLeadStaff: (leadId: string, staffName: string) => void;
  addFollowUp: (fu: Omit<LeadFollowUp, "id">) => void;
  rescheduleFollowUp: (id: string, scheduledAt: string) => void;
  completeFollowUp: (id: string, notes?: string) => void;
  addTrialBooking: (tb: Omit<TrialBooking, "id">) => void;
  updateTrialStatus: (id: string, status: TrialBooking["status"], feedback?: string) => void;
  updateCrmSettings: (patch: Partial<CrmSettings>) => void;
  convertLeadToMember: (leadId: string, planId: string) => { ok: boolean; message: string };

  // Finance
  recordPayment: (payment: Omit<PaymentTransaction, "id" | "receiptNo">) => void;
  recordPaymentFull: (payload: {
    memberId: string;
    planName: string;
    totalAmount: number;
    discountAmount: number;
    taxPct: number;
    finalAmount: number;
    method: PaymentTransaction["method"];
    date: string;
    referenceId: string;
    notes?: string;
    isPartial?: boolean;
    amountPaidNow?: number;
  }) => PaymentTransaction | null;
  collectPendingDue: (
    paymentId: string,
    paidAmount: number,
    method: PaymentTransaction["method"],
    notes?: string
  ) => void;
  initiateSimulatedRefund: (transactionId: string, refundAmount: number, reason: string) => { ok: boolean; message: string };
  createInvoice: (invoice: Omit<Invoice, "id" | "invoiceNo">) => void;
  markInvoicePaid: (invoiceId: string) => void;
  addExpense: (expense: Omit<Expense, "id"> | Expense) => void;
  updateExpense: (expenseId: string, patch: Partial<Expense>) => void;
  deleteExpense: (expenseId: string) => void;

  // Inventory & Equipment
  inventory: InventoryItem[];
  stockMovements: StockMovement[];
  equipment: EquipmentItem[];
  maintenanceLogs: MaintenanceRecord[];
  addInventoryItem: (item: Omit<InventoryItem, "id" | "status" | "updatedAt">) => void;
  updateInventoryItem: (id: string, patch: Partial<InventoryItem>) => void;
  deleteInventoryItem: (id: string) => void;
  recordStockMovement: (payload: {
    itemId: string;
    type: StockMovement["type"];
    quantity: number;
    unitPrice: number;
    note: string;
  }) => { ok: boolean; message: string };
  addEquipment: (item: Omit<EquipmentItem, "id">) => void;
  updateEquipment: (id: string, patch: Partial<EquipmentItem>) => void;
  deleteEquipment: (id: string) => void;
  scheduleEquipmentMaintenance: (record: Omit<MaintenanceRecord, "id">) => void;
  completeEquipmentMaintenance: (recordId: string) => void;

  // WhatsApp & Campaigns
  toggleWaAutomation: (id: string) => void;
  updateWaAutomation: (id: string, patch: Partial<WhatsAppAutomation>) => void;
  addWaAutomation: (auto: Omit<WhatsAppAutomation, "id" | "sentCount" | "readRatePct" | "conversionRatePct">) => void;
  addWaTemplate: (tpl: Omit<WhatsAppTemplate, "id" | "status">) => void;
  updateWaTemplate: (id: string, patch: Partial<WhatsAppTemplate>) => void;
  deleteWaTemplate: (id: string) => void;
  duplicateWaTemplate: (id: string) => void;
  toggleWaTemplateActive: (id: string) => void;
  launchCampaign: (campaign: Omit<WhatsAppCampaign, "id" | "sent" | "delivered" | "read" | "replied" | "revenueGenerated">) => void;
  updateCampaignStatus: (id: string, status: WhatsAppCampaign["status"]) => void;
  deleteCampaign: (id: string) => void;
  addAudienceSegment: (segment: Omit<AudienceSegment, "id" | "createdAt">) => void;
  deleteAudienceSegment: (id: string) => void;
  addOptOut: (contact: Omit<OptOutContact, "id" | "optedOutAt">) => void;
  removeOptOut: (id: string) => void;
  updateCommSettings: (patch: Partial<CommunicationSettings>) => void;
  sendQuickWhatsApp: (
    recipientName: string,
    phone: string,
    preview: string,
    automationName?: string,
    channel?: CommunicationChannel
  ) => void;

  // Team & Payroll
  addTrainer: (trainer: Omit<Trainer, "id" | "rating" | "monthlySessionsCompleted">) => void;
  updateTrainer: (id: string, patch: Partial<Trainer>) => void;
  toggleTrainerStatus: (id: string) => void;
  addStaff: (staffMember: Omit<StaffMember, "id">) => void;
  updateStaff: (id: string, patch: Partial<StaffMember>) => void;
  deleteStaff: (id: string) => void;
  toggleStaffActive: (id: string) => void;
  toggleStaffAttendance: (staffId: string) => void;
  correctStaffAttendance: (recordId: string, patch: Partial<StaffAttendanceRecord>) => void;
  addStaffAttendanceRecord: (record: Omit<StaffAttendanceRecord, "id">) => void;
  scheduleTrainerSession: (session: Omit<TrainerSession, "id">) => { ok: boolean; message: string };
  updateTrainerSession: (id: string, patch: Partial<TrainerSession>) => { ok: boolean; message: string };
  updatePayrollEntry: (id: string, patch: Partial<PayrollEntry>) => void;
  generateMonthlyPayroll: (monthLabel: string, gymId: string) => number;
  processPayroll: (payrollId: string) => void;

  // Fitness
  addExercise: (exercise: Omit<Exercise, "id">) => Promise<Exercise>;
  updateExercise: (id: string, patch: Partial<Exercise>) => void;
  deleteExercise: (id: string) => void;
  toggleExerciseFavorite: (id: string) => void;
  addExerciseCategory: (category: string) => void;
  addWorkoutPlan: (plan: Omit<WorkoutPlan, "id" | "assignedMemberCount">) => Promise<WorkoutPlan>;
  updateWorkoutPlan: (id: string, patch: Partial<WorkoutPlan>) => Promise<WorkoutPlan>;
  deleteWorkoutPlan: (id: string) => Promise<void>;
  duplicateWorkoutPlan: (id: string) => Promise<WorkoutPlan | null>;
  assignWorkoutToMember: (assignment: Omit<WorkoutAssignment, "id">) => Promise<void>;
  updateWorkoutAssignment: (id: string, patch: Partial<WorkoutAssignment>) => void;
  addDietPlan: (plan: Omit<DietPlan, "id" | "assignedMemberCount">) => Promise<DietPlan>;
  updateDietPlan: (id: string, patch: Partial<DietPlan>) => Promise<DietPlan>;
  deleteDietPlan: (id: string) => Promise<void>;
  duplicateDietPlan: (id: string) => Promise<DietPlan | null>;
  assignFitnessPlanToMember: (memberId: string, workoutPlanId?: string, dietPlanId?: string) => Promise<void>;
  updateMeasurement: (memberId: string, measurementId: string, patch: Partial<BodyMeasurement>) => void;
  addFitnessAssessment: (assessment: Omit<FitnessAssessment, "id">) => void;
  updateFitnessAssessment: (id: string, patch: Partial<FitnessAssessment>) => void;
  addFitnessGoal: (goal: Omit<FitnessGoalItem, "id">) => void;
  updateFitnessGoal: (id: string, patch: Partial<FitnessGoalItem>) => void;
  toggleGoalMilestone: (goalId: string, milestoneId: string) => void;

  // AI & Notifications
  sendAiMessage: (prompt: string) => Promise<void>;
  clearAiChat: () => void;
  resolveLeakageItem: (id: string, status: "Recovered" | "Dismissed") => void;
  assignLeakageStaff: (id: string, staffName: string) => void;
  updateAiRecommendationStatus: (id: string, status: AiRecommendation["status"]) => void;
  toggleAiAutomationSuggestion: (id: string) => void;
  updateAiAutomationSuggestion: (id: string, patch: Partial<AiAutomationSuggestion>) => void;
  updateAiSettings: (patch: Partial<AiSettings>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  pushNotification: (n: Omit<AppNotification, "id" | "timestamp" | "read">) => void;

  // Settings
  updateGymProfile: (gymId: string, patch: Partial<GymOrganization>) => void;
  addUserAccount: (user: Omit<GymUserAccount, "id" | "lastActive">) => void;
  updateUserAccount: (id: string, patch: Partial<GymUserAccount>) => void;
  updateUserRole: (id: string, role: UserRole) => void;
  toggleUserActive: (id: string) => void;
  rolePermissions: Record<UserRole, RolePermissionMatrixRow[]>;
  updateRolePermission: (
    role: UserRole,
    category: PermissionCategory,
    field: "view" | "create" | "edit" | "delete",
    value: boolean
  ) => void;
  toggleIntegration: (id: string) => void;
  updateIntegrationConfig: (id: string, config: Record<string, string>, connect?: boolean) => void;
  businessSettings: ExtendedBusinessSettings;
  updateBusinessSettings: (patch: Partial<ExtendedBusinessSettings>) => void;
  exportHistory: ExportHistoryItem[];
  logDataExport: (entry: Omit<ExportHistoryItem, "id" | "exportedAt">) => void;

  // Member Portal (Simulated)
  loginPortalMember: (memberId: string) => void;
  logoutPortalMember: () => void;
  registerPortalMember: (payload: { fullName: string; phone: string; email: string; goal: Member["goal"] }) => Member;
  logMemberWorkoutCompletion: (memberId: string, planName: string, dayLabel: string) => void;
  submitMemberRenewalRequest: (memberId: string, planId: string, planName: string) => void;
  markMemberNotifRead: (id: string) => void;
  markAllMemberNotifsRead: (memberId: string) => void;
}

const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

function hydrationFailure(
  resource: string,
  result: PromiseSettledResult<unknown>
): string | null {
  if (result.status !== "rejected") return null;
  const reason = result.reason;
  return `${resource}: ${reason instanceof Error ? reason.message : String(reason)}`;
}

export const useGymStore = create<GymState>((set, get) => ({
  gyms: [],
  branches: [],
  activeGymId: "",
  activeBranchId: "all",
  activeRole: "Owner",
  sidebarCollapsed: false,
  mobileNavOpen: false,
  commandSearchOpen: false,

  members: [],
  plans: [],
  freezeHistory: [],
  transferHistory: [],
  attendance: [],
  attendanceSettings: {
    openTime: "05:30",
    closeTime: "22:30",
    allowedCheckInStart: "05:30",
    allowedCheckInEnd: "22:00",
    preventDuplicateCheckIn: true,
    duplicateCooldownHours: 4,
    autoCheckoutEnabled: true,
    autoCheckoutMinutes: 150,
    maxOccupancy: 120,
    qrRefreshSeconds: 30,
    allowExpiredOverride: true,
    notifyOnDeniedScan: true,
    notifyOnInactiveDays: 7,
  },
  contactedInactiveIds: [],
  devices: [],
  classes: [],
  classBookings: [],
  classSettings: INITIAL_CLASS_SETTINGS,
  leads: [],
  followUps: [],
  trialBookings: [],
  crmSettings: {
    autoAssignRoundRobin: true,
    duplicateCheckPhone: true,
    duplicateCheckEmail: true,
    followUpReminderHours: 24,
    defaultTrialDurationMin: 45,
    allowPaidTrials: true,
    defaultTrialFeeInr: 499,
    enabledSources: ["Website", "Walk-in", "Instagram", "Facebook", "Google", "Referral", "WhatsApp", "Advertisement", "Other"],
    enabledStatuses: ["New", "Contacted", "Interested", "Trial Scheduled", "Trial Completed", "Negotiation", "Converted", "Lost"],
  },
  payments: [],
  invoices: [],
  refunds: [],
  expenses: [],
  waAutomations: [],
  waTemplates: [],
  waCampaigns: [],
  waLogs: [],
  audienceSegments: [],
  optOuts: [],
  commSettings: INITIAL_COMM_SETTINGS,
  trainers: [],
  staff: [],
  trainerSessions: [],
  staffAttendance: [],
  payroll: [],
  exercises: [],
  customExerciseCategories: [
    "Chest",
    "Back",
    "Shoulders",
    "Arms",
    "Legs",
    "Abs",
    "Cardio",
    "Full Body",
    "Functional Training",
  ],
  workoutPlans: [],
  workoutAssignments: [],
  dietPlans: [],
  fitnessAssessments: [],
  fitnessGoals: [],
  notifications: [],
  leakageItems: [],
  aiRecommendations: [],
  aiAutomationSuggestions: [],
  aiSettings: INITIAL_AI_SETTINGS,
  users: [],
  integrations: INITIAL_INTEGRATIONS,
  inventory: [],
  stockMovements: [],
  equipment: [],
  maintenanceLogs: [],
  rolePermissions: INITIAL_ROLE_PERMISSIONS,
  businessSettings: INITIAL_BUSINESS_SETTINGS,
  exportHistory: [],
  aiChat: [],
  portalMemberId: null,
  memberWorkoutCompletions: [],
  memberRenewalRequests: [],
  memberNotifItems: [],

  setActiveGym: (gymId) => set({ activeGymId: gymId, activeBranchId: "all" }),
  setActiveBranch: (branchId) => set({ activeBranchId: branchId }),
  setActiveRole: (role) => set({ activeRole: role }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  setCommandSearchOpen: (open) => set({ commandSearchOpen: open }),

  isHydrating: false,
  hydrationError: null,
  lastSyncedAt: null,

  hydrateFromBackend: async (branchOverride) => {
    const auth = useAuthStore.getState();
    if (!auth.isAuthenticated || !auth.organization) return;

    const orgId = auth.organization.id;
    const branchId =
      branchOverride !== undefined ? branchOverride : auth.selectedBranchId;
    const scopedBranch = branchId === "all" ? undefined : branchId;
    const previousGymId = get().activeGymId;
    const resetWorkspaceData: Partial<GymState> = {
      members: [],
      plans: [],
      freezeHistory: [],
      transferHistory: [],
      attendance: [],
      contactedInactiveIds: [],
      devices: [],
      classes: [],
      classBookings: [],
      leads: [],
      followUps: [],
      trialBookings: [],
      payments: [],
      invoices: [],
      refunds: [],
      expenses: [],
      waAutomations: [],
      waTemplates: [],
      waCampaigns: [],
      waLogs: [],
      audienceSegments: [],
      optOuts: [],
      trainers: [],
      staff: [],
      trainerSessions: [],
      staffAttendance: [],
      payroll: [],
      exercises: [],
      workoutPlans: [],
      workoutAssignments: [],
      dietPlans: [],
      fitnessAssessments: [],
      fitnessGoals: [],
      notifications: [],
      leakageItems: [],
      aiRecommendations: [],
      users: [],
      inventory: [],
      stockMovements: [],
      equipment: [],
      maintenanceLogs: [],
      exportHistory: [],
      aiChat: [],
    };

    set({
      isHydrating: true,
      hydrationError: null,
      activeGymId: orgId,
      activeBranchId: branchId,
      gyms: [mapOrganization(auth.organization as unknown as Record<string, unknown>)],
      branches: auth.branches.map((b) =>
        mapBranch(b as unknown as Record<string, unknown>, orgId)
      ),
      ...(previousGymId !== orgId ? resetWorkspaceData : {}),
    });

    const currentVersion = ++activeHydrationVersion;

    try {
      const [
        membersRes,
        plansRes,
        paymentsRes,
        invoicesRes,
        expensesRes,
        attendanceRes,
        leadsRes,
        notificationsRes,
      ] = await Promise.allSettled([
        auth.hasPermission("members.view")
          ? membersService.list({ branchId: scopedBranch, limit: 100 })
          : Promise.resolve(null),
        auth.hasAnyPermission("memberships.view", "members.view")
          ? membershipsService.listPlans({ branchId: scopedBranch })
          : Promise.resolve(null),
        auth.hasPermission("payments.view")
          ? paymentsService.listPayments({ branchId: scopedBranch, limit: 100 })
          : Promise.resolve(null),
        auth.hasPermission("invoices.view")
          ? paymentsService.listInvoices({ branchId: scopedBranch, limit: 100 })
          : Promise.resolve(null),
        auth.hasAnyPermission("expenses.manage", "billing.reports")
          ? expensesService.list({ branchId: scopedBranch, limit: 100 })
          : Promise.resolve(null),
        auth.hasAnyPermission("attendance.view", "attendance.analytics")
          ? attendanceService.list({ branchId: scopedBranch, limit: 100 })
          : Promise.resolve(null),
        auth.hasPermission("leads.view")
          ? crmService.listLeads({ branchId: scopedBranch, limit: 100 })
          : Promise.resolve(null),
        notificationsService.list({ limit: 50 }),
      ]);

      if (currentVersion !== activeHydrationVersion) return;

      const patch: Partial<GymState> = {
        isHydrating: false,
        lastSyncedAt: new Date().toISOString(),
      };

      const coreFailures = [
        hydrationFailure("members", membersRes),
        hydrationFailure("plans", plansRes),
        hydrationFailure("payments", paymentsRes),
        hydrationFailure("invoices", invoicesRes),
        hydrationFailure("expenses", expensesRes),
        hydrationFailure("attendance", attendanceRes),
        hydrationFailure("leads", leadsRes),
        hydrationFailure("notifications", notificationsRes),
      ].filter((failure): failure is string => failure !== null);
      patch.hydrationError =
        coreFailures.length > 0
          ? `Some workspace data could not be loaded: ${coreFailures.join("; ")}`
          : null;

      if (membersRes.status === "fulfilled" && membersRes.value) {
        patch.members = membersRes.value.items.map((m) => mapMember(m, orgId));
      }
      if (plansRes.status === "fulfilled" && plansRes.value) {
        patch.plans = plansRes.value.map((p) => mapPlan(p, orgId));
      }
      if (paymentsRes.status === "fulfilled" && paymentsRes.value) {
        patch.payments = paymentsRes.value.items.map((p) => mapPayment(p, orgId));
      }
      if (invoicesRes.status === "fulfilled" && invoicesRes.value) {
        patch.invoices = invoicesRes.value.items.map((i) => mapInvoice(i, orgId));
      }
      if (expensesRes.status === "fulfilled" && expensesRes.value) {
        patch.expenses = expensesRes.value.items.map((expense) => mapExpense(expense, orgId));
      }
      if (attendanceRes.status === "fulfilled" && attendanceRes.value) {
        patch.attendance = attendanceRes.value.items.map((a) => mapAttendance(a, orgId));
      }
      if (leadsRes.status === "fulfilled" && leadsRes.value) {
        patch.leads = leadsRes.value.items.map((l) => mapLead(l, orgId));
      }
      if (notificationsRes.status === "fulfilled" && notificationsRes.value) {
        patch.notifications = notificationsRes.value.items.map((n) => mapNotification(n));
      }

      set(patch);

      // Defer secondary domain hydration cleanly so initial dashboard/core render does not wait or contend on DB pool
      setTimeout(() => {
        if (currentVersion !== activeHydrationVersion) return;
        const latestAuth = useAuthStore.getState();
        if (!latestAuth.isAuthenticated || !latestAuth.organization) return;

        void Promise.allSettled([
          latestAuth.hasAnyPermission("staff.view", "staff.manage")
            ? staffService.list({ branchId: scopedBranch, limit: 100 })
            : Promise.resolve(null),
          latestAuth.hasAnyPermission("staff.view", "trainers.manage", "fitness.view", "classes.view")
            ? trainersService.list({ branchId: scopedBranch, limit: 100 })
            : Promise.resolve(null),
          latestAuth.hasPermission("fitness.view")
            ? fitnessService.listExercises({ limit: 100 })
            : Promise.resolve(null),
          latestAuth.hasPermission("fitness.view")
            ? fitnessService.listWorkoutPlans({ limit: 50 })
            : Promise.resolve(null),
          latestAuth.hasPermission("fitness.view")
            ? fitnessService.listWorkoutAssignments()
            : Promise.resolve(null),
          latestAuth.hasPermission("fitness.view")
            ? fitnessService.listDietPlans({ limit: 50 })
            : Promise.resolve(null),
          latestAuth.hasPermission("fitness.view")
            ? fitnessService.listAssessments({ limit: 50 })
            : Promise.resolve(null),
          latestAuth.hasPermission("classes.view")
            ? classesService.list({ branchId: scopedBranch, limit: 50 })
            : Promise.resolve(null),
          latestAuth.hasPermission("classes.view")
            ? classesService.listBookings({ branchId: scopedBranch, limit: 100 })
            : Promise.resolve(null),
          latestAuth.hasPermission("whatsapp.view")
            ? whatsappService.listTemplates()
            : Promise.resolve(null),
          latestAuth.hasPermission("automations.view")
            ? whatsappService.listAutomations({ branchId: scopedBranch })
            : Promise.resolve(null),
          latestAuth.hasPermission("whatsapp.view")
            ? whatsappService.listMessages({ limit: 50 })
            : Promise.resolve(null),
          latestAuth.hasAnyPermission("ai.recommendations.view", "ai.insights.view")
            ? aiService.getRecommendations({ branchId: scopedBranch, limit: 50 })
            : Promise.resolve(null),
          latestAuth.hasPermission("users.view")
            ? organizationsService.listUsers()
            : Promise.resolve(null),
          latestAuth.hasPermission("followups.view")
            ? crmService.listFollowUpsByWindow("today", { branchId: scopedBranch, limit: 50 })
            : Promise.resolve(null),
          latestAuth.hasPermission("followups.view")
            ? crmService.listFollowUpsByWindow("upcoming", { branchId: scopedBranch, limit: 50 })
            : Promise.resolve(null),
          latestAuth.hasPermission("followups.view")
            ? crmService.listFollowUpsByWindow("overdue", { branchId: scopedBranch, limit: 50 })
            : Promise.resolve(null),
        ]).then(
          ([
            staffRes,
            trainersRes,
            exercisesRes,
            workoutRes,
            workoutAssignRes,
            dietRes,
            assessRes,
            classesRes,
            bookingsRes,
            waTemplatesRes,
            waAutoRes,
            waMsgsRes,
            aiRecsRes,
            usersRes,
            fuTodayRes,
            fuUpcomingRes,
            fuOverdueRes,
          ]) => {
            if (currentVersion !== activeHydrationVersion) return;
            const secondaryPatch: Partial<GymState> = {};

            if (staffRes.status === "fulfilled" && staffRes.value) {
              secondaryPatch.staff = staffRes.value.items.map((s) => mapStaff(s, orgId));
            }
            if (trainersRes.status === "fulfilled" && trainersRes.value) {
              secondaryPatch.trainers = trainersRes.value.items.map((t) => mapTrainer(t, orgId));
            }
            if (exercisesRes.status === "fulfilled" && exercisesRes.value) {
              secondaryPatch.exercises = exercisesRes.value.map((e) => mapExercise(e));
            }
            if (workoutRes.status === "fulfilled" && workoutRes.value) {
              secondaryPatch.workoutPlans = workoutRes.value.map((w) => mapWorkoutPlan(w, orgId));
            }
            if (workoutAssignRes.status === "fulfilled" && workoutAssignRes.value) {
              secondaryPatch.workoutAssignments = workoutAssignRes.value.map((a) => ({
                id: String(a.id || ""),
                gymId: String(a.organizationId || orgId),
                memberId: String(a.memberId || ""),
                memberName: String((a.member as Record<string, unknown> | undefined)?.fullName || "Member"),
                workoutPlanId: String(a.workoutPlanId || ""),
                workoutPlanName: String((a.workoutPlan as Record<string, unknown> | undefined)?.name || "Workout Plan"),
                trainerId: String(a.trainerId || ""),
                trainerName: String((a.trainer as Record<string, unknown> | undefined)?.fullName || "Coach"),
                startDate: String(a.startDate || "").slice(0, 10),
                endDate: String(a.endDate || "").slice(0, 10),
                frequencyPerWeek: Number((a.workoutPlan as Record<string, unknown> | undefined)?.daysPerWeek || 4),
                completionPct: Number(a.completionPct || 0),
                status:
                  String(a.status || "ACTIVE").toUpperCase() === "COMPLETED"
                    ? "Completed"
                    : String(a.status || "ACTIVE").toUpperCase() === "PAUSED"
                      ? "Paused"
                      : String(a.status || "ACTIVE").toUpperCase() === "REPLACED"
                        ? "Completed"
                        : "Active",
                personalInstructions: String(a.notes || ""),
              }));
            }
            if (dietRes.status === "fulfilled" && dietRes.value) {
              secondaryPatch.dietPlans = dietRes.value.map((d) => mapDietPlan(d, orgId));
            }
            if (assessRes.status === "fulfilled" && assessRes.value) {
              secondaryPatch.fitnessAssessments = assessRes.value.map((a) => mapAssessment(a, orgId));
            }
            if (classesRes.status === "fulfilled" && classesRes.value) {
              secondaryPatch.classes = classesRes.value.map((c) => mapClass(c, orgId));
            }
            if (bookingsRes.status === "fulfilled" && bookingsRes.value) {
              secondaryPatch.classBookings = bookingsRes.value.map((b) => mapClassBooking(b, orgId));
            }
            if (waTemplatesRes.status === "fulfilled" && waTemplatesRes.value) {
              secondaryPatch.waTemplates = waTemplatesRes.value.map((t) => mapWhatsAppTemplate(t));
            }
            if (waAutoRes.status === "fulfilled" && waAutoRes.value) {
              secondaryPatch.waAutomations = waAutoRes.value.map((a) => mapAutomation(a, orgId));
            }
            if (waMsgsRes.status === "fulfilled" && waMsgsRes.value) {
              secondaryPatch.waLogs = waMsgsRes.value.items.map((m) => mapWhatsAppMessage(m, orgId));
            }
            if (aiRecsRes.status === "fulfilled" && aiRecsRes.value) {
              secondaryPatch.aiRecommendations = aiRecsRes.value.items.map((r) => mapAiRecommendation(r, orgId));
            }
            if (usersRes.status === "fulfilled" && usersRes.value) {
              secondaryPatch.users = usersRes.value.map((u) => mapGymUser({ ...u }));
            }

            const fuBuckets = [fuTodayRes, fuUpcomingRes, fuOverdueRes];
            if (fuBuckets.some((r) => r.status === "fulfilled" && r.value)) {
              const mergedFu = new Map<string, LeadFollowUp>();
              for (const bucket of fuBuckets) {
                if (bucket.status !== "fulfilled" || !bucket.value) continue;
                for (const item of bucket.value.items) {
                  const id = String(item.id || "");
                  if (!id) continue;
                  const leadObj = (item.lead as Record<string, unknown> | undefined) ?? {};
                  const scheduledIso = String(item.scheduledAt || "");
                  const statusRaw = String(item.status || "PENDING").toUpperCase();
                  const typeRaw = String(item.type || "PHONE_CALL").toUpperCase();
                  mergedFu.set(id, {
                    id,
                    gymId: String(item.organizationId || orgId),
                    branchId: String(item.branchId || leadObj.branchId || ""),
                    leadId: String(item.leadId || leadObj.id || ""),
                    leadName: String(leadObj.fullName || "Lead"),
                    phone: String(leadObj.phone || ""),
                    assignedTo: String(item.assignedTo || "Staff"),
                    scheduledAt: scheduledIso
                      ? `${scheduledIso.slice(0, 10)} ${scheduledIso.slice(11, 16)}`
                      : "",
                    type:
                      typeRaw === "WHATSAPP"
                        ? "WhatsApp"
                        : typeRaw === "SMS"
                          ? "SMS"
                          : typeRaw === "EMAIL"
                            ? "Email"
                            : typeRaw === "IN_PERSON" || typeRaw === "IN_PERSON_VISIT"
                              ? "In-person Visit"
                              : "Phone Call",
                    status:
                      statusRaw === "COMPLETED"
                        ? "Completed"
                        : statusRaw === "OVERDUE"
                          ? "Overdue"
                          : "Pending",
                    notes: String(item.notes || ""),
                  });
                }
              }
              secondaryPatch.followUps = Array.from(mergedFu.values());
            }

            if (Object.keys(secondaryPatch).length > 0) {
              set(secondaryPatch);
            }
          }
        );
      }, 200);
    } catch (err) {
      set({
        isHydrating: false,
        hydrationError: err instanceof Error ? err.message : "Failed to sync workspace data",
      });
    }
  },

  addMember: (data) => {
    const s = get();
    const codePrefix = data.gymId === "gym-1" ? "IP" : "PC";
    const nextNum = 1300 + s.members.length + 1;
    const newMember: Member = {
      ...data,
      id: uid("mem"),
      memberCode: `${codePrefix}-${nextNum}`,
      membershipHistory: [
        {
          id: uid("mh"),
          planId: data.currentPlanId,
          planName: data.currentPlanName,
          startDate: data.planStartDate,
          endDate: data.planEndDate,
          amountPaid: data.totalPaid,
          status: "Active",
        },
      ],
      measurements: [],
    };
    set((state) => ({
      members: [newMember, ...state.members],
      plans: state.plans.map((p) =>
        p.id === data.currentPlanId ? { ...p, activeSubscribers: p.activeSubscribers + 1 } : p
      ),
      branches: state.branches.map((b) =>
        b.id === data.branchId ? { ...b, activeMembers: b.activeMembers + 1 } : b
      ),
    }));
    if (useAuthStore.getState().isAuthenticated) {
      void membersService
        .create({
          branchId: data.branchId,
          fullName: data.fullName,
          phone: data.phone,
          email: data.email || undefined,
          gender: data.gender?.toUpperCase(),
          city: data.city || undefined,
          address: data.address || undefined,
          emergencyContactPhone: data.emergencyContact || undefined,
          fitnessGoal: data.goal,
          medicalNotes: data.medicalNotes,
          internalNotes: data.notes,
        })
        .then(() => {
          const branch = get().activeBranchId;
          return membersService
            .list({ branchId: branch === "all" ? undefined : branch, limit: 100 })
            .then((res) => {
              const curOrgId = useAuthStore.getState().organization?.id ?? get().activeGymId;
              set({ members: res.items.map((m) => mapMember(m, curOrgId)) });
            });
        })
        .catch(() => undefined);
    }
    return newMember;
  },

  updateMember: (id, patch) => {
    set((s) => ({
      members: s.members.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
    if (useAuthStore.getState().isAuthenticated) {
      void membersService
        .update(id, {
          fullName: patch.fullName,
          phone: patch.phone,
          email: patch.email,
          city: patch.city,
          address: patch.address,
          fitnessGoal: patch.goal,
          medicalNotes: patch.medicalNotes,
          internalNotes: patch.notes,
        })
        .then(() => {
          const branch = get().activeBranchId;
          return membersService
            .list({ branchId: branch === "all" ? undefined : branch, limit: 100 })
            .then((res) => {
              const curOrgId = useAuthStore.getState().organization?.id ?? get().activeGymId;
              set({ members: res.items.map((m) => mapMember(m, curOrgId)) });
            });
        })
        .catch(() => undefined);
    }
  },

  deleteMember: (id) => {
    set((s) => {
      const target = s.members.find((m) => m.id === id);
      return {
        members: s.members.filter((m) => m.id !== id),
        plans: target
          ? s.plans.map((p) =>
              p.id === target.currentPlanId
                ? { ...p, activeSubscribers: Math.max(0, p.activeSubscribers - 1) }
                : p
            )
          : s.plans,
        branches: target
          ? s.branches.map((b) =>
              b.id === target.branchId
                ? { ...b, activeMembers: Math.max(0, b.activeMembers - 1) }
                : b
            )
          : s.branches,
      };
    });
    if (useAuthStore.getState().isAuthenticated) {
      void membersService
        .archive(id)
        .then(() => {
          const branch = get().activeBranchId;
          return membersService
            .list({ branchId: branch === "all" ? undefined : branch, limit: 100 })
            .then((res) => {
              const curOrgId = useAuthStore.getState().organization?.id ?? get().activeGymId;
              set({ members: res.items.map((m) => mapMember(m, curOrgId)) });
            });
        })
        .catch(() => undefined);
    }
  },

  updateMemberStatus: (id, status) =>
    set((s) => ({
      members: s.members.map((m) => (m.id === id ? { ...m, status } : m)),
    })),

  freezeMember: (id, days) =>
    set((s) => ({
      members: s.members.map((m) => {
        if (m.id !== id) return m;
        const end = new Date(m.planEndDate);
        end.setDate(end.getDate() + days);
        const newEnd = end.toISOString().slice(0, 10);
        const act: MemberActivityItem = {
          id: uid("act"),
          type: "Membership",
          title: `Membership Frozen (${days} days)`,
          description: `Expiry extended to ${newEnd}.`,
          actor: "Owner / Desk",
          timestamp: "Just now",
        };
        return {
          ...m,
          status: "Frozen",
          planEndDate: newEnd,
          activities: [act, ...(m.activities ?? [])],
          membershipHistory: m.membershipHistory.map((mh, idx) =>
            idx === 0 ? { ...mh, status: "Frozen", freezeDaysUsed: (mh.freezeDaysUsed ?? 0) + days } : mh
          ),
        };
      }),
    })),

  transferMemberBranch: (id, targetBranchId) =>
    set((s) => {
      const targetBranch = s.branches.find((b) => b.id === targetBranchId);
      return {
        members: s.members.map((m) =>
          m.id === id
            ? {
                ...m,
                branchId: targetBranchId,
                activities: [
                  {
                    id: uid("act"),
                    type: "Membership",
                    title: "Branch Transfer Completed",
                    description: `Transferred home branch to ${targetBranch?.name ?? targetBranchId}.`,
                    actor: "Owner / Desk",
                    timestamp: "Just now",
                  },
                  ...(m.activities ?? []),
                ],
              }
            : m
        ),
      };
    }),

  renewMemberPlan: (id, planId, method) => {
    const state = get();
    const plan = state.plans.find((p) => p.id === planId);
    const member = state.members.find((m) => m.id === id);
    if (!plan || !member) return;
    const start = new Date("2026-12-11");
    const end = new Date(start);
    end.setMonth(end.getMonth() + plan.durationMonths);
    const startStr = start.toISOString().slice(0, 10);
    const endStr = end.toISOString().slice(0, 10);
    const gstAmount = Math.round((plan.priceInr * plan.gstPct) / (100 + plan.gstPct));

    set((s) => ({
      members: s.members.map((m) =>
        m.id === id
          ? {
              ...m,
              status: "Active",
              currentPlanId: plan.id,
              currentPlanName: plan.name,
              planStartDate: startStr,
              planEndDate: endStr,
              pendingDue: 0,
              paymentStatus: "Paid",
              totalPaid: m.totalPaid + plan.priceInr,
              churnRisk: "Low",
              renewalProbability: 90,
              activities: [
                {
                  id: uid("act"),
                  type: "Membership",
                  title: `Renewed ${plan.name}`,
                  description: `Collected ₹${plan.priceInr.toLocaleString("en-IN")} via ${method}. Valid until ${endStr}.`,
                  actor: "Owner / Desk",
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
              membershipHistory: [
                {
                  id: uid("mh"),
                  planId: plan.id,
                  planName: plan.name,
                  startDate: startStr,
                  endDate: endStr,
                  amountPaid: plan.priceInr,
                  status: "Active",
                },
                ...m.membershipHistory,
              ],
            }
          : m
      ),
      payments: [
        {
          id: uid("pay"),
          receiptNo: `RCPT-2612-${100 + s.payments.length}`,
          gymId: member.gymId,
          branchId: member.branchId,
          memberId: member.id,
          memberName: member.fullName,
          planName: `${plan.name} (Renewal)`,
          amount: plan.priceInr,
          gstAmount,
          method,
          status: "Paid",
          date: startStr,
          referenceId: `${method.toUpperCase().slice(0, 4)}-${100200 + s.payments.length}`,
        },
        ...s.payments,
      ],
    }));
  },

  addMeasurement: (memberId, measurement) =>
    set((s) => ({
      members: s.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              measurements: [...m.measurements, { ...measurement, id: uid("meas") }],
            }
          : m
      ),
    })),

  addMemberNote: (memberId, title, description, type = "Note") =>
    set((s) => ({
      members: s.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              notes: type === "Note" ? description : m.notes,
              activities: [
                {
                  id: uid("act"),
                  type,
                  title,
                  description,
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
            }
          : m
      ),
    })),

  bulkSendWhatsApp: (memberIds, message) =>
    set((s) => {
      const targets = s.members.filter((m) => memberIds.includes(m.id));
      const newLogs = targets.map((m) => ({
        id: uid("wlog"),
        gymId: m.gymId,
        recipientName: m.fullName,
        phone: m.phone,
        automationName: "Bulk Member Dispatch",
        messagePreview: message.replace(/\{\{name\}\}/g, m.fullName),
        timestamp: new Date().toISOString(),
        status: "Delivered" as const,
      }));
      return {
        waLogs: [...newLogs, ...s.waLogs],
        members: s.members.map((m) =>
          memberIds.includes(m.id)
            ? {
                ...m,
                activities: [
                  {
                    id: uid("act"),
                    type: "Communication",
                    title: "Bulk WhatsApp Sent",
                    description: message.replace(/\{\{name\}\}/g, m.fullName),
                    actor: s.activeRole,
                    timestamp: "Just now",
                  },
                  ...(m.activities ?? []),
                ],
              }
            : m
        ),
      };
    }),

  addPlan: (plan) =>
    set((s) => ({
      plans: [plan, ...s.plans],
    })),

  updatePlan: (id, patch) =>
    set((s) => ({
      plans: s.plans.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    })),

  deletePlan: (id) =>
    set((s) => ({
      plans: s.plans.filter((p) => p.id !== id),
    })),

  freezeMembershipWithDates: (memberId, startDate, endDate, reason) => {
    const state = get();
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return { ok: false, message: "Member not found" };
    const sDate = new Date(startDate);
    const eDate = new Date(endDate);
    if (Number.isNaN(sDate.getTime()) || Number.isNaN(eDate.getTime()) || eDate <= sDate) {
      return { ok: false, message: "Freeze end date must be after start date." };
    }
    const days = Math.ceil((eDate.getTime() - sDate.getTime()) / (1000 * 60 * 60 * 24));
    const plan = state.plans.find((p) => p.id === member.currentPlanId);
    const limit = plan?.freezeLimitDays ?? 30;
    if (limit > 0 && days > limit) {
      return {
        ok: false,
        message: `${member.currentPlanName} allows a maximum of ${limit} freeze days (requested ${days} days).`,
      };
    }

    const prevExpiry = member.planEndDate;
    const rev = new Date(prevExpiry);
    rev.setDate(rev.getDate() + days);
    const revisedExpiry = rev.toISOString().slice(0, 10);

    const record: FreezeHistoryItem = {
      id: uid("frz"),
      gymId: member.gymId,
      memberId: member.id,
      memberName: member.fullName,
      memberCode: member.memberCode,
      planName: member.currentPlanName,
      startDate,
      endDate,
      days,
      reason,
      previousExpiry: prevExpiry,
      revisedExpiry,
      status: "Active",
    };

    set((s) => ({
      freezeHistory: [record, ...s.freezeHistory],
      members: s.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              status: "Frozen",
              planEndDate: revisedExpiry,
              activities: [
                {
                  id: uid("act"),
                  type: "Membership",
                  title: `Membership Frozen (${days} days)`,
                  description: `${reason}. Revised expiry: ${revisedExpiry}.`,
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
              membershipHistory: m.membershipHistory.map((mh, idx) =>
                idx === 0
                  ? { ...mh, status: "Frozen", freezeDaysUsed: (mh.freezeDaysUsed ?? 0) + days, frozenUntil: endDate }
                  : mh
              ),
            }
          : m
      ),
    }));

    return { ok: true, message: `Froze ${member.fullName}'s membership for ${days} days. Revised expiry: ${revisedExpiry}` };
  },

  resumeMembership: (memberId) =>
    set((s) => ({
      freezeHistory: s.freezeHistory.map((f) =>
        f.memberId === memberId && f.status === "Active" ? { ...f, status: "Resumed" } : f
      ),
      members: s.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              status: "Active",
              activities: [
                {
                  id: uid("act"),
                  type: "Membership",
                  title: "Membership Resumed",
                  description: "Freeze lifted early; gate access restored.",
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
              membershipHistory: m.membershipHistory.map((mh, idx) =>
                idx === 0 ? { ...mh, status: "Active" } : mh
              ),
            }
          : m
      ),
    })),

  transferMembershipWithDetails: (memberId, toBranchId, transferDate, reason) => {
    const state = get();
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return;
    const toBranch = state.branches.find((b) => b.id === toBranchId);
    const record: TransferHistoryItem = {
      id: uid("trf"),
      gymId: member.gymId,
      memberId: member.id,
      memberName: member.fullName,
      memberCode: member.memberCode,
      planName: member.currentPlanName,
      fromBranchId: member.branchId,
      toBranchId,
      transferDate,
      reason,
      status: "Completed",
    };

    set((s) => ({
      transferHistory: [record, ...s.transferHistory],
      members: s.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              branchId: toBranchId,
              activities: [
                {
                  id: uid("act"),
                  type: "Membership",
                  title: `Transferred to ${toBranch?.name ?? toBranchId}`,
                  description: reason,
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
            }
          : m
      ),
    }));
  },

  renewMembershipAdvanced: (payload) => {
    const state = get();
    const member = state.members.find((m) => m.id === payload.memberId);
    if (!member) return { ok: false, message: "Member not found" };
    if (new Date(payload.endDate) <= new Date(payload.startDate)) {
      return { ok: false, message: "Expiry date must be after start date." };
    }
    const latest = member.membershipHistory[0];
    if (
      latest &&
      latest.planId === payload.planId &&
      latest.startDate === payload.startDate &&
      latest.endDate === payload.endDate
    ) {
      return { ok: false, message: "Duplicate renewal prevented: identical plan & dates already recorded." };
    }

    const paidNow =
      payload.paymentStatus === "Paid"
        ? payload.finalAmount
        : payload.paymentStatus === "Partial"
          ? Math.round(payload.finalAmount * 0.5)
          : 0;
    const pendingDelta = payload.finalAmount - paidNow;
    const gstAmount = Math.round((paidNow * 18) / 118);

    set((s) => ({
      members: s.members.map((m) =>
        m.id === member.id
          ? {
              ...m,
              status: "Active",
              currentPlanId: payload.planId,
              currentPlanName: payload.planName,
              planStartDate: payload.startDate,
              planEndDate: payload.endDate,
              paymentStatus: payload.paymentStatus,
              pendingDue: m.pendingDue + pendingDelta,
              totalPaid: m.totalPaid + paidNow,
              churnRisk: "Low",
              renewalProbability: 91,
              activities: [
                {
                  id: uid("act"),
                  type: "Membership",
                  title: `Renewed: ${payload.planName}`,
                  description: `Valid ${payload.startDate} → ${payload.endDate}. Paid ₹${paidNow.toLocaleString("en-IN")} (${payload.paymentStatus}).`,
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
              membershipHistory: [
                {
                  id: uid("mh"),
                  planId: payload.planId,
                  planName: payload.planName,
                  startDate: payload.startDate,
                  endDate: payload.endDate,
                  amountPaid: payload.finalAmount,
                  status: "Active",
                },
                ...m.membershipHistory.map((mh, i) =>
                  i === 0 && mh.status === "Active" ? { ...mh, status: "Expired" as const } : mh
                ),
              ],
            }
          : m
      ),
      payments:
        paidNow > 0
          ? [
              {
                id: uid("pay"),
                receiptNo: `RCPT-2612-${100 + s.payments.length}`,
                gymId: member.gymId,
                branchId: member.branchId,
                memberId: member.id,
                memberName: member.fullName,
                planName: `${payload.planName} (Renewal)`,
                amount: paidNow,
                gstAmount,
                method: payload.method,
                status: "Paid",
                date: "2026-12-11",
                referenceId: `${payload.method.slice(0, 3).toUpperCase()}-${100300 + s.payments.length}`,
              },
              ...s.payments,
            ]
          : s.payments,
      invoices:
        payload.finalAmount > 0
          ? [
              {
                id: uid("inv"),
                invoiceNo: `INV/26-27/${1050 + s.invoices.length}`,
                gymId: member.gymId,
                branchId: member.branchId,
                memberId: member.id,
                memberName: member.fullName,
                memberPhone: member.phone,
                planName: `${payload.planName} (Renewal)`,
                subtotal: payload.finalAmount,
                cgst: 0,
                sgst: 0,
                total: payload.finalAmount,
                amountPaid: paidNow,
                balanceDue: pendingDelta,
                paymentMethod: payload.method,
                issueDate: "2026-12-11",
                dueDate: pendingDelta > 0 ? "2026-12-21" : "2026-12-11",
                status: pendingDelta === 0 ? "Paid" : paidNow > 0 ? "Partially Paid" : "Pending",
                gstin: s.gyms.find((g) => g.id === member.gymId)?.gstin ?? "29AABCI4821M1Z5",
              },
              ...s.invoices,
            ]
          : s.invoices,
    }));

    return { ok: true, message: `Renewed ${member.fullName} on ${payload.planName}` };
  },

  recordCheckIn: (memberId, method, deviceId, options) => {
    const state = get();
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return { granted: false, message: "Member not found" };

    const alreadyInside = state.attendance.some(
      (a) =>
        a.memberId === memberId &&
        a.status === "Granted" &&
        !a.checkOutTime &&
        a.checkInTime.startsWith("2026-12-11")
    );

    if (state.attendanceSettings.preventDuplicateCheckIn && alreadyInside && !options?.override) {
      return {
        granted: false,
        message: `Duplicate check-in blocked: ${member.fullName} is already checked in inside the gym today.`,
      };
    }

    const isInvalid = member.status === "Expired" || member.status === "Suspended" || member.status === "Frozen";
    if (isInvalid && !options?.override) {
      const deniedStatus: AttendanceLog["status"] =
        member.status === "Expired" ? "Denied - Expired" : "Denied - Dues";
      const deniedLog: AttendanceLog = {
        id: uid("att"),
        gymId: member.gymId,
        branchId: member.branchId,
        memberId: member.id,
        memberName: member.fullName,
        memberCode: member.memberCode,
        planName: member.currentPlanName,
        checkInTime: new Date().toISOString(),
        method,
        deviceId: deviceId ?? "dev-1",
        status: deniedStatus,
      };
      set((s) => ({ attendance: [deniedLog, ...s.attendance] }));
      return {
        granted: false,
        message: `Access Denied (${member.status} membership) — ${member.fullName}. Enable staff override to admit.`,
      };
    }

    const warning =
      member.pendingDue > 0
        ? `Pending due of ₹${member.pendingDue.toLocaleString("en-IN")} on account.`
        : undefined;

    const log: AttendanceLog = {
      id: uid("att"),
      gymId: member.gymId,
      branchId: member.branchId,
      memberId: member.id,
      memberName: member.fullName,
      memberCode: member.memberCode,
      planName: member.currentPlanName,
      checkInTime: new Date().toISOString(),
      method,
      deviceId: deviceId ?? "dev-1",
      status: "Granted",
      overrideUsed: Boolean(options?.override),
    };

    set((s) => ({
      attendance: [log, ...s.attendance],
      members: s.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              lastVisitDate: "2026-12-11",
              visitsThisMonth: m.visitsThisMonth + 1,
              activities: [
                {
                  id: uid("act"),
                  type: "Attendance",
                  title: `Checked in via ${method}`,
                  description: options?.override ? "Staff override check-in granted." : "Valid membership verified.",
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
            }
          : m
      ),
    }));

    return {
      granted: true,
      warning,
      message: `Access Granted for ${member.fullName} (${member.memberCode})${options?.override ? " [Override]" : ""}`,
    };
  },

  checkOutMember: (attendanceId) =>
    set((s) => ({
      attendance: s.attendance.map((a) =>
        a.id === attendanceId ? { ...a, checkOutTime: new Date().toISOString() } : a
      ),
    })),

  updateAttendanceSettings: (patch) =>
    set((s) => ({
      attendanceSettings: { ...s.attendanceSettings, ...patch },
    })),

  markInactiveContacted: (memberId) =>
    set((s) => ({
      contactedInactiveIds: s.contactedInactiveIds.includes(memberId)
        ? s.contactedInactiveIds
        : [...s.contactedInactiveIds, memberId],
    })),

  toggleDeviceStatus: (deviceId) =>
    set((s) => ({
      devices: s.devices.map((d) =>
        d.id === deviceId
          ? { ...d, status: d.status === "Online" ? "Offline" : "Online" }
          : d
      ),
    })),

  addClass: (cls) =>
    set((s) => ({
      classes: [
        {
          ...cls,
          id: uid("cls"),
          isActive: cls.isActive ?? true,
          bookedMemberIds: [],
          waitlistMemberIds: [],
          attendedMemberIds: [],
        },
        ...s.classes,
      ],
    })),

  createOrUpdateClass: (cls, editId) => {
    const state = get();
    const toMins = (timeStr: string) => {
      const ampmMatch = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
      if (ampmMatch) {
        let h = Number(ampmMatch[1]);
        const m = Number(ampmMatch[2]);
        const period = ampmMatch[3].toUpperCase();
        if (period === "PM" && h < 12) h += 12;
        if (period === "AM" && h === 12) h = 0;
        return h * 60 + m;
      }
      const [h, m] = timeStr.split(":").map(Number);
      return (h || 0) * 60 + (m || 0);
    };

    const newStart = toMins(cls.startTime);
    const newEnd = newStart + cls.durationMin;

    if (cls.status !== "Cancelled") {
      const conflict = state.classes.find((c) => {
        if (c.id === editId || c.status === "Cancelled" || c.trainerId !== cls.trainerId) return false;
        const sameDay =
          (cls.sessionDate && c.sessionDate && cls.sessionDate === c.sessionDate) ||
          (!cls.sessionDate && c.dayOfWeek === cls.dayOfWeek);
        if (!sameDay) return false;
        const cStart = toMins(c.startTime);
        const cEnd = cStart + c.durationMin;
        return newStart < cEnd && newEnd > cStart;
      });
      if (conflict) {
        return {
          ok: false,
          message: `Trainer conflict: ${conflict.trainerName} is already teaching "${conflict.title}" on ${conflict.dayOfWeek} at ${conflict.startTime}.`,
        };
      }
    }

    if (editId) {
      set((s) => ({
        classes: s.classes.map((c) => (c.id === editId ? { ...c, ...cls } : c)),
      }));
      return { ok: true, message: `Updated class "${cls.title}"` };
    }

    set((s) => ({
      classes: [
        {
          ...cls,
          id: uid("cls"),
          isActive: cls.isActive ?? true,
          bookedMemberIds: [],
          waitlistMemberIds: [],
          attendedMemberIds: [],
        },
        ...s.classes,
      ],
    }));
    return { ok: true, message: `Scheduled "${cls.title}" on ${cls.dayOfWeek} at ${cls.startTime}` };
  },

  deleteClass: (classId) =>
    set((s) => ({
      classes: s.classes.filter((c) => c.id !== classId),
    })),

  duplicateClass: (classId) =>
    set((s) => {
      const target = s.classes.find((c) => c.id === classId);
      if (!target) return s;
      return {
        classes: [
          {
            ...target,
            id: uid("cls"),
            title: `${target.title} (Copy)`,
            bookedMemberIds: [],
            waitlistMemberIds: [],
            attendedMemberIds: [],
            status: "Scheduled",
          },
          ...s.classes,
        ],
      };
    }),

  toggleClassActive: (classId) =>
    set((s) => ({
      classes: s.classes.map((c) =>
        c.id === classId ? { ...c, isActive: !(c.isActive ?? true) } : c
      ),
    })),

  updateClassStatus: (classId, status) =>
    set((s) => ({
      classes: s.classes.map((c) => (c.id === classId ? { ...c, status } : c)),
    })),

  assignClassTrainer: (classId, trainerId, trainerName) => {
    const cls = get().classes.find((c) => c.id === classId);
    if (!cls) return { ok: false, message: "Class not found" };
    return get().createOrUpdateClass({ ...cls, trainerId, trainerName }, classId);
  },

  bookMemberToClass: (classId, memberId) => {
    const res = get().bookClassWithDetails(classId, memberId);
    if (res.outcome === "booked") return "booked";
    if (res.outcome === "waitlisted") return "waitlisted";
    return "already";
  },

  bookClassWithDetails: (classId, memberId) => {
    const state = get();
    const cls = state.classes.find((c) => c.id === classId);
    const mem = state.members.find((m) => m.id === memberId);
    if (!cls || !mem) {
      return { ok: false, outcome: "duplicate", message: "Class or member not found." };
    }
    if (cls.bookedMemberIds.includes(memberId) || cls.waitlistMemberIds.includes(memberId)) {
      return {
        ok: false,
        outcome: "duplicate",
        message: `${mem.fullName} is already booked or waitlisted in "${cls.title}".`,
      };
    }
    if (cls.membershipEligibleOnly && mem.status === "Expired") {
      return {
        ok: false,
        outcome: "ineligible",
        message: `${mem.fullName}'s membership is Expired. Renew membership before booking.`,
      };
    }
    const activeMemberBookings = state.classBookings.filter(
      (b) => b.memberId === memberId && (b.status === "Confirmed" || b.status === "Pending")
    ).length;
    if (activeMemberBookings >= state.classSettings.maxBookingsPerMember) {
      return {
        ok: false,
        outcome: "limit",
        message: `Booking limit reached (${state.classSettings.maxBookingsPerMember} active bookings max per member).`,
      };
    }

    const bookingCode = `BK-${1001 + state.classBookings.length}`;
    const paymentStatus: ClassBooking["paymentStatus"] = cls.isPaid
      ? "Paid"
      : cls.membershipEligibleOnly
        ? "Included in Plan"
        : "Free";

    if (cls.bookedMemberIds.length < cls.capacity) {
      const booking: ClassBooking = {
        id: uid("cb"),
        bookingCode,
        gymId: cls.gymId,
        branchId: cls.branchId,
        classId: cls.id,
        className: cls.title,
        trainerName: cls.trainerName,
        memberId: mem.id,
        memberName: mem.fullName,
        sessionDate: cls.sessionDate ?? "2026-12-11",
        bookingDate: "2026-12-11",
        status: "Confirmed",
        paymentStatus,
        amountInr: cls.isPaid ? cls.priceInr ?? 0 : 0,
      };
      set((s) => ({
        classes: s.classes.map((c) =>
          c.id === classId ? { ...c, bookedMemberIds: [...c.bookedMemberIds, memberId] } : c
        ),
        classBookings: [booking, ...s.classBookings],
      }));
      return {
        ok: true,
        outcome: "booked",
        message: `Confirmed booking ${bookingCode} for ${mem.fullName} in "${cls.title}".`,
      };
    }

    const maxWaitlist = cls.waitlistCapacity ?? state.classSettings.defaultWaitlistCapacity;
    if (!state.classSettings.enableWaitlist || cls.waitlistMemberIds.length >= maxWaitlist) {
      return {
        ok: false,
        outcome: "full",
        message: `"${cls.title}" and its waitlist are currently full.`,
      };
    }

    const pos = cls.waitlistMemberIds.length + 1;
    const waitBooking: ClassBooking = {
      id: uid("cb"),
      bookingCode,
      gymId: cls.gymId,
      branchId: cls.branchId,
      classId: cls.id,
      className: cls.title,
      trainerName: cls.trainerName,
      memberId: mem.id,
      memberName: mem.fullName,
      sessionDate: cls.sessionDate ?? "2026-12-11",
      bookingDate: "2026-12-11",
      status: "Waitlisted",
      paymentStatus,
      amountInr: cls.isPaid ? cls.priceInr ?? 0 : 0,
      waitlistPosition: pos,
    };

    set((s) => ({
      classes: s.classes.map((c) =>
        c.id === classId ? { ...c, waitlistMemberIds: [...c.waitlistMemberIds, memberId] } : c
      ),
      classBookings: [waitBooking, ...s.classBookings],
    }));

    return {
      ok: true,
      outcome: "waitlisted",
      waitlistPosition: pos,
      message: `Class full — ${mem.fullName} added to Waitlist (#${pos}).`,
    };
  },

  updateClassBookingStatus: (bookingId, status, attendanceNote) =>
    set((s) => {
      const target = s.classBookings.find((b) => b.id === bookingId);
      if (!target) return s;

      let nextClasses = s.classes;
      let nextBookings = s.classBookings.map((b) =>
        b.id === bookingId ? { ...b, status, attendanceNote: attendanceNote ?? b.attendanceNote } : b
      );

      if (status === "Attended") {
        nextClasses = s.classes.map((c) =>
          c.id === target.classId && !c.attendedMemberIds.includes(target.memberId)
            ? { ...c, attendedMemberIds: [...c.attendedMemberIds, target.memberId] }
            : c
        );
      } else if (status === "No-show" || attendanceNote === "Absent") {
        nextClasses = s.classes.map((c) =>
          c.id === target.classId
            ? { ...c, attendedMemberIds: c.attendedMemberIds.filter((id) => id !== target.memberId) }
            : c
        );
      } else if (status === "Cancelled") {
        // Remove from booked or waitlist
        nextClasses = s.classes.map((c) => {
          if (c.id !== target.classId) return c;
          const remainingBooked = c.bookedMemberIds.filter((id) => id !== target.memberId);
          let remainingWait = c.waitlistMemberIds.filter((id) => id !== target.memberId);
          // Auto promote next waitlisted member if slot opened and setting enabled
          if (
            target.status === "Confirmed" &&
            s.classSettings.autoPromoteWaitlist &&
            remainingWait.length > 0 &&
            remainingBooked.length < c.capacity
          ) {
            const promotedMemberId = remainingWait[0];
            remainingWait = remainingWait.slice(1);
            remainingBooked.push(promotedMemberId);
            nextBookings = nextBookings.map((b) =>
              b.classId === c.id && b.memberId === promotedMemberId && b.status === "Waitlisted"
                ? { ...b, status: "Confirmed", waitlistPosition: undefined }
                : b
            );
          }
          return {
            ...c,
            bookedMemberIds: remainingBooked,
            waitlistMemberIds: remainingWait,
          };
        });
      }

      return { classes: nextClasses, classBookings: nextBookings };
    }),

  promoteFromWaitlist: (bookingId) =>
    set((s) => {
      const target = s.classBookings.find((b) => b.id === bookingId);
      if (!target || target.status !== "Waitlisted") return s;
      return {
        classes: s.classes.map((c) =>
          c.id === target.classId
            ? {
                ...c,
                bookedMemberIds: c.bookedMemberIds.includes(target.memberId)
                  ? c.bookedMemberIds
                  : [...c.bookedMemberIds, target.memberId],
                waitlistMemberIds: c.waitlistMemberIds.filter((id) => id !== target.memberId),
              }
            : c
        ),
        classBookings: s.classBookings.map((b) =>
          b.id === bookingId ? { ...b, status: "Confirmed", waitlistPosition: undefined } : b
        ),
      };
    }),

  markClassAttendance: (classId, memberId) =>
    set((s) => {
      const cls = s.classes.find((c) => c.id === classId);
      const already = cls?.attendedMemberIds.includes(memberId) ?? false;
      return {
        classes: s.classes.map((c) => {
          if (c.id !== classId) return c;
          return {
            ...c,
            attendedMemberIds: already
              ? c.attendedMemberIds.filter((id) => id !== memberId)
              : [...c.attendedMemberIds, memberId],
          };
        }),
        classBookings: s.classBookings.map((b) =>
          b.classId === classId && b.memberId === memberId
            ? { ...b, status: already ? "Confirmed" : "Attended", attendanceNote: already ? undefined : "On Time" }
            : b
        ),
      };
    }),

  updateClassSettings: (patch) =>
    set((s) => ({
      classSettings: { ...s.classSettings, ...patch },
    })),

  addLead: (lead) => {
    const state = get();
    const cleanPhone = lead.phone.replace(/\s+/g, "");
    const dupPhone =
      state.crmSettings.duplicateCheckPhone &&
      state.leads.some((l) => l.phone.replace(/\s+/g, "") === cleanPhone);
    const dupEmail =
      Boolean(lead.email) &&
      state.crmSettings.duplicateCheckEmail &&
      state.leads.some((l) => l.email.toLowerCase() === lead.email.toLowerCase());
    if (dupPhone || dupEmail) {
      return {
        ok: false,
        message: `Duplicate lead blocked: a lead with matching ${dupPhone ? "phone" : "email"} already exists.`,
      };
    }
    const tempId = uid("lead");
    const todayYmd = getLocalYmd();
    const created: Lead = {
      ...lead,
      id: tempId,
      createdAt: todayYmd,
      activities: [
        {
          id: uid("la"),
          title: "Lead Created",
          description: `Captured via ${lead.source} for ${lead.interestPlan}.`,
          actor: state.activeRole,
          timestamp: "Just now",
        },
      ],
    };
    set((s) => ({ leads: [created, ...s.leads] }));

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      lead.branchId
    );
    if (isUuid && useAuthStore.getState().isAuthenticated) {
      const srcMap: Record<string, string> = {
        Website: "WEBSITE",
        "Walk-in": "WALK_IN",
        Instagram: "INSTAGRAM",
        Facebook: "FACEBOOK",
        Google: "GOOGLE",
        Referral: "REFERRAL",
        WhatsApp: "WHATSAPP",
        Advertisement: "ADVERTISEMENT",
        Other: "OTHER",
      };
      void crmService
        .createLead({
          branchId: lead.branchId,
          fullName: lead.fullName,
          phone: lead.phone,
          email: lead.email || undefined,
          gender:
            lead.gender === "Female"
              ? "FEMALE"
              : lead.gender === "Other"
                ? "OTHER"
                : "MALE",
          age: lead.age,
          location: lead.location || undefined,
          source: srcMap[lead.source] ?? "WALK_IN",
          interestPlan: lead.interestPlan || undefined,
          fitnessGoal: lead.fitnessGoal || undefined,
          estimatedValueInr: lead.estimatedValue,
          nextFollowUpAt: lead.nextFollowUp ? new Date(lead.nextFollowUp).toISOString() : undefined,
          notes: lead.notes || undefined,
        })
        .then((saved) => {
          const mapped = mapLead(saved, state.activeGymId);
          set((s) => ({
            leads: s.leads.map((l) => (l.id === tempId ? { ...mapped, activities: l.activities } : l)),
          }));
        })
        .catch((err) => {
          set((s) => ({ leads: s.leads.filter((l) => l.id !== tempId) }));
          toast.error(err instanceof Error ? err.message : "Failed to save lead to database");
        });
    }

    return { ok: true, message: `Added lead ${lead.fullName}`, lead: created };
  },

  updateLeadStage: (leadId, stage) => {
    const todayYmd = getLocalYmd();
    set((s) => ({
      leads: s.leads.map((l) =>
        l.id === leadId
          ? {
              ...l,
              stage,
              lastContacted: todayYmd,
              activities: [
                {
                  id: uid("la"),
                  title: `Stage changed to ${stage}`,
                  description: `Pipeline updated by ${s.activeRole}.`,
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(l.activities ?? []),
              ],
            }
          : l
      ),
    }));
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId) &&
      useAuthStore.getState().isAuthenticated
    ) {
      const stageMap: Record<LeadStage, string> = {
        New: "NEW",
        Contacted: "CONTACTED",
        Interested: "INTERESTED",
        "Trial Scheduled": "TRIAL_SCHEDULED",
        "Trial Completed": "TRIAL_COMPLETED",
        Negotiation: "NEGOTIATION",
        Converted: "CONVERTED",
        Lost: "LOST",
      };
      void crmService
        .updateLead(leadId, { stage: stageMap[stage] ?? "NEW" })
        .catch((err) => {
          toast.error(err instanceof Error ? err.message : "Failed to update lead stage");
        });
    }
  },

  updateLead: (leadId, patch) => {
    set((s) => ({
      leads: s.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)),
    }));
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId) &&
      useAuthStore.getState().isAuthenticated
    ) {
      const srcMap: Record<string, string> = {
        Website: "WEBSITE",
        "Walk-in": "WALK_IN",
        Instagram: "INSTAGRAM",
        Facebook: "FACEBOOK",
        Google: "GOOGLE",
        Referral: "REFERRAL",
        WhatsApp: "WHATSAPP",
        Advertisement: "ADVERTISEMENT",
        Other: "OTHER",
      };
      const payload: Record<string, unknown> = {};
      if (patch.fullName !== undefined) payload.fullName = patch.fullName;
      if (patch.phone !== undefined) payload.phone = patch.phone;
      if (patch.email !== undefined) payload.email = patch.email;
      if (patch.location !== undefined) payload.location = patch.location;
      if (patch.interestPlan !== undefined) payload.interestPlan = patch.interestPlan;
      if (patch.fitnessGoal !== undefined) payload.fitnessGoal = patch.fitnessGoal;
      if (patch.estimatedValue !== undefined) payload.estimatedValueInr = patch.estimatedValue;
      if (patch.notes !== undefined) payload.notes = patch.notes;
      if (patch.source !== undefined) payload.source = srcMap[patch.source] ?? "OTHER";
      if (Object.keys(payload).length > 0) {
        void crmService.updateLead(leadId, payload).catch((err) => {
          toast.error(err instanceof Error ? err.message : "Failed to update lead");
        });
      }
    }
  },

  deleteLead: (leadId) => {
    set((s) => ({
      leads: s.leads.filter((l) => l.id !== leadId),
    }));
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId) &&
      useAuthStore.getState().isAuthenticated
    ) {
      void crmService.archiveLead(leadId).catch((err) => {
        toast.error(err instanceof Error ? err.message : "Failed to archive lead");
      });
    }
  },

  addLeadNote: (leadId, title, description) => {
    const todayYmd = getLocalYmd();
    set((s) => ({
      leads: s.leads.map((l) =>
        l.id === leadId
          ? {
              ...l,
              notes: description,
              lastContacted: todayYmd,
              activities: [
                { id: uid("la"), title, description, actor: s.activeRole, timestamp: "Just now" },
                ...(l.activities ?? []),
              ],
            }
          : l
      ),
    }));
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId) &&
      useAuthStore.getState().isAuthenticated
    ) {
      void crmService.updateLead(leadId, { notes: description }).catch(() => undefined);
    }
  },

  assignLeadStaff: (leadId, staffName) =>
    set((s) => ({
      leads: s.leads.map((l) =>
        l.id === leadId
          ? {
              ...l,
              assignedTo: staffName,
              activities: [
                { id: uid("la"), title: "Staff Reassigned", description: `Assigned to ${staffName}.`, actor: s.activeRole, timestamp: "Just now" },
                ...(l.activities ?? []),
              ],
            }
          : l
      ),
    })),

  addFollowUp: (fu) => {
    const tempId = uid("fu");
    set((s) => ({
      followUps: [{ ...fu, id: tempId }, ...s.followUps],
      leads: s.leads.map((l) =>
        l.id === fu.leadId
          ? {
              ...l,
              nextFollowUp: fu.scheduledAt.slice(0, 10),
              activities: [
                { id: uid("la"), title: `Follow-up Scheduled (${fu.type})`, description: `${fu.scheduledAt} — ${fu.notes}`, actor: s.activeRole, timestamp: "Just now" },
                ...(l.activities ?? []),
              ],
            }
          : l
      ),
    }));
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fu.leadId) &&
      useAuthStore.getState().isAuthenticated
    ) {
      const typeMap: Record<LeadFollowUp["type"], string> = {
        "Phone Call": "PHONE_CALL",
        WhatsApp: "WHATSAPP",
        SMS: "SMS",
        Email: "EMAIL",
        "In-person Visit": "IN_PERSON_VISIT",
      };
      const isoDt = fu.scheduledAt.includes("T")
        ? fu.scheduledAt
        : `${fu.scheduledAt.slice(0, 10)}T${fu.scheduledAt.slice(11, 16) || "11:00"}:00`;
      void crmService
        .scheduleFollowUp(fu.leadId, {
          scheduledAt: new Date(isoDt).toISOString(),
          type: typeMap[fu.type] ?? "PHONE_CALL",
          notes: fu.notes || undefined,
        })
        .then((saved) => {
          const savedId = String(saved.id || "");
          if (savedId) {
            set((s) => ({
              followUps: s.followUps.map((f) => (f.id === tempId ? { ...f, id: savedId } : f)),
            }));
          }
        })
        .catch((err) => {
          toast.error(err instanceof Error ? err.message : "Failed to save follow-up");
        });
    }
  },

  rescheduleFollowUp: (id, scheduledAt) =>
    set((s) => ({
      followUps: s.followUps.map((f) =>
        f.id === id ? { ...f, scheduledAt, status: "Pending" } : f
      ),
    })),

  completeFollowUp: (id, notes) => {
    set((s) => ({
      followUps: s.followUps.map((f) =>
        f.id === id ? { ...f, status: "Completed", notes: notes ?? f.notes } : f
      ),
    }));
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) &&
      useAuthStore.getState().isAuthenticated
    ) {
      void crmService.completeFollowUp(id, notes || "Completed").catch(() => undefined);
    }
  },

  addTrialBooking: (tb) => {
    const tempId = uid("trb");
    set((s) => ({
      trialBookings: [{ ...tb, id: tempId }, ...s.trialBookings],
      leads: s.leads.map((l) =>
        l.id === tb.leadId
          ? {
              ...l,
              stage: "Trial Scheduled",
              trialDate: `${tb.trialDate} ${tb.trialTime}`,
              activities: [
                { id: uid("la"), title: "Trial Booked", description: `${tb.workoutCategory} with ${tb.trainerName} on ${tb.trialDate} ${tb.trialTime}.`, actor: s.activeRole, timestamp: "Just now" },
                ...(l.activities ?? []),
              ],
            }
          : l
      ),
    }));
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tb.leadId) &&
      useAuthStore.getState().isAuthenticated
    ) {
      const parsedStart = new Date(`${tb.trialDate}T09:00:00`);
      void crmService
        .bookTrial(tb.leadId, {
          branchId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tb.branchId)
            ? tb.branchId
            : undefined,
          trainerId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tb.trainerId)
            ? tb.trainerId
            : undefined,
          startTime: Number.isNaN(parsedStart.getTime())
            ? new Date().toISOString()
            : parsedStart.toISOString(),
          workoutCategory: tb.workoutCategory,
          trialType: tb.isPaid ? "PAID" : "FREE",
          feeInr: tb.feeInr,
          notes: tb.notes || undefined,
        })
        .then((saved) => {
          const savedId = String(saved.id || "");
          if (savedId) {
            set((s) => ({
              trialBookings: s.trialBookings.map((t) =>
                t.id === tempId ? { ...t, id: savedId } : t
              ),
            }));
          }
        })
        .catch((err) => {
          toast.error(err instanceof Error ? err.message : "Failed to save trial booking");
        });
    }
  },

  updateTrialStatus: (id, status, feedback) =>
    set((s) => {
      const target = s.trialBookings.find((t) => t.id === id);
      return {
        trialBookings: s.trialBookings.map((t) =>
          t.id === id ? { ...t, status, feedback: feedback ?? t.feedback } : t
        ),
        leads:
          target && status === "Completed"
            ? s.leads.map((l) =>
                l.id === target.leadId
                  ? {
                      ...l,
                      stage: "Trial Completed",
                      activities: [
                        { id: uid("la"), title: "Trial Completed", description: feedback ?? "Trial workout completed.", actor: s.activeRole, timestamp: "Just now" },
                        ...(l.activities ?? []),
                      ],
                    }
                  : l
              )
            : s.leads,
      };
    }),

  updateCrmSettings: (patch) =>
    set((s) => ({
      crmSettings: { ...s.crmSettings, ...patch },
    })),

  convertLeadToMember: (leadId, planId) => {
    const state = get();
    const lead = state.leads.find((l) => l.id === leadId);
    const plan = state.plans.find((p) => p.id === planId);
    if (!lead || !plan) return { ok: false, message: "Lead or plan not found" };

    const cleanPhone = lead.phone.replace(/\s+/g, "");
    const existingMember = state.members.find(
      (m) => m.phone.replace(/\s+/g, "") === cleanPhone || m.email.toLowerCase() === lead.email.toLowerCase()
    );
    if (existingMember) {
      set((s) => ({
        leads: s.leads.map((l) => (l.id === leadId ? { ...l, stage: "Converted" } : l)),
      }));
      return {
        ok: true,
        message: `${lead.fullName} already exists as ${existingMember.memberCode} — linked & marked Converted without duplicating.`,
      };
    }

    const end = new Date("2026-12-11");
    end.setMonth(end.getMonth() + plan.durationMonths);

    state.addMember({
      gymId: lead.gymId,
      branchId: lead.branchId,
      fullName: lead.fullName,
      email: lead.email,
      phone: lead.phone,
      gender: lead.gender ?? "Male",
      dateOfBirth: "1995-01-01",
      city: "Bengaluru",
      address: lead.location,
      emergencyContact: lead.phone,
      goal: (lead.fitnessGoal as Member["goal"]) ?? "General Fitness",
      source: lead.source === "Instagram" ? "Instagram Ads" : lead.source === "Google" ? "Google Maps" : lead.source === "WhatsApp" ? "WhatsApp Bot" : lead.source === "Referral" ? "Referral" : "Walk-in",
      status: "Active",
      currentPlanId: plan.id,
      currentPlanName: plan.name,
      planStartDate: "2026-12-11",
      planEndDate: end.toISOString().slice(0, 10),
      paymentStatus: "Paid",
      joinDate: "2026-12-11",
      lastVisitDate: "2026-12-11",
      visitsThisMonth: 1,
      pendingDue: 0,
      totalPaid: plan.priceInr,
      renewalProbability: 85,
      churnRisk: "Low",
      notes: `Converted from CRM Lead (${lead.source})`,
    });

    set((s) => ({
      leads: s.leads.map((l) =>
        l.id === leadId
          ? {
              ...l,
              stage: "Converted",
              activities: [
                { id: uid("la"), title: "Converted to Member", description: `Enrolled on ${plan.name}.`, actor: s.activeRole, timestamp: "Just now" },
                ...(l.activities ?? []),
              ],
            }
          : l
      ),
    }));

    return { ok: true, message: `Converted ${lead.fullName} into an active gym member!` };
  },

  recordPayment: (payment) =>
    set((s) => ({
      payments: [
        { ...payment, id: uid("pay"), receiptNo: `RCPT-2612-${100 + s.payments.length}` },
        ...s.payments,
      ],
    })),

  recordPaymentFull: (payload) => {
    const state = get();
    const member = state.members.find((m) => m.id === payload.memberId);
    if (!member) return null;
    const gym = state.gyms.find((g) => g.id === member.gymId);
    const paidNow = payload.isPartial
      ? Math.min(payload.finalAmount, payload.amountPaidNow ?? Math.round(payload.finalAmount * 0.5))
      : payload.finalAmount;
    const balance = Math.max(0, payload.finalAmount - paidNow);
    const status: PaymentTransaction["status"] =
      balance === 0 ? "Paid" : paidNow > 0 ? "Partially Paid" : "Pending";

    const taxableBase = payload.finalAmount;
    const gstAmount = 0;
    const cgst = 0;
    const sgst = 0;

    const newTxn: PaymentTransaction = {
      id: uid("pay"),
      receiptNo: `RCPT-2612-${100 + state.payments.length}`,
      gymId: member.gymId,
      branchId: member.branchId,
      memberId: member.id,
      memberName: member.fullName,
      planName: payload.planName,
      subtotal: taxableBase,
      discountAmount: payload.discountAmount,
      taxPct: 0,
      amount: payload.finalAmount,
      amountPaid: paidNow,
      gstAmount,
      method: payload.method,
      status,
      date: payload.date,
      dueDate: balance > 0 ? "2026-12-20" : payload.date,
      referenceId: payload.referenceId || `${payload.method.slice(0, 3).toUpperCase()}-${100500 + state.payments.length}`,
      notes: payload.notes,
    };

    const newInv: Invoice = {
      id: uid("inv"),
      invoiceNo: `INV/26-27/${1050 + state.invoices.length}`,
      gymId: member.gymId,
      branchId: member.branchId,
      memberId: member.id,
      memberName: member.fullName,
      memberPhone: member.phone,
      planName: payload.planName,
      subtotal: taxableBase,
      discount: payload.discountAmount,
      cgst,
      sgst,
      total: payload.finalAmount,
      amountPaid: paidNow,
      balanceDue: balance,
      paymentMethod: payload.method,
      issueDate: payload.date,
      dueDate: balance > 0 ? "2026-12-20" : payload.date,
      status: balance === 0 ? "Paid" : paidNow > 0 ? "Partially Paid" : "Pending",
      gstin: gym?.gstin ?? "29AABCI4821M1Z5",
    };

    set((s) => ({
      payments: [newTxn, ...s.payments],
      invoices: [newInv, ...s.invoices],
      members: s.members.map((m) =>
        m.id === member.id
          ? {
              ...m,
              totalPaid: m.totalPaid + paidNow,
              pendingDue: balance > 0 ? m.pendingDue + balance : Math.max(0, m.pendingDue - paidNow),
              paymentStatus: balance === 0 ? "Paid" : "Partial",
              activities: [
                {
                  id: uid("act"),
                  type: "Payment",
                  title: `Payment Recorded (${status})`,
                  description: `₹${paidNow.toLocaleString("en-IN")} via ${payload.method} (${newTxn.receiptNo}).`,
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
            }
          : m
      ),
    }));

    return newTxn;
  },

  collectPendingDue: (paymentId, paidAmount, method, notes) => {
    const state = get();
    const target = state.payments.find((p) => p.id === paymentId);
    if (!target) return;
    const prevPaid = target.amountPaid ?? 0;
    const newTotalPaid = Math.min(target.amount, prevPaid + paidAmount);
    const remaining = Math.max(0, target.amount - newTotalPaid);
    const nextStatus: PaymentTransaction["status"] = remaining === 0 ? "Paid" : "Partially Paid";

    set((s) => ({
      payments: s.payments.map((p) =>
        p.id === paymentId
          ? {
              ...p,
              amountPaid: newTotalPaid,
              status: nextStatus,
              method,
              notes: notes ? `${p.notes ? p.notes + " | " : ""}${notes}` : p.notes,
            }
          : p
      ),
      invoices: s.invoices.map((inv) =>
        inv.memberId === target.memberId && (inv.status === "Pending" || inv.status === "Overdue" || inv.status === "Partially Paid")
          ? {
              ...inv,
              amountPaid: newTotalPaid,
              balanceDue: remaining,
              status: remaining === 0 ? "Paid" : "Partially Paid",
              paymentMethod: method,
            }
          : inv
      ),
      members: s.members.map((m) =>
        m.id === target.memberId
          ? {
              ...m,
              totalPaid: m.totalPaid + paidAmount,
              pendingDue: Math.max(0, m.pendingDue - paidAmount),
              paymentStatus: remaining === 0 ? "Paid" : "Partial",
              activities: [
                {
                  id: uid("act"),
                  type: "Payment",
                  title: remaining === 0 ? "Pending Due Cleared" : "Partial Due Collected",
                  description: `Collected ₹${paidAmount.toLocaleString("en-IN")} via ${method}. Remaining balance: ₹${remaining.toLocaleString("en-IN")}.`,
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
            }
          : m
      ),
    }));
  },

  initiateSimulatedRefund: (transactionId, refundAmount, reason) => {
    const state = get();
    const txn = state.payments.find((p) => p.id === transactionId);
    if (!txn) return { ok: false, message: "Transaction not found" };
    if (refundAmount <= 0 || refundAmount > txn.amount) {
      return { ok: false, message: `Refund amount must be between ₹1 and ₹${txn.amount.toLocaleString("en-IN")}.` };
    }
    const record: RefundRecord = {
      id: uid("ref"),
      transactionId: txn.id,
      receiptNo: txn.receiptNo,
      gymId: txn.gymId,
      branchId: txn.branchId,
      memberId: txn.memberId,
      memberName: txn.memberName,
      originalAmount: txn.amount,
      refundAmount,
      reason,
      refundDate: "2026-12-11",
      status: "Simulated - Completed",
    };

    set((s) => ({
      refunds: [record, ...s.refunds],
      payments: s.payments.map((p) =>
        p.id === transactionId ? { ...p, status: "Refunded" } : p
      ),
      members: s.members.map((m) =>
        m.id === txn.memberId
          ? {
              ...m,
              activities: [
                {
                  id: uid("act"),
                  type: "Payment",
                  title: "Simulated Refund Recorded",
                  description: `₹${refundAmount.toLocaleString("en-IN")} refund logged for ${txn.receiptNo}. Reason: ${reason}`,
                  actor: s.activeRole,
                  timestamp: "Just now",
                },
                ...(m.activities ?? []),
              ],
            }
          : m
      ),
    }));

    return { ok: true, message: `Simulated refund of ₹${refundAmount.toLocaleString("en-IN")} recorded for ${txn.receiptNo}` };
  },

  createInvoice: (invoice) =>
    set((s) => ({
      invoices: [
        { ...invoice, id: uid("inv"), invoiceNo: `INV/26-27/${1050 + s.invoices.length}` },
        ...s.invoices,
      ],
    })),

  markInvoicePaid: (invoiceId) =>
    set((s) => ({
      invoices: s.invoices.map((inv) =>
        inv.id === invoiceId ? { ...inv, status: "Paid", amountPaid: inv.total, balanceDue: 0 } : inv
      ),
    })),

  addExpense: (expense) =>
    set((s) => ({
      expenses: [
        { ...expense, id: "id" in expense ? expense.id : uid("exp") },
        ...s.expenses,
      ],
    })),

  updateExpense: (expenseId, patch) =>
    set((s) => ({
      expenses: s.expenses.map((e) => (e.id === expenseId ? { ...e, ...patch } : e)),
    })),

  deleteExpense: (expenseId) =>
    set((s) => ({
      expenses: s.expenses.filter((e) => e.id !== expenseId),
    })),

  addInventoryItem: (item) =>
    set((s) => {
      const status: InventoryItem["status"] =
        item.quantity <= 0 ? "Out of Stock" : item.quantity <= item.reorderLevel ? "Low Stock" : "In Stock";
      return {
        inventory: [
          { ...item, id: uid("inv-item"), status, updatedAt: "2026-12-11" },
          ...s.inventory,
        ],
      };
    }),

  updateInventoryItem: (id, patch) =>
    set((s) => ({
      inventory: s.inventory.map((it) => {
        if (it.id !== id) return it;
        const merged = { ...it, ...patch, updatedAt: "2026-12-11" };
        const status: InventoryItem["status"] =
          merged.quantity <= 0
            ? "Out of Stock"
            : merged.quantity <= merged.reorderLevel
              ? "Low Stock"
              : "In Stock";
        return { ...merged, status };
      }),
    })),

  deleteInventoryItem: (id) =>
    set((s) => ({
      inventory: s.inventory.filter((it) => it.id !== id),
    })),

  recordStockMovement: ({ itemId, type, quantity, unitPrice, note }) => {
    const state = get();
    const item = state.inventory.find((i) => i.id === itemId);
    if (!item) return { ok: false, message: "Inventory product not found." };
    const delta = type === "Sale" ? -Math.abs(quantity) : type === "Purchase" ? Math.abs(quantity) : quantity;
    const nextQty = item.quantity + delta;
    if (nextQty < 0) {
      return { ok: false, message: `Insufficient stock (${item.quantity} units available).` };
    }
    const nextStatus: InventoryItem["status"] =
      nextQty <= 0 ? "Out of Stock" : nextQty <= item.reorderLevel ? "Low Stock" : "In Stock";
    const movement: StockMovement = {
      id: uid("sm"),
      itemId: item.id,
      itemName: item.name,
      branchId: item.branchId,
      type,
      quantityChange: delta,
      unitPrice,
      totalValue: Math.abs(delta) * unitPrice,
      date: "2026-12-11",
      note,
    };
    set((s) => ({
      inventory: s.inventory.map((i) =>
        i.id === item.id ? { ...i, quantity: nextQty, status: nextStatus, updatedAt: "2026-12-11" } : i
      ),
      stockMovements: [movement, ...s.stockMovements],
    }));
    return { ok: true, message: `${type} recorded (${delta > 0 ? `+${delta}` : delta} units).` };
  },

  addEquipment: (item) =>
    set((s) => ({
      equipment: [{ ...item, id: uid("eq") }, ...s.equipment],
    })),

  updateEquipment: (id, patch) =>
    set((s) => ({
      equipment: s.equipment.map((eq) => (eq.id === id ? { ...eq, ...patch } : eq)),
    })),

  deleteEquipment: (id) =>
    set((s) => ({
      equipment: s.equipment.filter((eq) => eq.id !== id),
    })),

  scheduleEquipmentMaintenance: (record) =>
    set((s) => ({
      maintenanceLogs: [{ ...record, id: uid("mnt") }, ...s.maintenanceLogs],
      equipment: s.equipment.map((eq) =>
        eq.id === record.equipmentId
          ? {
              ...eq,
              nextMaintenanceDate: record.serviceDate,
              condition:
                record.status === "Completed"
                  ? ("Good" as EquipmentCondition)
                  : eq.condition === "Excellent"
                    ? ("Needs Maintenance" as EquipmentCondition)
                    : eq.condition,
              lastMaintenanceDate: record.status === "Completed" ? record.serviceDate : eq.lastMaintenanceDate,
            }
          : eq
      ),
    })),

  completeEquipmentMaintenance: (recordId) =>
    set((s) => {
      const target = s.maintenanceLogs.find((m) => m.id === recordId);
      return {
        maintenanceLogs: s.maintenanceLogs.map((m) =>
          m.id === recordId ? { ...m, status: "Completed" } : m
        ),
        equipment: target
          ? s.equipment.map((eq) =>
              eq.id === target.equipmentId
                ? { ...eq, condition: "Good", lastMaintenanceDate: "2026-12-11" }
                : eq
            )
          : s.equipment,
      };
    }),

  toggleWaAutomation: (id) =>
    set((s) => ({
      waAutomations: s.waAutomations.map((a) => (a.id === id ? { ...a, isActive: !a.isActive } : a)),
    })),

  updateWaAutomation: (id, patch) =>
    set((s) => ({
      waAutomations: s.waAutomations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    })),

  addWaAutomation: (auto) =>
    set((s) => ({
      waAutomations: [
        {
          ...auto,
          id: uid("wa"),
          sentCount: 0,
          readRatePct: 0,
          conversionRatePct: 0,
        },
        ...s.waAutomations,
      ],
    })),

  addWaTemplate: (tpl) =>
    set((s) => ({
      waTemplates: [
        {
          ...tpl,
          id: uid("tpl"),
          status: "Approved",
          isActive: tpl.isActive ?? true,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
        ...s.waTemplates,
      ],
    })),

  updateWaTemplate: (id, patch) =>
    set((s) => ({
      waTemplates: s.waTemplates.map((t) =>
        t.id === id ? { ...t, ...patch, updatedAt: new Date().toISOString().slice(0, 10) } : t
      ),
    })),

  deleteWaTemplate: (id) =>
    set((s) => ({
      waTemplates: s.waTemplates.filter((t) => t.id !== id),
    })),

  duplicateWaTemplate: (id) =>
    set((s) => {
      const target = s.waTemplates.find((t) => t.id === id);
      if (!target) return s;
      return {
        waTemplates: [
          {
            ...target,
            id: uid("tpl"),
            name: `${target.name}_copy`,
            status: "Pending Review",
            updatedAt: new Date().toISOString().slice(0, 10),
          },
          ...s.waTemplates,
        ],
      };
    }),

  toggleWaTemplateActive: (id) =>
    set((s) => ({
      waTemplates: s.waTemplates.map((t) =>
        t.id === id ? { ...t, isActive: !(t.isActive ?? true) } : t
      ),
    })),

  launchCampaign: (campaign) =>
    set((s) => {
      const isRunning = campaign.status === "Running";
      const sent = isRunning ? campaign.audienceSize : 0;
      const delivered = isRunning ? Math.round(campaign.audienceSize * 0.95) : 0;
      const read = isRunning ? Math.round(campaign.audienceSize * 0.78) : 0;
      const replied = isRunning ? Math.round(campaign.audienceSize * 0.14) : 0;
      const newCampaign: WhatsAppCampaign = {
        ...campaign,
        id: uid("cmp"),
        channel: campaign.channel ?? "WhatsApp",
        sent,
        delivered,
        read,
        replied,
        revenueGenerated: isRunning ? Math.round(campaign.audienceSize * 450) : 0,
        leadsConverted: isRunning ? Math.max(1, Math.round(campaign.audienceSize * 0.05)) : 0,
        renewalsInfluenced: isRunning ? Math.max(1, Math.round(campaign.audienceSize * 0.08)) : 0,
      };
      const optOutPhones = new Set(
        s.commSettings.autoExcludeOptOuts
          ? s.optOuts.map((o) => o.phone.replace(/\s+/g, ""))
          : []
      );
      const sampleTargets = s.members
        .filter((m) => m.gymId === campaign.gymId && !optOutPhones.has(m.phone.replace(/\s+/g, "")))
        .slice(0, isRunning ? 3 : 0);
      const simLogs: WhatsAppMessageLog[] = sampleTargets.map((m, idx) => ({
        id: uid("wlog"),
        gymId: campaign.gymId,
        branchId: m.branchId,
        recipientName: m.fullName,
        phone: m.phone,
        channel: campaign.channel ?? "WhatsApp",
        automationName: campaign.name,
        templateName: campaign.templateName,
        messagePreview: `[Simulated ${campaign.channel ?? "WhatsApp"}] Sent template "${campaign.templateName}" to ${m.fullName}`,
        timestamp: new Date().toISOString(),
        status: idx === 0 ? "Read" : "Delivered",
        relatedEntityType: "Member",
        relatedEntityId: m.id,
        timeline: [
          { status: "Queued", timestamp: new Date().toISOString(), note: "Campaign dispatch queued (Demo)" },
          { status: "Sent", timestamp: new Date().toISOString(), note: "Simulated gateway accepted payload" },
          { status: "Delivered", timestamp: new Date().toISOString(), note: "Simulated delivery confirmed" },
        ],
      }));
      return {
        waCampaigns: [newCampaign, ...s.waCampaigns],
        waLogs: [...simLogs, ...s.waLogs],
      };
    }),

  updateCampaignStatus: (id, status) =>
    set((s) => ({
      waCampaigns: s.waCampaigns.map((c) => {
        if (c.id !== id) return c;
        if (status === "Running" && c.sent === 0) {
          return {
            ...c,
            status,
            sent: c.audienceSize,
            delivered: Math.round(c.audienceSize * 0.95),
            read: Math.round(c.audienceSize * 0.76),
            replied: Math.round(c.audienceSize * 0.13),
            revenueGenerated: Math.round(c.audienceSize * 420),
          };
        }
        return { ...c, status };
      }),
    })),

  deleteCampaign: (id) =>
    set((s) => ({
      waCampaigns: s.waCampaigns.filter((c) => c.id !== id),
    })),

  addAudienceSegment: (segment) =>
    set((s) => ({
      audienceSegments: [
        {
          ...segment,
          id: uid("seg"),
          createdAt: new Date().toISOString().slice(0, 10),
        },
        ...s.audienceSegments,
      ],
    })),

  deleteAudienceSegment: (id) =>
    set((s) => ({
      audienceSegments: s.audienceSegments.filter((seg) => seg.id !== id),
    })),

  addOptOut: (contact) =>
    set((s) => ({
      optOuts: [
        {
          ...contact,
          id: uid("opt"),
          optedOutAt: new Date().toISOString().slice(0, 10),
        },
        ...s.optOuts,
      ],
    })),

  removeOptOut: (id) =>
    set((s) => ({
      optOuts: s.optOuts.filter((o) => o.id !== id),
    })),

  updateCommSettings: (patch) =>
    set((s) => ({
      commSettings: { ...s.commSettings, ...patch },
    })),

  sendQuickWhatsApp: (recipientName, phone, preview, automationName = "Manual Desk Dispatch", channel = "WhatsApp") =>
    set((s) => {
      const normalized = phone.replace(/\s+/g, "");
      const optedOut =
        s.commSettings.autoExcludeOptOuts &&
        s.optOuts.some(
          (o) => o.phone.replace(/\s+/g, "") === normalized && o.channels.includes(channel)
        );
      const nowIso = new Date().toISOString();
      return {
        waLogs: [
          {
            id: uid("wlog"),
            gymId: s.activeGymId,
            branchId: s.activeBranchId === "all" ? undefined : s.activeBranchId,
            recipientName,
            phone,
            channel,
            automationName,
            messagePreview: optedOut ? `[Blocked: Opted-Out] ${preview}` : preview,
            timestamp: nowIso,
            status: optedOut ? "Failed" : "Delivered",
            timeline: optedOut
              ? [
                  { status: "Queued", timestamp: nowIso, note: "Checked consent & opt-out list (Demo)" },
                  { status: "Failed", timestamp: nowIso, note: `Blocked: recipient opted out of ${channel}` },
                ]
              : [
                  { status: "Queued", timestamp: nowIso, note: "Simulated dispatch queued" },
                  { status: "Sent", timestamp: nowIso, note: `Sent via simulated ${channel} channel` },
                  { status: "Delivered", timestamp: nowIso, note: "Simulated delivery confirmed" },
                ],
          },
          ...s.waLogs,
        ],
      };
    }),

  addTrainer: (trainer) =>
    set((s) => ({
      trainers: [
        {
          ...trainer,
          id: uid("tr"),
          employeeCode: trainer.employeeCode || `TRN-${100 + s.trainers.length + 1}`,
          rating: 4.8,
          monthlySessionsCompleted: 0,
        },
        ...s.trainers,
      ],
    })),

  updateTrainer: (id, patch) =>
    set((s) => ({
      trainers: s.trainers.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    })),

  toggleTrainerStatus: (id) =>
    set((s) => ({
      trainers: s.trainers.map((t) =>
        t.id === id ? { ...t, status: t.status === "Active" ? "Inactive" : "Active" } : t
      ),
    })),

  addStaff: (staffMember) =>
    set((s) => ({
      staff: [
        {
          ...staffMember,
          id: uid("stf"),
          employeeCode: staffMember.employeeCode || `EMP-${1000 + s.staff.length + 1}`,
          employmentStatus: staffMember.employmentStatus ?? "Active",
        },
        ...s.staff,
      ],
    })),

  updateStaff: (id, patch) =>
    set((s) => ({
      staff: s.staff.map((st) => (st.id === id ? { ...st, ...patch } : st)),
    })),

  deleteStaff: (id) =>
    set((s) => ({
      staff: s.staff.filter((st) => st.id !== id),
    })),

  toggleStaffActive: (id) =>
    set((s) => ({
      staff: s.staff.map((st) =>
        st.id === id
          ? { ...st, employmentStatus: st.employmentStatus === "Inactive" ? "Active" : "Inactive" }
          : st
      ),
    })),

  toggleStaffAttendance: (staffId) =>
    set((s) => {
      const target = s.staff.find((st) => st.id === staffId);
      if (!target) return s;
      const nowCheckedIn = target.attendanceToday !== "Checked In";
      const timeLabel = new Date().toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const today = "2026-12-11";
      const updatedStaff = s.staff.map((st) =>
        st.id === staffId
          ? {
              ...st,
              attendanceToday: (nowCheckedIn ? "Checked In" : "Off Shift") as StaffMember["attendanceToday"],
              checkInTime: nowCheckedIn ? timeLabel : st.checkInTime,
              checkOutTime: nowCheckedIn ? undefined : timeLabel,
            }
          : st
      );
      const existingToday = s.staffAttendance.find(
        (rec) => rec.staffId === staffId && rec.date === today
      );
      const updatedAttendance = existingToday
        ? s.staffAttendance.map((rec) =>
            rec.id === existingToday.id
              ? {
                  ...rec,
                  checkInTime: nowCheckedIn ? rec.checkInTime ?? timeLabel : rec.checkInTime,
                  checkOutTime: nowCheckedIn ? undefined : timeLabel,
                  workingHours: nowCheckedIn ? "In Progress" : "8h 00m",
                  status: nowCheckedIn ? ("Present" as const) : rec.status,
                }
              : rec
          )
        : [
            {
              id: uid("sa"),
              gymId: target.gymId,
              branchId: target.branchId,
              staffId: target.id,
              staffName: target.name,
              role: target.role,
              date: today,
              checkInTime: nowCheckedIn ? timeLabel : undefined,
              workingHours: nowCheckedIn ? "In Progress" : "0h 0m",
              isLate: false,
              status: "Present" as const,
            },
            ...s.staffAttendance,
          ];
      return {
        staff: updatedStaff,
        staffAttendance: updatedAttendance,
      };
    }),

  correctStaffAttendance: (recordId, patch) =>
    set((s) => ({
      staffAttendance: s.staffAttendance.map((r) => (r.id === recordId ? { ...r, ...patch } : r)),
    })),

  addStaffAttendanceRecord: (record) =>
    set((s) => ({
      staffAttendance: [{ ...record, id: uid("sa") }, ...s.staffAttendance],
    })),

  scheduleTrainerSession: (session) => {
    const state = get();
    const toMins = (hhmm: string) => {
      const [h, m] = hhmm.split(":").map(Number);
      return (h || 0) * 60 + (m || 0);
    };
    const newStart = toMins(session.startTime);
    const newEnd = newStart + session.durationMin;
    const conflict = state.trainerSessions.find((s) => {
      if (s.trainerId !== session.trainerId || s.date !== session.date || s.status === "Cancelled") {
        return false;
      }
      const sStart = toMins(s.startTime);
      const sEnd = sStart + s.durationMin;
      return newStart < sEnd && newEnd > sStart;
    });
    if (conflict) {
      return {
        ok: false,
        message: `Overlapping booking: ${conflict.trainerName} already has a session with ${conflict.memberName} at ${conflict.startTime} (${conflict.durationMin} min).`,
      };
    }
    set((s) => ({
      trainerSessions: [{ ...session, id: uid("ts") }, ...s.trainerSessions],
    }));
    return { ok: true, message: `Scheduled session for ${session.memberName} with ${session.trainerName}` };
  },

  updateTrainerSession: (id, patch) => {
    const state = get();
    const existing = state.trainerSessions.find((t) => t.id === id);
    if (!existing) return { ok: false, message: "Session not found" };
    const merged = { ...existing, ...patch };
    if ((patch.date || patch.startTime || patch.durationMin || patch.trainerId) && merged.status !== "Cancelled") {
      const toMins = (hhmm: string) => {
        const [h, m] = hhmm.split(":").map(Number);
        return (h || 0) * 60 + (m || 0);
      };
      const newStart = toMins(merged.startTime);
      const newEnd = newStart + merged.durationMin;
      const conflict = state.trainerSessions.find((s) => {
        if (s.id === id || s.trainerId !== merged.trainerId || s.date !== merged.date || s.status === "Cancelled") {
          return false;
        }
        const sStart = toMins(s.startTime);
        const sEnd = sStart + s.durationMin;
        return newStart < sEnd && newEnd > sStart;
      });
      if (conflict) {
        return {
          ok: false,
          message: `Cannot reschedule: overlaps with ${conflict.memberName} at ${conflict.startTime}.`,
        };
      }
    }
    set((s) => ({
      trainerSessions: s.trainerSessions.map((t) => (t.id === id ? merged : t)),
      trainers:
        patch.status === "Completed" && existing.status !== "Completed"
          ? s.trainers.map((tr) =>
              tr.id === existing.trainerId
                ? { ...tr, monthlySessionsCompleted: tr.monthlySessionsCompleted + 1 }
                : tr
            )
          : s.trainers,
    }));
    return { ok: true, message: "Session updated" };
  },

  updatePayrollEntry: (id, patch) =>
    set((s) => ({
      payroll: s.payroll.map((p) => {
        if (p.id !== id) return p;
        const merged = { ...p, ...patch };
        const allowances = merged.allowances ?? merged.bonus ?? 0;
        const netPay = merged.baseSalary + allowances + merged.ptCommission - merged.deductions;
        return { ...merged, allowances, netPay };
      }),
    })),

  generateMonthlyPayroll: (monthLabel, gymId) => {
    const state = get();
    const existingKeys = new Set(
      state.payroll
        .filter((p) => p.gymId === gymId && p.month === monthLabel)
        .map((p) => p.employeeName)
    );
    const created: PayrollEntry[] = [];
    for (const st of state.staff) {
      if (st.gymId !== gymId || st.employmentStatus === "Inactive" || existingKeys.has(st.name)) continue;
      const allowances = st.allowances ?? 0;
      const deductions = Math.round(st.baseSalary * 0.04);
      created.push({
        id: uid("pr"),
        gymId,
        branchId: st.branchId,
        employeeId: st.id,
        employeeName: st.name,
        employeeType: "Staff",
        month: monthLabel,
        baseSalary: st.baseSalary,
        allowances,
        ptCommission: 0,
        bonus: 0,
        deductions,
        netPay: st.baseSalary + allowances - deductions,
        paymentDate: "2026-12-30",
        status: "Pending",
      });
    }
    for (const tr of state.trainers) {
      if (tr.gymId !== gymId || tr.status === "Inactive" || existingKeys.has(tr.name)) continue;
      const sessionRev = tr.monthlySessionsCompleted * (tr.sessionFeeInr ?? 800);
      const commission = Math.round((sessionRev * tr.commissionPct) / 100);
      const allowances = 3000;
      const deductions = Math.round(tr.baseSalary * 0.05);
      created.push({
        id: uid("pr"),
        gymId,
        branchId: tr.branchId,
        employeeId: tr.id,
        employeeName: tr.name,
        employeeType: "Trainer",
        month: monthLabel,
        baseSalary: tr.baseSalary,
        allowances,
        ptCommission: commission,
        bonus: 0,
        deductions,
        netPay: tr.baseSalary + allowances + commission - deductions,
        paymentDate: "2026-12-30",
        status: "Pending",
      });
    }
    if (created.length > 0) {
      set((s) => ({ payroll: [...created, ...s.payroll] }));
    }
    return created.length;
  },

  processPayroll: (payrollId) =>
    set((s) => ({
      payroll: s.payroll.map((p) =>
        p.id === payrollId ? { ...p, status: "Processed", paidDate: "2026-12-11" } : p
      ),
    })),

  addExercise: async (exercise) => {
    const parts = (exercise.defaultSetsReps || "3x12").split(/[×x]/i).map((p) => p.trim());
    const parsedSets = Number.parseInt(parts[0] || "3", 10);
    const defaultSets = Number.isFinite(parsedSets) && parsedSets > 0 ? parsedSets : 3;
    const defaultReps = parts[1] || "10-12";
    const created = await fitnessService.createExercise({
      name: exercise.name,
      category: exercise.category || exercise.muscleGroup || "Strength",
      muscleGroup: exercise.targetMuscle || exercise.muscleGroup || "Full Body",
      equipment: exercise.equipment || null,
      difficulty: exercise.difficulty.toUpperCase(),
      instructions: exercise.coachingCue || null,
      safetyNotes: exercise.safetyNotes || null,
      defaultSets,
      defaultReps,
      defaultRestSec: 60,
    });
    const mapped = mapExercise(created);
    set((s) => ({
      exercises: [mapped, ...s.exercises],
    }));
    return mapped;
  },

  updateExercise: (id, patch) =>
    set((s) => ({
      exercises: s.exercises.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    })),

  deleteExercise: (id) =>
    set((s) => ({
      exercises: s.exercises.filter((e) => e.id !== id),
    })),

  toggleExerciseFavorite: (id) =>
    set((s) => ({
      exercises: s.exercises.map((e) => (e.id === id ? { ...e, isFavorite: !e.isFavorite } : e)),
    })),

  addExerciseCategory: (category) =>
    set((s) => {
      const trimmed = category.trim();
      if (!trimmed || s.customExerciseCategories.includes(trimmed)) return s;
      return { customExerciseCategories: [...s.customExerciseCategories, trimmed] };
    }),

  addWorkoutPlan: async (plan) => {
    const toBackendGoal = (g: WorkoutPlan["goal"]) => {
      const map: Record<string, string> = {
        "Weight Loss": "WEIGHT_LOSS",
        "Fat Loss": "WEIGHT_LOSS",
        "Muscle Gain": "MUSCLE_GAIN",
        Strength: "STRENGTH",
        Endurance: "ENDURANCE",
        "General Fitness": "GENERAL_FITNESS",
        "Body Recomposition": "BODY_RECOMPOSITION",
      };
      return map[g] ?? "MUSCLE_GAIN";
    };
    const toBackendLevel = (l: WorkoutPlan["level"]) => l.toUpperCase();
    const dayGroups = new Map<string, WorkoutPlan["exercises"]>();
    for (const ex of plan.exercises) {
      const key = ex.day || "Day 1";
      const list = dayGroups.get(key) ?? [];
      list.push(ex);
      dayGroups.set(key, list);
    }
    const days = Array.from(dayGroups.entries()).map(([title, list], idx) => ({
      dayNumber: Math.min(7, idx + 1),
      dayOfWeek: (idx + 1) % 7,
      title,
      exercises: list.map((ex) => ({
        exerciseName: ex.exerciseName,
        sets: ex.sets,
        repetitions: ex.reps,
        restSeconds: ex.restSec,
        durationMinutes: ex.durationMin ?? null,
      })),
    }));

    const created = await fitnessService.createWorkoutPlan({
      name: plan.name,
      description: plan.description || null,
      goal: toBackendGoal(plan.goal),
      level: toBackendLevel(plan.level),
      daysPerWeek: plan.daysPerWeek,
      durationWeeks: plan.durationWeeks,
      instructions: plan.trainerInstructions || null,
      isTemplate: false,
      days,
    });
    const orgId = useAuthStore.getState().organization?.id || plan.gymId;
    const mapped = mapWorkoutPlan(created, orgId);
    const finalPlan: WorkoutPlan = {
      ...mapped,
      workoutDurationMin: plan.workoutDurationMin,
    };
    set((s) => ({
      workoutPlans: [finalPlan, ...s.workoutPlans],
    }));
    return finalPlan;
  },

  updateWorkoutPlan: async (id, patch) => {
    const existing = get().workoutPlans.find((w) => w.id === id);
    const nextGoal = patch.goal ?? existing?.goal ?? "Muscle Gain";
    const nextLevel = patch.level ?? existing?.level ?? "Intermediate";
    const toBackendGoal = (g: WorkoutPlan["goal"]) => {
      const map: Record<string, string> = {
        "Weight Loss": "WEIGHT_LOSS",
        "Fat Loss": "WEIGHT_LOSS",
        "Muscle Gain": "MUSCLE_GAIN",
        Strength: "STRENGTH",
        Endurance: "ENDURANCE",
        "General Fitness": "GENERAL_FITNESS",
        "Body Recomposition": "BODY_RECOMPOSITION",
      };
      return map[g] ?? "MUSCLE_GAIN";
    };

    const nextExercises = patch.exercises ?? existing?.exercises;
    let days: Array<Record<string, unknown>> | undefined;
    if (nextExercises) {
      const dayGroups = new Map<string, WorkoutPlan["exercises"]>();
      for (const ex of nextExercises) {
        const key = ex.day || "Day 1";
        const list = dayGroups.get(key) ?? [];
        list.push(ex);
        dayGroups.set(key, list);
      }
      days = Array.from(dayGroups.entries()).map(([title, list], idx) => ({
        dayNumber: Math.min(7, idx + 1),
        dayOfWeek: (idx + 1) % 7,
        title,
        exercises: list.map((ex) => ({
          exerciseName: ex.exerciseName,
          sets: ex.sets,
          repetitions: ex.reps,
          restSeconds: ex.restSec,
          durationMinutes: ex.durationMin ?? null,
        })),
      }));
    }

    const updated = await fitnessService.updateWorkoutPlan(id, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description || null } : {}),
      ...(patch.goal !== undefined ? { goal: toBackendGoal(nextGoal) } : {}),
      ...(patch.level !== undefined ? { level: nextLevel.toUpperCase() } : {}),
      ...(patch.daysPerWeek !== undefined ? { daysPerWeek: patch.daysPerWeek } : {}),
      ...(patch.durationWeeks !== undefined ? { durationWeeks: patch.durationWeeks } : {}),
      ...(patch.trainerInstructions !== undefined ? { instructions: patch.trainerInstructions || null } : {}),
      createNewVersionSnapshot: false,
      ...(days ? { days } : {}),
    });
    const orgId = useAuthStore.getState().organization?.id || existing?.gymId || "";
    const mapped = mapWorkoutPlan(updated, orgId);
    const finalPlan: WorkoutPlan = {
      ...mapped,
      workoutDurationMin: patch.workoutDurationMin ?? existing?.workoutDurationMin,
    };
    set((s) => ({
      workoutPlans: s.workoutPlans.map((w) => (w.id === id ? finalPlan : w)),
    }));
    return finalPlan;
  },

  deleteWorkoutPlan: async (id) => {
    await fitnessService.deleteWorkoutPlan(id);
    set((s) => ({
      workoutPlans: s.workoutPlans.filter((w) => w.id !== id),
    }));
  },

  duplicateWorkoutPlan: async (id) => {
    const target = get().workoutPlans.find((w) => w.id === id);
    if (!target) return null;
    return get().addWorkoutPlan({
      gymId: target.gymId,
      name: `${target.name} (Copy)`,
      description: target.description,
      goal: target.goal,
      level: target.level,
      daysPerWeek: target.daysPerWeek,
      durationWeeks: target.durationWeeks,
      workoutDurationMin: target.workoutDurationMin,
      trainerInstructions: target.trainerInstructions,
      createdBy: target.createdBy,
      exercises: target.exercises,
    });
  },

  assignWorkoutToMember: async (assignment) => {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    await fitnessService.assignWorkoutPlan(assignment.workoutPlanId, {
      memberId: assignment.memberId,
      ...(assignment.trainerId && uuidRe.test(assignment.trainerId) ? { trainerId: assignment.trainerId } : {}),
      startDate: assignment.startDate,
      endDate: assignment.endDate,
      notes: assignment.personalInstructions || undefined,
    });
    set((s) => ({
      workoutAssignments: [{ ...assignment, id: uid("wasg") }, ...s.workoutAssignments],
      workoutPlans: s.workoutPlans.map((w) =>
        w.id === assignment.workoutPlanId
          ? { ...w, assignedMemberCount: w.assignedMemberCount + 1 }
          : w
      ),
      members: s.members.map((m) =>
        m.id === assignment.memberId
          ? { ...m, workoutPlanId: assignment.workoutPlanId, assignedTrainerId: assignment.trainerId }
          : m
      ),
    }));
  },

  updateWorkoutAssignment: (id, patch) =>
    set((s) => ({
      workoutAssignments: s.workoutAssignments.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    })),

  addDietPlan: async (plan) => {
    const mealsPayload = (plan.meals ?? []).map((m, idx) => ({
      mealName: m.slot,
      mealTiming: m.time || null,
      orderIndex: idx,
      notes: m.notes || null,
      foodItems: [
        {
          foodName: m.foodName || m.items || m.slot,
          portionSize: m.quantity || "1 serving",
          calories: m.calories || 0,
          proteinGrams: m.proteinGrams ?? 0,
          carbsGrams: m.carbsGrams ?? 0,
          fatsGrams: m.fatsGrams ?? 0,
          notes: m.notes || null,
        },
      ],
    }));

    const created = await fitnessService.createDietPlan({
      name: plan.name,
      description: plan.description || null,
      preference: plan.preference,
      goal: plan.goal,
      calories: plan.calories,
      proteinGrams: plan.proteinGrams,
      carbsGrams: plan.carbsGrams,
      fatsGrams: plan.fatsGrams,
      instructions: plan.trainerNotes || null,
      isTemplate: false,
      meals: mealsPayload,
    });
    const orgId = useAuthStore.getState().organization?.id || plan.gymId;
    const mapped = mapDietPlan(created, orgId);
    set((s) => ({
      dietPlans: [mapped, ...s.dietPlans],
    }));
    return mapped;
  },

  updateDietPlan: async (id, patch) => {
    const existing = get().dietPlans.find((d) => d.id === id);
    const mealsPayload = patch.meals
      ? patch.meals.map((m, idx) => ({
          mealName: m.slot,
          mealTiming: m.time || null,
          orderIndex: idx,
          notes: m.notes || null,
          foodItems: [
            {
              foodName: m.foodName || m.items || m.slot,
              portionSize: m.quantity || "1 serving",
              calories: m.calories || 0,
              proteinGrams: m.proteinGrams ?? 0,
              carbsGrams: m.carbsGrams ?? 0,
              fatsGrams: m.fatsGrams ?? 0,
              notes: m.notes || null,
            },
          ],
        }))
      : undefined;

    const updated = await fitnessService.updateDietPlan(id, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description || null } : {}),
      ...(patch.preference !== undefined ? { preference: patch.preference } : {}),
      ...(patch.goal !== undefined ? { goal: patch.goal } : {}),
      ...(patch.calories !== undefined ? { calories: patch.calories } : {}),
      ...(patch.proteinGrams !== undefined ? { proteinGrams: patch.proteinGrams } : {}),
      ...(patch.carbsGrams !== undefined ? { carbsGrams: patch.carbsGrams } : {}),
      ...(patch.fatsGrams !== undefined ? { fatsGrams: patch.fatsGrams } : {}),
      ...(patch.trainerNotes !== undefined ? { instructions: patch.trainerNotes || null } : {}),
      ...(mealsPayload ? { meals: mealsPayload } : {}),
    });
    const orgId = useAuthStore.getState().organization?.id || existing?.gymId || "";
    const mapped = mapDietPlan(updated, orgId);
    set((s) => ({
      dietPlans: s.dietPlans.map((d) => (d.id === id ? mapped : d)),
    }));
    return mapped;
  },

  deleteDietPlan: async (id) => {
    await fitnessService.deleteDietPlan(id);
    set((s) => ({
      dietPlans: s.dietPlans.filter((d) => d.id !== id),
    }));
  },

  duplicateDietPlan: async (id) => {
    const target = get().dietPlans.find((d) => d.id === id);
    if (!target) return null;
    return get().addDietPlan({
      gymId: target.gymId,
      name: `${target.name} (Copy)`,
      description: target.description,
      preference: target.preference,
      goal: target.goal,
      calories: target.calories,
      proteinGrams: target.proteinGrams,
      carbsGrams: target.carbsGrams,
      fatsGrams: target.fatsGrams,
      trainerNotes: target.trainerNotes,
      disclaimer: target.disclaimer,
      meals: target.meals,
    });
  },

  assignFitnessPlanToMember: async (memberId, workoutPlanId, dietPlanId) => {
    if (workoutPlanId) {
      await fitnessService.assignWorkoutPlan(workoutPlanId, { memberId });
    }
    if (dietPlanId) {
      await fitnessService.assignDietPlan(dietPlanId, { memberId });
    }
    set((s) => ({
      members: s.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              workoutPlanId: workoutPlanId ?? m.workoutPlanId,
              dietPlanId: dietPlanId ?? m.dietPlanId,
            }
          : m
      ),
      workoutPlans: workoutPlanId
        ? s.workoutPlans.map((w) =>
            w.id === workoutPlanId ? { ...w, assignedMemberCount: w.assignedMemberCount + 1 } : w
          )
        : s.workoutPlans,
      dietPlans: dietPlanId
        ? s.dietPlans.map((d) =>
            d.id === dietPlanId ? { ...d, assignedMemberCount: d.assignedMemberCount + 1 } : d
          )
        : s.dietPlans,
    }));
  },

  updateMeasurement: (memberId, measurementId, patch) =>
    set((s) => ({
      members: s.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              measurements: m.measurements.map((ms) =>
                ms.id === measurementId ? { ...ms, ...patch } : ms
              ),
            }
          : m
      ),
    })),

  addFitnessAssessment: (assessment) =>
    set((s) => ({
      fitnessAssessments: [{ ...assessment, id: uid("fa") }, ...s.fitnessAssessments],
    })),

  updateFitnessAssessment: (id, patch) =>
    set((s) => ({
      fitnessAssessments: s.fitnessAssessments.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    })),

  addFitnessGoal: (goal) =>
    set((s) => ({
      fitnessGoals: [{ ...goal, id: uid("fg") }, ...s.fitnessGoals],
    })),

  updateFitnessGoal: (id, patch) =>
    set((s) => ({
      fitnessGoals: s.fitnessGoals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    })),

  toggleGoalMilestone: (goalId, milestoneId) =>
    set((s) => ({
      fitnessGoals: s.fitnessGoals.map((g) => {
        if (g.id !== goalId) return g;
        const nextMilestones = g.milestones.map((ms) =>
          ms.id === milestoneId
            ? {
                ...ms,
                achieved: !ms.achieved,
                date: !ms.achieved ? new Date().toISOString().slice(0, 10) : undefined,
              }
            : ms
        );
        const doneCount = nextMilestones.filter((m) => m.achieved).length;
        const pct = nextMilestones.length ? Math.round((doneCount / nextMilestones.length) * 100) : g.progressPct;
        return {
          ...g,
          milestones: nextMilestones,
          progressPct: pct,
          status: pct === 100 ? "Completed" : "Active",
        };
      }),
    })),

  sendAiMessage: async (prompt) => {
    const state = get();
    const userMsg: AIChatMessage = {
      id: uid("ai"),
      role: "user",
      content: prompt,
      timestamp: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
    };
    set((current) => ({ aiChat: [...current.aiChat, userMsg] }));

    const response = await aiService.chat({
      message: prompt,
      branchId: state.activeBranchId === "all" ? undefined : state.activeBranchId,
    });
    const assistantMsg: AIChatMessage = {
      id: response.assistantMessageId,
      role: "assistant",
      content: response.reply,
      timestamp: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      metrics: [{ label: "Model", value: response.model }, { label: "Tokens", value: String(response.usage.totalTokens) }],
    };
    set((current) => ({ aiChat: [...current.aiChat, assistantMsg] }));
  },

  clearAiChat: () => set({ aiChat: INITIAL_AI_CHAT }),

  resolveLeakageItem: (id, status) =>
    set((s) => ({
      leakageItems: s.leakageItems.map((l) => (l.id === id ? { ...l, status } : l)),
    })),

  assignLeakageStaff: (id, staffName) =>
    set((s) => ({
      leakageItems: s.leakageItems.map((l) => (l.id === id ? { ...l, assignedTo: staffName } : l)),
    })),

  updateAiRecommendationStatus: (id, status) =>
    set((s) => ({
      aiRecommendations: s.aiRecommendations.map((r) => (r.id === id ? { ...r, status } : r)),
    })),

  toggleAiAutomationSuggestion: (id) =>
    set((s) => ({
      aiAutomationSuggestions: s.aiAutomationSuggestions.map((a) =>
        a.id === id ? { ...a, enabled: !a.enabled } : a
      ),
    })),

  updateAiAutomationSuggestion: (id, patch) =>
    set((s) => ({
      aiAutomationSuggestions: s.aiAutomationSuggestions.map((a) =>
        a.id === id ? { ...a, ...patch } : a
      ),
    })),

  updateAiSettings: (patch) =>
    set((s) => ({
      aiSettings: { ...s.aiSettings, ...patch },
    })),

  markNotificationRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    })),

  markAllNotificationsRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, read: true })),
    })),

  pushNotification: (n) =>
    set((s) => ({
      notifications: [
        { ...n, id: uid("not"), timestamp: "Just now", read: false },
        ...s.notifications,
      ],
    })),

  updateGymProfile: (gymId, patch) =>
    set((s) => ({
      gyms: s.gyms.map((g) => (g.id === gymId ? { ...g, ...patch } : g)),
    })),

  addUserAccount: (user) =>
    set((s) => ({
      users: [{ ...user, id: uid("usr"), lastActive: "Invited now" }, ...s.users],
    })),

  updateUserAccount: (id, patch) =>
    set((s) => ({
      users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)),
    })),

  updateUserRole: (id, role) =>
    set((s) => ({
      users: s.users.map((u) => (u.id === id ? { ...u, role } : u)),
    })),

  toggleUserActive: (id) =>
    set((s) => ({
      users: s.users.map((u) =>
        u.id === id ? { ...u, status: u.status === "Inactive" ? "Active" : "Inactive" } : u
      ),
    })),

  updateRolePermission: (role, category, field, value) =>
    set((s) => ({
      rolePermissions: {
        ...s.rolePermissions,
        [role]: (s.rolePermissions[role] ?? []).map((row) =>
          row.category === category ? { ...row, [field]: value } : row
        ),
      },
    })),

  toggleIntegration: (id) =>
    set((s) => ({
      integrations: s.integrations.map((i) =>
        i.id === id
          ? { ...i, connected: !i.connected, lastSync: !i.connected ? new Date().toISOString() : undefined }
          : i
      ),
    })),

  updateIntegrationConfig: (id, config, connect) =>
    set((s) => ({
      integrations: s.integrations.map((i) =>
        i.id === id
          ? {
              ...i,
              maskedConfig: config,
              connected: connect !== undefined ? connect : i.connected,
              lastSync: connect || i.connected ? new Date().toISOString() : i.lastSync,
            }
          : i
      ),
    })),

  updateBusinessSettings: (patch) =>
    set((s) => ({
      businessSettings: { ...s.businessSettings, ...patch },
    })),

  logDataExport: (entry) =>
    set((s) => ({
      exportHistory: [
        {
          ...entry,
          id: uid("exh"),
          exportedAt: new Date().toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        ...s.exportHistory,
      ],
    })),

  loginPortalMember: (memberId) => set({ portalMemberId: memberId }),

  logoutPortalMember: () => set({ portalMemberId: null }),

  registerPortalMember: (payload) => {
    const newMember: Member = {
      id: uid("mem"),
      memberCode: `IP-${1400 + get().members.length + 1}`,
      gymId: "gym-1",
      branchId: "br-1",
      fullName: payload.fullName,
      email: payload.email,
      phone: payload.phone,
      gender: "Male",
      dateOfBirth: "1997-05-10",
      city: "Bengaluru",
      emergencyContact: payload.phone,
      goal: payload.goal,
      source: "Walk-in",
      status: "Active",
      currentPlanId: "plan-1",
      currentPlanName: "Monthly Starter (Demo)",
      planStartDate: "2026-12-11",
      planEndDate: "2027-01-10",
      paymentStatus: "Paid",
      assignedTrainerId: "tr-1",
      workoutPlanId: "wp-1",
      dietPlanId: "dp-1",
      joinDate: "2026-12-11",
      lastVisitDate: "2026-12-11",
      visitsThisMonth: 1,
      pendingDue: 0,
      totalPaid: 1000,
      renewalProbability: 85,
      churnRisk: "Low",
      membershipHistory: [],
      measurements: [],
    };
    set((s) => ({
      members: [newMember, ...s.members],
      portalMemberId: newMember.id,
    }));
    return newMember;
  },

  logMemberWorkoutCompletion: (memberId, planName, dayLabel) =>
    set((s) => ({
      memberWorkoutCompletions: [
        {
          id: uid("mwc"),
          memberId,
          planName,
          dayLabel,
          completedAt: new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
        },
        ...s.memberWorkoutCompletions,
      ],
    })),

  submitMemberRenewalRequest: (memberId, planId, planName) =>
    set((s) => ({
      memberRenewalRequests: [
        {
          id: uid("mrr"),
          memberId,
          planId,
          planName,
          requestedAt: "2026-12-11",
          status: "Requested (Pending Staff Review)",
        },
        ...s.memberRenewalRequests,
      ],
    })),

  markMemberNotifRead: (id) =>
    set((s) => ({
      memberNotifItems: s.memberNotifItems.map((n) => (n.id === id ? { ...n, read: true } : n)),
    })),

  markAllMemberNotifsRead: (memberId) =>
    set((s) => ({
      memberNotifItems: s.memberNotifItems.map((n) => (n.memberId === memberId ? { ...n, read: true } : n)),
    })),
}));
