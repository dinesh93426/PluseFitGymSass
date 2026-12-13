import { DataImportEntityType } from "@prisma/client";

export interface ImportFieldDef {
  key: string;
  label: string;
  required: boolean;
  example: string;
}

export const IMPORT_ENTITY_SCHEMAS: Record<
  DataImportEntityType,
  {
    title: string;
    description: string;
    fields: ImportFieldDef[];
  }
> = {
  MEMBERS: {
    title: "Members",
    description: "Import gym members with contact details, gender, DOB, and emergency contact.",
    fields: [
      { key: "fullName", label: "Full Name", required: true, example: "Aarav Sharma" },
      { key: "phone", label: "Phone", required: true, example: "9876543210" },
      { key: "email", label: "Email", required: false, example: "aarav@example.com" },
      { key: "gender", label: "Gender (MALE/FEMALE/OTHER)", required: false, example: "MALE" },
      { key: "dateOfBirth", label: "Date of Birth (YYYY-MM-DD)", required: false, example: "1995-06-15" },
      { key: "address", label: "Address", required: false, example: "12 MG Road, Bengaluru" },
      { key: "emergencyContactName", label: "Emergency Contact Name", required: false, example: "Priya Sharma" },
      { key: "emergencyContactPhone", label: "Emergency Contact Phone", required: false, example: "9876500001" },
      { key: "joinDate", label: "Join Date (YYYY-MM-DD)", required: false, example: "2026-01-10" },
      { key: "status", label: "Status (ACTIVE/EXPIRED/FROZEN)", required: false, example: "ACTIVE" },
    ],
  },
  MEMBERSHIP_PLANS: {
    title: "Membership Plans",
    description: "Import membership plans with duration, pricing, and GST rate.",
    fields: [
      { key: "name", label: "Plan Name", required: true, example: "Pro Annual" },
      { key: "durationValue", label: "Duration Value", required: true, example: "12" },
      { key: "durationUnit", label: "Duration Unit (DAYS/MONTHS/YEARS)", required: true, example: "MONTHS" },
      { key: "priceInr", label: "Price (INR)", required: true, example: "18000" },
      { key: "taxRatePct", label: "GST %", required: false, example: "18" },
      { key: "category", label: "Category", required: false, example: "Strength & Cardio" },
      { key: "description", label: "Description", required: false, example: "Full gym access + group classes" },
    ],
  },
  ACTIVE_MEMBERSHIPS: {
    title: "Active Memberships",
    description: "Assign active memberships by matching member phone/email and plan name.",
    fields: [
      { key: "memberPhone", label: "Member Phone", required: true, example: "9876543210" },
      { key: "planName", label: "Plan Name", required: true, example: "Pro Annual" },
      { key: "startDate", label: "Start Date (YYYY-MM-DD)", required: true, example: "2026-01-10" },
      { key: "endDate", label: "End Date (YYYY-MM-DD)", required: true, example: "2027-01-09" },
      { key: "finalAmountInr", label: "Final Amount (INR)", required: false, example: "18000" },
      { key: "status", label: "Status (ACTIVE/FROZEN/EXPIRED)", required: false, example: "ACTIVE" },
    ],
  },
  PAYMENT_HISTORY: {
    title: "Payment History",
    description: "Import historical payments linked to members by phone.",
    fields: [
      { key: "memberPhone", label: "Member Phone", required: true, example: "9876543210" },
      { key: "amountInr", label: "Amount (INR)", required: true, example: "5000" },
      { key: "method", label: "Method (CASH/UPI/CARD/BANK_TRANSFER)", required: true, example: "UPI" },
      { key: "paidAt", label: "Paid Date (YYYY-MM-DD)", required: true, example: "2026-01-10" },
      { key: "referenceId", label: "Reference / UTR", required: false, example: "UTR123456" },
      { key: "notes", label: "Notes", required: false, example: "Migrated from Excel" },
    ],
  },
  OUTSTANDING_BALANCES: {
    title: "Outstanding Balances",
    description: "Import pending member dues as open invoices for accurate collection tracking.",
    fields: [
      { key: "memberPhone", label: "Member Phone", required: true, example: "9876543210" },
      { key: "balanceDueInr", label: "Balance Due (INR)", required: true, example: "2500" },
      { key: "dueDate", label: "Due Date (YYYY-MM-DD)", required: false, example: "2026-12-31" },
      { key: "description", label: "Description", required: false, example: "Opening balance due" },
    ],
  },
  LEADS: {
    title: "Leads",
    description: "Import prospective leads and inquiries into the CRM pipeline.",
    fields: [
      { key: "fullName", label: "Full Name", required: true, example: "Rohan Verma" },
      { key: "phone", label: "Phone", required: true, example: "9811122233" },
      { key: "email", label: "Email", required: false, example: "rohan@example.com" },
      { key: "source", label: "Source (WALK_IN/INSTAGRAM/REFERRAL/GOOGLE/OTHER)", required: false, example: "INSTAGRAM" },
      { key: "stage", label: "Stage (NEW/CONTACTED/TRIAL_BOOKED/FOLLOW_UP)", required: false, example: "NEW" },
      { key: "notes", label: "Notes", required: false, example: "Interested in evening batch" },
    ],
  },
  STAFF: {
    title: "Staff & Trainers",
    description: "Import staff members and trainers with role and salary details.",
    fields: [
      { key: "fullName", label: "Full Name", required: true, example: "Vikram Nair" },
      { key: "phone", label: "Phone", required: true, example: "9822233344" },
      { key: "email", label: "Email", required: false, example: "vikram@fitboat.in" },
      { key: "roleType", label: "Role Type (TRAINER/RECEPTIONIST/MANAGER/CLEANER/STAFF)", required: true, example: "TRAINER" },
      { key: "specialization", label: "Specialization (for trainers)", required: false, example: "Strength & Conditioning" },
      { key: "monthlySalaryInr", label: "Monthly Salary (INR)", required: false, example: "35000" },
    ],
  },
};

export function generateCsvTemplate(entityType: DataImportEntityType): string {
  const schema = IMPORT_ENTITY_SCHEMAS[entityType];
  const headers = schema.fields.map((f) => f.key);
  const exampleRow = schema.fields.map((f) => {
    const val = f.example;
    return /[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
  });
  return `${headers.join(",")}\n${exampleRow.join(",")}\n`;
}
