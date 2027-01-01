export type UserRole =
  | "Owner"
  | "Gym Owner"
  | "Branch Manager"
  | "Gym Admin"
  | "Front Desk"
  | "Receptionist"
  | "Trainer"
  | "Accountant";

export interface GymOrganization {
  id: string;
  name: string;
  legalName: string;
  gstin: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  city: string;
  state: string;
  tagline: string;
  subscriptionTier: "Starter" | "Growth" | "Enterprise";
  monthlySaasFee: number;
}

export interface Branch {
  id: string;
  gymId: string;
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email?: string;
  managerName: string;
  openingDate?: string;
  capacity: number;
  activeMembers: number;
  monthlyRevenueTarget: number;
  openHours: string;
  status: "Active" | "Inactive" | "Maintenance" | "Launching Soon";
}

export type MemberStatus = "Active" | "Expiring Soon" | "Expired" | "Frozen" | "Suspended";

export interface MembershipRecord {
  id: string;
  planId: string;
  planName: string;
  startDate: string;
  endDate: string;
  amountPaid: number;
  status: "Active" | "Expired" | "Frozen" | "Transferred";
  freezeDaysUsed?: number;
  frozenUntil?: string;
}

export interface BodyMeasurement {
  id: string;
  date: string;
  weightKg: number;
  targetWeightKg?: number;
  heightCm?: number;
  bodyFatPct: number;
  muscleMassKg: number;
  bmi: number;
  chestCm: number;
  waistCm: number;
  hipCm?: number;
  armCm?: number;
  thighCm?: number;
  notes?: string;
}

export interface MemberActivityItem {
  id: string;
  type: "Note" | "Follow-up" | "Communication" | "Payment" | "Attendance" | "Membership";
  title: string;
  description: string;
  actor: string;
  timestamp: string;
}

export interface MemberBiometricStatus {
  photoRegistered: boolean;
  fingerprintRegistered: boolean;
  fingerprintCount: number;
  faceRegistered: boolean;
  consentGiven: boolean;
}

export interface Member {
  id: string;
  memberCode: string;
  gymId: string;
  branchId: string;
  fullName: string;
  avatarUrl?: string;
  biometricStatus?: MemberBiometricStatus;
  email: string;
  phone: string;
  gender: "Male" | "Female" | "Other";
  dateOfBirth: string;
  city: string;
  address?: string;
  emergencyContact: string;
  goal: "Fat Loss" | "Muscle Gain" | "Strength & Conditioning" | "General Fitness" | "Mobility";
  medicalNotes?: string;
  source?: "Walk-in" | "Instagram Ads" | "Referral" | "Google Maps" | "WhatsApp Bot" | "Corporate";
  status: MemberStatus;
  currentPlanId: string;
  currentPlanName: string;
  planStartDate: string;
  planEndDate: string;
  discountInr?: number;
  paymentStatus?: "Paid" | "Partial" | "Pending";
  assignedTrainerId?: string;
  workoutPlanId?: string;
  dietPlanId?: string;
  joinDate: string;
  lastVisitDate: string;
  visitsThisMonth: number;
  pendingDue: number;
  totalPaid: number;
  renewalProbability: number;
  churnRisk: "Low" | "Medium" | "High";
  membershipHistory: MembershipRecord[];
  measurements: BodyMeasurement[];
  activities?: MemberActivityItem[];
  notes?: string;
}

export interface MembershipPlan {
  id: string;
  gymId: string;
  name: string;
  code: string;
  category?: "Standard" | "Transformation" | "Premium" | "Personal Training" | "Couple";
  durationMonths: number;
  durationValue?: number;
  durationUnit?: "days" | "months" | "years";
  priceInr: number;
  originalPriceInr?: number;
  discountInr?: number;
  gstPct: number;
  setupFeeInr: number;
  freezeLimitDays: number;
  maxAttendancePerDay?: number;
  allowedBranchIds?: string[];
  ptSessionsIncluded: number;
  personalTrainingAccess?: boolean;
  groupClassAccess?: boolean;
  lockerAccess?: boolean;
  freezeAvailable?: boolean;
  transferAvailable?: boolean;
  accessScope: "Single Branch" | "All Branches";
  description: string;
  activeSubscribers: number;
  isPopular?: boolean;
  isActive: boolean;
}

