export interface NavItem {
  label: string;
  href: string;
  iconName: string;
  badge?: string;
}

export interface NavGroup {
  group: string;
  items: NavItem[];
}

export const SIDEBAR_NAV: NavGroup[] = [
  {
    group: "Overview",
    items: [
      { label: "Dashboard", href: "/", iconName: "LayoutDashboard" },
      { label: "Analytics", href: "/analytics", iconName: "BarChart3" },
    ],
  },
  {
    group: "Gym Management",
    items: [
      { label: "Members", href: "/members", iconName: "Users" },
      { label: "Memberships", href: "/memberships", iconName: "CreditCard" },
      { label: "Attendance", href: "/attendance", iconName: "ScanLine" },
      { label: "Classes", href: "/classes", iconName: "CalendarDays" },
      { label: "CSV Data Import", href: "/imports", iconName: "Upload" },
    ],
  },
  {
    group: "Business",
    items: [
      { label: "Leads & CRM", href: "/crm", iconName: "Kanban" },
      { label: "Payments", href: "/payments", iconName: "IndianRupee" },
      { label: "Invoices", href: "/invoices", iconName: "FileText" },
      { label: "Expenses", href: "/expenses", iconName: "Receipt" },
    ],
  },
  {
    group: "Engagement",
    items: [
      { label: "WhatsApp Automation", href: "/whatsapp", iconName: "MessageSquareText", badge: "Live" },
      { label: "Campaigns", href: "/campaigns", iconName: "Megaphone" },
      { label: "Notifications", href: "/notifications", iconName: "Bell" },
    ],
  },
  {
    group: "Team Management",
    items: [
      { label: "Trainers", href: "/trainers", iconName: "Dumbbell" },
      { label: "Staff", href: "/staff", iconName: "UserCog" },
      { label: "Payroll", href: "/payroll", iconName: "Wallet" },
    ],
  },
  {
    group: "Fitness",
    items: [
      { label: "Workout Plans", href: "/fitness/workouts", iconName: "ClipboardList" },
      { label: "Exercise Library", href: "/fitness/exercises", iconName: "Activity" },
      { label: "Diet Plans", href: "/fitness/diets", iconName: "Utensils" },
      { label: "Progress Tracking", href: "/fitness/progress", iconName: "TrendingUp" },
    ],
  },
  {
    group: "AI Intelligence",
    items: [
      { label: "AI Business Assistant", href: "/ai/assistant", iconName: "Sparkles", badge: "AI" },
      { label: "Member Retention", href: "/ai/retention", iconName: "ShieldAlert" },
      { label: "Revenue Forecasting", href: "/ai/forecasting", iconName: "LineChart" },
      { label: "Revenue Leakage", href: "/ai/leakage", iconName: "AlertTriangle" },
    ],
  },
  {
    group: "Settings",
    items: [
      { label: "Gym Onboarding", href: "/onboarding", iconName: "Rocket" },
      { label: "Gym Profile", href: "/settings/profile", iconName: "Building2" },
      { label: "Branch Management", href: "/settings/branches", iconName: "MapPin" },
      { label: "Users & Permissions", href: "/settings/users", iconName: "ShieldCheck" },
      { label: "Integrations", href: "/settings/integrations", iconName: "Plug" },
      { label: "System & Monitoring", href: "/settings/system-status", iconName: "Activity" },
      { label: "Subscription & Billing", href: "/settings/billing", iconName: "Crown" },
      { label: "Support & Help", href: "/support", iconName: "LifeBuoy" },
    ],
  },
];

export const ROUTE_TITLES: Record<string, { title: string; group: string }> = {
  "/": { title: "Dashboard", group: "Overview" },
  "/analytics": { title: "Business Analytics", group: "Overview" },
  "/members": { title: "Members", group: "Gym Management" },
  "/memberships": { title: "Memberships & Plans", group: "Gym Management" },
  "/attendance": { title: "Attendance & Access", group: "Gym Management" },
  "/classes": { title: "Classes & Timetable", group: "Gym Management" },
  "/crm": { title: "Leads & CRM", group: "Business" },
  "/payments": { title: "Payments", group: "Business" },
  "/invoices": { title: "Invoices & GST", group: "Business" },
  "/expenses": { title: "Expenses", group: "Business" },
  "/whatsapp": { title: "WhatsApp Automation", group: "Engagement" },
  "/campaigns": { title: "Campaigns", group: "Engagement" },
  "/notifications": { title: "Notifications", group: "Engagement" },
  "/trainers": { title: "Trainers", group: "Team Management" },
  "/staff": { title: "Staff & Shifts", group: "Team Management" },
  "/payroll": { title: "Payroll", group: "Team Management" },
  "/fitness/workouts": { title: "Workout Plans", group: "Fitness" },
  "/fitness/exercises": { title: "Exercise Library", group: "Fitness" },
  "/fitness/diets": { title: "Diet Plans", group: "Fitness" },
  "/fitness/progress": { title: "Progress Tracking", group: "Fitness" },
  "/ai/assistant": { title: "AI Business Assistant", group: "AI Intelligence" },
  "/ai/retention": { title: "Member Retention AI", group: "AI Intelligence" },
  "/ai/forecasting": { title: "Revenue Forecasting", group: "AI Intelligence" },
  "/ai/leakage": { title: "Revenue Leakage Detection", group: "AI Intelligence" },
  "/settings/profile": { title: "Gym Profile", group: "Settings" },
  "/settings/branches": { title: "Branch Management", group: "Settings" },
  "/settings/users": { title: "Users & Permissions", group: "Settings" },
  "/settings/integrations": { title: "Integrations", group: "Settings" },
  "/settings/system-status": { title: "System & Monitoring", group: "Settings" },
  "/settings/billing": { title: "Subscription & Billing", group: "Settings" },
  "/onboarding": { title: "Gym Onboarding", group: "Settings" },
  "/imports": { title: "CSV Data Import", group: "Gym Management" },
  "/support": { title: "Support & Help", group: "Settings" },
  "/privacy": { title: "Privacy & Data", group: "Legal" },
  "/terms": { title: "Terms of Service", group: "Legal" },
};