export interface FreezeHistoryItem {
  id: string;
  gymId: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  planName: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  previousExpiry: string;
  revisedExpiry: string;
  status: "Active" | "Resumed" | "Completed";
}

export interface TransferHistoryItem {
  id: string;
  gymId: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  planName: string;
  fromBranchId: string;
  toBranchId: string;
  transferDate: string;
  reason: string;
  status: "Completed";
}

export interface AttendanceLog {
  id: string;
  gymId: string;
  branchId: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  planName?: string;
  checkInTime: string;
  checkOutTime?: string;
  method: "QR Scan" | "Fingerprint" | "Face Recognition" | "Biometric Face-ID" | "Manual Desk" | "RFID Card";
  deviceId: string;
  status: "Granted" | "Denied - Expired" | "Denied - Dues";
  overrideUsed?: boolean;
}

export interface AttendanceSettings {
  openTime: string;
  closeTime: string;
  allowedCheckInStart: string;
  allowedCheckInEnd: string;
  preventDuplicateCheckIn: boolean;
  duplicateCooldownHours: number;
  autoCheckoutEnabled: boolean;
  autoCheckoutMinutes: number;
  maxOccupancy: number;
  qrRefreshSeconds: number;
  allowExpiredOverride: boolean;
  notifyOnDeniedScan: boolean;
  notifyOnInactiveDays: number;
}

export interface AccessDevice {
  id: string;
  gymId: string;
  branchId: string;
  name: string;
  model: string;
  type: "QR Turnstile" | "Biometric Face-ID" | "Fingerprint Scanner" | "Edge Face Camera" | "RFID Gate";
  ipAddress: string;
  status: "Online" | "Offline" | "Syncing";
  lastHeartbeat: string;
  todayScans: number;
}

export type GymClassCategory =
  | "Yoga"
  | "Zumba"
  | "HIIT"
  | "CrossFit"
  | "Strength Training"
  | "Spin Cycling"
  | "Pilates"
  | "Boxing"
  | "Functional Training"
  | "Aerobics"
  | "Strength"
  | "Mobility";

export interface GymClass {
  id: string;
  gymId: string;
  branchId: string;
  title: string;
  description?: string;
  imageUrl?: string;
  category: GymClassCategory;
  difficulty?: "Beginner" | "Intermediate" | "Advanced";
  trainerId: string;
  trainerName: string;
  dayOfWeek: "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";
  sessionDate?: string; // YYYY-MM-DD
  startTime: string;
  endTime?: string;
  durationMin: number;
  recurrence?: "One-time" | "Daily" | "Weekly";
  studioRoom: string;
  capacity: number;
  minParticipants?: number;
  waitlistCapacity?: number;
  isPaid?: boolean;
  priceInr?: number;
  membershipEligibleOnly?: boolean;
  includedPlanIds?: string[];
  isActive?: boolean;
  bookedMemberIds: string[];
  waitlistMemberIds: string[];
  attendedMemberIds: string[];
  status: "Scheduled" | "Live" | "Completed" | "Cancelled";
}

export type ClassBookingStatus =
  | "Confirmed"
  | "Pending"
  | "Waitlisted"
  | "Cancelled"
  | "Attended"
  | "No-show";

export interface ClassBooking {
  id: string;
  bookingCode: string;
  gymId: string;
  branchId: string;
  classId: string;
  className: string;
  trainerName: string;
  memberId: string;
  memberName: string;
  sessionDate: string;
  bookingDate: string;
  status: ClassBookingStatus;
  paymentStatus: "Included in Plan" | "Paid" | "Pending" | "Free";
  amountInr: number;
  waitlistPosition?: number;
  attendanceNote?: "On Time" | "Late Arrival" | "Absent" | "No-show";
}

export interface ClassSettings {
  defaultDurationMin: number;
  bookingOpenHoursBefore: number;
  cancellationDeadlineHours: number;
  maxBookingsPerMember: number;
  enableWaitlist: boolean;
  autoPromoteWaitlist: boolean;
  defaultWaitlistCapacity: number;
  noShowPenaltyPolicy: string;
  notifyBookingConfirmDemo: boolean;
  notifyWaitlistPromoteDemo: boolean;
}

export type LeadStage =
  | "New"
  | "Contacted"
  | "Interested"
  | "Trial Scheduled"
  | "Trial Completed"
  | "Negotiation"
  | "Converted"
  | "Lost";

export type LeadSource =
  | "Website"
  | "Walk-in"
  | "Instagram"
  | "Facebook"
  | "Google"
  | "Referral"
  | "WhatsApp"
  | "Advertisement"
  | "Other";

export interface LeadActivityItem {
  id: string;
  title: string;
  description: string;
  actor: string;
  timestamp: string;
}

export interface Lead {
  id: string;
  gymId: string;
  branchId: string;
  fullName: string;
  phone: string;
  email: string;
  age?: number;
  gender?: "Male" | "Female" | "Other";
  location?: string;
  source: LeadSource;
  interestPlan: string;
  fitnessGoal?: string;
  preferredJoiningDate?: string;
  preferredContactMethod?: "Phone Call" | "WhatsApp" | "Email" | "In-person";
  budgetRange?: string;
  estimatedValue: number;
  stage: LeadStage;
  assignedTo: string;
  createdAt: string;
  lastContacted?: string;
  nextFollowUp?: string;
  trialDate?: string;
  notes: string;
  activities?: LeadActivityItem[];
}

export interface LeadFollowUp {
  id: string;
  gymId: string;
  branchId: string;
  leadId: string;
  leadName: string;
  phone: string;
  assignedTo: string;
  scheduledAt: string; // YYYY-MM-DD HH:mm
  type: "Phone Call" | "WhatsApp" | "SMS" | "In-person Visit" | "Email";
  status: "Pending" | "Completed" | "Overdue";
  notes: string;
}

export interface TrialBooking {
  id: string;
  gymId: string;
  branchId: string;
  leadId: string;
  leadName: string;
  phone: string;
  trialDate: string; // YYYY-MM-DD
  trialTime: string;
  trainerId: string;
  trainerName: string;
  workoutCategory: "Strength" | "HIIT" | "Yoga & Mobility" | "Fat Loss Assessment" | "Boxing";
  isPaid: boolean;
  feeInr: number;
  status: "Scheduled" | "Confirmed" | "Completed" | "Cancelled" | "No-show";
  notes: string;
  feedback?: string;
}

export interface CrmSettings {
  autoAssignRoundRobin: boolean;
  duplicateCheckPhone: boolean;
  duplicateCheckEmail: boolean;
  followUpReminderHours: number;
  defaultTrialDurationMin: number;
  allowPaidTrials: boolean;
  defaultTrialFeeInr: number;
  enabledSources: LeadSource[];
  enabledStatuses: LeadStage[];
}

export interface PaymentTransaction {
  id: string;
  receiptNo: string;
  gymId: string;
  branchId: string;
  memberId: string;
  memberName: string;
  planName: string;
  subtotal?: number;
  discountAmount?: number;
  taxPct?: number;
  amount: number;
  amountPaid?: number;
  gstAmount: number;
  method: "UPI" | "Razorpay" | "Credit/Debit Card" | "Cash" | "Bank Transfer";
  status: "Paid" | "Partially Paid" | "Pending" | "Overdue" | "Refunded";
  date: string;
  dueDate?: string;
  referenceId: string;
  notes?: string;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  gymId: string;
  branchId: string;
  memberId: string;
  memberName: string;
  memberPhone: string;
  planName: string;
  subtotal: number;
  discount?: number;
  cgst: number;
  sgst: number;
  igst?: number;
  total: number;
  amountPaid?: number;
  balanceDue?: number;
  paymentMethod?: string;
  issueDate: string;
  dueDate: string;
  status: "Paid" | "Partially Paid" | "Pending" | "Overdue";
  gstin: string;
}

export interface RefundRecord {
  id: string;
  transactionId: string;
  receiptNo: string;
  gymId: string;
  branchId: string;
  memberId: string;
  memberName: string;
  originalAmount: number;
  refundAmount: number;
  reason: string;
  refundDate: string;
  status: "Simulated - Completed" | "Simulated - Processing";
}

export type ExpenseCategory =
  | "Rent"
  | "Electricity"
  | "Water"
  | "Equipment"
  | "Staff Salary"
  | "Marketing"
  | "Maintenance"
  | "Internet"
  | "Cleaning"
  | "Other"
  | "Equipment EMI"
  | "Utilities"
  | "Housekeeping"
  | "Software";

export interface Expense {
  id: string;
  gymId: string;
  branchId: string;
  title: string;
  category: ExpenseCategory;
  vendor: string;
  amount: number;
  date: string;
  paymentMode: "Bank Transfer" | "UPI" | "Corporate Card" | "Cash";
  status: "Paid" | "Scheduled";
  notes?: string;
  receiptFileName?: string;
}

export type CommunicationChannel = "WhatsApp" | "SMS" | "Email";

export type TemplateCategory =
  | "Membership Renewal Reminder"
  | "Payment Due Reminder"
  | "Welcome Message"
  | "Birthday Wishes"
  | "Trial Booking Confirmation"
  | "Lead Follow-up"
  | "Payment Confirmation"
  | "Membership Expired"
  | "Inactive Member Reminder"
  | "Promotional Offers";

export interface WhatsAppAutomation {
  id: string;
  gymId: string;
  name: string;
  triggerType:
    | "Renewal Reminder"
    | "Birthday Wish"
    | "Lead Follow-up"
    | "Missed Workout"
    | "Payment Due"
    | "Welcome Message"
    | "Membership Expired"
    | "Trial Confirmation"
    | "Trial Reminder"
    | "Payment Confirmation";
  timingRule: string;
  delayConfig?: string;
  conditionLabel?: string;
  targetAudience?: string;
  channel?: CommunicationChannel;
  templateName: string;
  isActive: boolean;
  sentCount: number;
  readRatePct: number;
  conversionRatePct: number;
  lastTriggeredAt?: string;
  description?: string;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  category: "Utility" | "Marketing" | "Authentication";
  templateCategory?: TemplateCategory;
  channel?: CommunicationChannel;
  language: string;
  headerType?: string | null;
  body: string;
  status: "Approved" | "Pending Review";
  isActive?: boolean;
  variables: string[];
  updatedAt?: string;
}

export interface WhatsAppCampaign {
  id: string;
  gymId: string;
  branchId?: string;
  name: string;
  description?: string;
  segment: string;
  segmentId?: string;
  channel?: CommunicationChannel;
  templateName: string;
  scheduledDate: string;
  scheduledTime?: string;
  audienceSize: number;
  sent: number;
  delivered: number;
  read: number;
  failedCount?: number;
  replied: number;
  revenueGenerated: number;
  leadsConverted?: number;
  renewalsInfluenced?: number;
  status: "Draft" | "Scheduled" | "Running" | "Completed" | "Paused" | "Failed";
}

export interface WhatsAppMessageLog {
  id: string;
  gymId: string;
  branchId?: string;
  recipientName: string;
  phone: string;
  channel?: CommunicationChannel;
  automationName: string;
  templateName?: string;
  messagePreview: string;
  timestamp: string;
  status: "Read" | "Delivered" | "Sent" | "Failed";
  relatedEntityType?: "Member" | "Lead";
  relatedEntityId?: string;
  timeline?: { status: string; timestamp: string; note: string }[];
}

export interface AudienceSegmentFilters {
  entityScope: "Members" | "Leads" | "Both";
  membershipStatus?: string;
  membershipPlanId?: string;
  lastAttendanceDays?: string;
  paymentStatus?: string;
  joinedAfter?: string;
  ageGroup?: string;
  trainerName?: string;
  branchId?: string;
  leadSource?: string;
}

export interface AudienceSegment {
  id: string;
  gymId: string;
  name: string;
  description: string;
  filters: AudienceSegmentFilters;
  estimatedCount: number;
  createdAt: string;
}

export interface OptOutContact {
  id: string;
  gymId: string;
  name: string;
  phone: string;
  email?: string;
  channels: CommunicationChannel[];
  reason: string;
  optedOutAt: string;
  entityType: "Member" | "Lead";
}

export interface CommunicationSettings {
  businessProfileName: string;
  whatsappPhoneNumber: string;
  whatsappDisplayName: string;
  whatsappQualityRating: "High" | "Medium";
  whatsappMessagingTier: string;
  monthlyQuota: number;
  monthlyUsed: number;
  smsSenderId: string;
  smsDltEntityId: string;
  smsEnabledDemo: boolean;
  emailFromName: string;
  emailFromAddress: string;
  emailEnabledDemo: boolean;
  defaultTemplates: Record<string, string>;
  notifyOnFailedDelivery: boolean;
  notifyOnCampaignComplete: boolean;
  dailyAutomationLimitPerMember: number;
  quietHoursStart: string;
  quietHoursEnd: string;
  requireExplicitOptIn: boolean;
  autoExcludeOptOuts: boolean;
}

export type TrainerSpecialization =
  | "Weight Training"
  | "Strength & Conditioning"
  | "Weight Loss"
  | "Yoga"
  | "CrossFit"
  | "Cardio"
  | "Functional Training"
  | "Personal Training";

export interface Trainer {
  id: string;
  gymId: string;
  branchId: string;
  employeeCode?: string;
  name: string;
  avatarUrl?: string;
  phone: string;
  email: string;
  dateOfBirth?: string;
  gender?: "Male" | "Female" | "Other";
  address?: string;
  emergencyContact?: string;
  joiningDate?: string;
  employmentType?: "Full-time" | "Part-time" | "Contract";
  reportingManager?: string;
  specialty: string;
  specializations?: TrainerSpecialization[];
  experienceYears: number;
  certifications: string[];
  activeClients: number;
  maxClients: number;
  rating: number;
  monthlySessionsCompleted: number;
  commissionPct: number;
  paidCommissionInr?: number;
  sessionFeeInr?: number;
  baseSalary: number;
  paymentFrequency?: "Monthly" | "Bi-Weekly";
  maskedBankAccount?: string;
  status: "Active" | "On Leave" | "Inactive";
}

export interface StaffMember {
  id: string;
  gymId: string;
  branchId: string;
  employeeCode?: string;
  name: string;
  avatarUrl?: string;
  role: "Branch Manager" | "Front Desk Executive" | "Sales Consultant" | "Housekeeping Lead" | "Nutritionist";
  department?: "Operations" | "Front Desk" | "Sales & CRM" | "Nutrition" | "Housekeeping" | "Training";
  employmentType?: "Full-time" | "Part-time" | "Contract";
  reportingManager?: string;
  employmentStatus?: "Active" | "Inactive";
  dateOfBirth?: string;
  gender?: "Male" | "Female" | "Other";
  address?: string;
  emergencyContact?: string;
  phone: string;
  email: string;
  shift: "Morning (6 AM - 2 PM)" | "Evening (2 PM - 10 PM)" | "General (9 AM - 6 PM)";
  baseSalary: number;
  allowances?: number;
  paymentFrequency?: "Monthly" | "Bi-Weekly";
  maskedBankAccount?: string;
  commissionEligible?: boolean;
  salaryNotes?: string;
  attendanceToday: "Checked In" | "Off Shift" | "Absent" | "On Leave";
  checkInTime?: string;
  checkOutTime?: string;
  joinDate: string;
}

export interface TrainerSession {
  id: string;
  gymId: string;
  branchId: string;
  trainerId: string;
  trainerName: string;
  memberId: string;
  memberName: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm 24h
  durationMin: number;
  sessionType: TrainerSpecialization;
  status: "Scheduled" | "Completed" | "Cancelled";
  notes?: string;
}

export interface StaffAttendanceRecord {
  id: string;
  gymId: string;
  branchId: string;
  staffId: string;
  staffName: string;
  role: string;
  date: string; // YYYY-MM-DD
  checkInTime?: string; // e.g. "08:55 AM"
  checkOutTime?: string;
  workingHours: string;
  isLate: boolean;
  status: "Present" | "Late" | "Absent" | "Half Day" | "On Leave";
  notes?: string;
}

export interface PayrollEntry {
  id: string;
  gymId: string;
  branchId: string;
  employeeId?: string;
  employeeName: string;
  employeeType: "Trainer" | "Staff";
  month: string;
  baseSalary: number;
  allowances?: number;
  ptCommission: number;
  bonus: number;
  deductions: number;
  netPay: number;
  paymentDate?: string;
  status: "Processed" | "Pending" | "On Hold";
  paidDate?: string;
}

export type ExerciseCategory =
  | "Chest"
  | "Back"
  | "Shoulders"
  | "Arms"
  | "Legs"
  | "Abs"
  | "Cardio"
  | "Full Body"
  | "Functional Training";

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: "Chest" | "Back" | "Legs" | "Shoulders" | "Arms" | "Core" | "Cardio" | "Abs" | "Full Body" | "Functional Training";
  category?: string;
  targetMuscle?: string;
  equipment: "Barbell" | "Dumbbell" | "Cable" | "Machine" | "Bodyweight" | "Kettlebell" | "Cardio Machine";
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  defaultSetsReps: string;
  durationLabel?: string;
  coachingCue: string;
  safetyNotes?: string;
  isFavorite?: boolean;
}

export interface WorkoutPlan {
  id: string;
  gymId: string;
  name: string;
  description?: string;
  goal: "Fat Loss" | "Weight Loss" | "Muscle Gain" | "Strength" | "Endurance" | "General Fitness" | "Body Recomposition";
  level: "Beginner" | "Intermediate" | "Advanced";
  daysPerWeek: number;
  durationWeeks: number;
  workoutDurationMin?: number;
  trainerInstructions?: string;
  assignedMemberCount: number;
  createdBy: string;
  exercises: {
    day: string;
    exerciseName: string;
    sets: number;
    reps: string;
    restSec: number;
    durationMin?: number;
  }[];
}

export interface WorkoutAssignment {
  id: string;
  gymId: string;
  memberId: string;
  memberName: string;
  workoutPlanId: string;
  workoutPlanName: string;
  trainerId: string;
  trainerName: string;
  startDate: string;
  endDate: string;
  frequencyPerWeek: number;
  completionPct: number;
  status: "Active" | "Completed" | "Paused" | "Cancelled";
  personalInstructions?: string;
}

export interface DietMealItem {
  slot: "Breakfast" | "Mid-morning snack" | "Lunch" | "Evening snack" | "Dinner" | "Pre-Workout" | "Post-Workout";
  time: string;
  foodName?: string;
  quantity?: string;
  items: string;
  calories: number;
  proteinGrams?: number;
  carbsGrams?: number;
  fatsGrams?: number;
  notes?: string;
}

export interface DietPlan {
  id: string;
  gymId: string;
  name: string;
  description?: string;
  preference: "Vegetarian" | "Non-Vegetarian" | "Eggetarian" | "Vegan";
  goal: "Fat Loss" | "Weight Loss" | "Muscle Gain" | "Maintenance" | "Body Recomposition";
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  trainerNotes?: string;
  disclaimer?: string;
  assignedMemberCount: number;
  meals: DietMealItem[];
}

export interface FitnessAssessment {
  id: string;
  gymId: string;
  memberId: string;
  memberName: string;
  trainerId: string;
  trainerName: string;
  date: string;
  nextAssessmentDate?: string;
  fitnessGoal: string;
  fitnessLevel: "Beginner" | "Intermediate" | "Advanced";
  weightKg: number;
  bodyFatPct: number;
  waistCm: number;
  strengthScore: string;
  cardioEndurance: string;
  flexibility: string;
  mobility: string;
  observations: string;
  recommendedWorkoutPlanId?: string;
  recommendedWorkoutPlanName?: string;
}

export interface FitnessGoalItem {
  id: string;
  gymId: string;
  memberId: string;
  memberName: string;
  title: string;
  category: "Weight Loss" | "Muscle Gain" | "Sessions" | "Strength" | "Endurance";
  targetValue: string;
  currentValue: string;
  progressPct: number;
  targetDate: string;
  status: "Active" | "Completed";
  milestones: { id: string; title: string; achieved: boolean; date?: string }[];
}

export interface AppNotification {
  id: string;
  title: string;
  description: string;
  category: "Payment" | "Renewal" | "AI Alert" | "Lead" | "System";
  timestamp: string;
  read: boolean;
  href?: string;
}

export interface RevenueLeakageItem {
  id: string;
  gymId: string;
  branchId: string;
  type:
    | "Unpaid Check-in"
    | "Unbilled PT Session"
    | "Excess Discount"
    | "Expired Freeze"
    | "Unpaid Invoice"
    | "Missing Payment Record"
    | "Unusual Refund Activity"
    | "Uncollected Dues";
  memberName: string;
  memberId: string;
  estimatedLossInr: number;
  severity: "High" | "Medium" | "Low";
  detectedAt: string;
  description: string;
  recommendedAction: string;
  assignedTo?: string;
  status: "Open" | "Recovered" | "Dismissed";
}

export interface GymUserAccount {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  branchScope: string;
  assignedBranchId?: string;
  lastActive: string;
  status: "Active" | "Invited" | "Inactive";
}

export type IntegrationCategory =
  | "Messaging"
  | "Payments"
  | "Hardware"
  | "Accounting"
  | "Analytics"
  | "Storage";

export interface IntegrationItem {
  id: string;
  name: string;
  category: IntegrationCategory;
  provider: string;
  description: string;
  connected: boolean;
  lastSync?: string;
  maskedConfig?: Record<string, string>;
}

export type InventoryCategory =
  | "Supplements"
  | "Merchandise"
  | "Accessories"
  | "Towels"
  | "Cleaning Supplies"
  | "Equipment"
  | "Other";

export interface InventoryItem {
  id: string;
  gymId: string;
  branchId: string;
  name: string;
  sku: string;
  category: InventoryCategory;
  quantity: number;
  reorderLevel: number;
  purchasePrice: number;
  sellingPrice: number;
  supplier: string;
  status: "In Stock" | "Low Stock" | "Out of Stock";
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  itemId: string;
  itemName: string;
  branchId: string;
  type: "Purchase" | "Sale" | "Adjustment";
  quantityChange: number;
  unitPrice: number;
  totalValue: number;
  date: string;
  note: string;
}

export type EquipmentCondition =
  | "Excellent"
  | "Good"
  | "Needs Maintenance"
  | "Under Repair"
  | "Retired";

export interface EquipmentItem {
  id: string;
  gymId: string;
  branchId: string;
  name: string;
  category: "Cardio" | "Strength" | "Free Weights" | "Functional" | "Recovery" | "Facility";
  serialNumber: string;
  purchaseDate: string;
  purchasePrice: number;
  condition: EquipmentCondition;
  lastMaintenanceDate: string;
  nextMaintenanceDate: string;
  assignedStaff?: string;
  notes?: string;
}

export interface MaintenanceRecord {
  id: string;
  equipmentId: string;
  equipmentName: string;
  branchId: string;
  serviceDate: string;
  technician: string;
  costInr: number;
  summary: string;
  status: "Completed" | "Scheduled";
}

export type PermissionCategory =
  | "Dashboard"
  | "Members"
  | "Memberships"
  | "Payments"
  | "Attendance"
  | "CRM"
  | "WhatsApp"
  | "Staff"
  | "Fitness"
  | "Classes"
  | "Analytics"
  | "Expenses"
  | "Inventory"
  | "Settings";

export interface RolePermissionMatrixRow {
  category: PermissionCategory;
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
}

export interface ExtendedBusinessSettings {
  currency: "INR (₹)";
  timezone: "Asia/Kolkata (IST)" | "UTC";
  dateFormat: "DD/MM/YYYY" | "YYYY-MM-DD";
  financialYear: "April – March" | "January – December";
  gstEnabled: boolean;
  gstRatePct: number;
  invoicePrefix: string;
  nextInvoiceSequence: number;
  openingHoursWeekday: string;
  openingHoursWeekend: string;
  holidayDates: string;
  allowMembershipFreeze: boolean;
  maxFreezeDaysPerYear: number;
  autoRenewalReminderDays: number;
  graceCheckInDays: number;
  notifyEmail: boolean;
  notifyWhatsApp: boolean;
  notifySms: boolean;
  notifyInApp: boolean;
  twoFactorEnabled: boolean;
  sessionTimeoutMins: number;
  billingCycle: "Monthly" | "Annual";
}

export interface ExportHistoryItem {
  id: string;
  category: string;
  format: "CSV" | "JSON" | "Print Summary";
  branchScope: string;
  dateRangeLabel: string;
  recordCount: number;
  exportedAt: string;
}

export interface AIChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  metrics?: { label: string; value: string }[];
}

export type AiRecommendationCategory =
  | "Revenue Growth"
  | "Member Retention"
  | "Lead Conversion"
  | "Attendance Improvement"
  | "Staff Optimization"
  | "Financial Alerts";

export interface AiRecommendation {
  id: string;
  gymId: string;
  category: AiRecommendationCategory;
  title: string;
  targetAudience: string;
  explanation: string;
  supportingData: string;
  priority: "High" | "Medium" | "Low";
  estimatedImpact: string;
  recommendedAction: string;
  status: "Pending" | "In Progress" | "Completed" | "Dismissed";
}

export interface AiAutomationSuggestion {
  id: string;
  title: string;
  description: string;
  triggerCondition: string;
  recommendedTemplate: string;
  estimatedImpact: string;
  enabled: boolean;
  savedAsDraft: boolean;
}

export interface AiSettings {
  assistantTone: "Executive" | "Analytical" | "Concise";
  businessContextNote: string;
  includeFinancialData: boolean;
  includeAttendanceData: boolean;
  includeCrmLeadsData: boolean;
  insightFrequency: "Real-time Demo" | "Daily Morning Brief" | "Weekly Digest";
  notifyHighRiskChurn: boolean;
  notifyLeakageAlerts: boolean;
  churnInactivityThresholdDays: number;
  forecastConfidenceMode: "Expected" | "Conservative" | "Best-case";
}
