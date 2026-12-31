import { AlertCircle, LoaderCircle } from "lucide-react";

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#075B55]">
          VYQORA control plane
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#202C2B]">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-[#84918D]">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function Panel({
  title,
  description,
  action,
  children,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#E4EAE5] bg-white shadow-[0_8px_24px_rgba(7,91,85,0.04)]">
      {(title || action) && (
        <div className="flex flex-col justify-between gap-3 border-b border-[#E4EAE5] px-5 py-4 sm:flex-row sm:items-center">
          <div>
            {title && <h2 className="text-sm font-semibold text-[#202C2B]">{title}</h2>}
            {description && <p className="mt-1 text-xs text-[#84918D]">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function MetricCard({
  label,
  value,
  note,
  icon,
  tone = "teal",
}: {
  label: string;
  value: string | number;
  note?: string;
  icon: React.ReactNode;
  tone?: "teal" | "mint" | "blue" | "amber";
}) {
  const tones = {
    teal: "bg-[#E8F3EF] text-[#075B55]",
    mint: "bg-emerald-50 text-emerald-700",
    blue: "bg-[#edf4ff] text-[#3563a8]",
    amber: "bg-amber-50 text-amber-700",
  };
  return (
    <div className="rounded-2xl border border-[#E4EAE5] bg-white p-5 shadow-[0_8px_24px_rgba(7,91,85,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#84918D]">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#202C2B]">{value}</p>
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>{icon}</div>
      </div>
      {note && <p className="mt-3 text-[11px] text-[#84918D]">{note}</p>}
    </div>
  );
}

export function StatusBadge({ value }: { value: string | null | undefined }) {
  const key = value?.toUpperCase() ?? "UNKNOWN";
  const tone =
    key === "ACTIVE" || key === "PAID" || key === "HEALTHY" || key === "SENT"
      ? "bg-emerald-50 text-emerald-700"
      : key === "TRIAL" || key === "TRIALING" || key === "GRACE" || key === "LOW"
        ? "bg-amber-50 text-amber-700"
        : key === "SUSPENDED" || key === "EXPIRED" || key === "FAILED" || key === "UNPAID"
          ? "bg-rose-50 text-rose-700"
          : "bg-slate-100 text-slate-600";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${tone}`}>{key.replaceAll("_", " ")}</span>;
}

export function LoadingState({ label = "Loading data…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-[#84918D]">
      <LoaderCircle className="animate-spin text-[#075B55]" size={18} />
      {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <AlertCircle size={18} className="mt-0.5 shrink-0" />
      <div className="flex-1">
        <p className="font-medium">Could not complete the request</p>
        <p className="mt-1 text-xs">{message}</p>
      </div>
      {onRetry && <button className="text-xs font-semibold underline" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="px-5 py-12 text-center text-sm text-[#84918D]">{children}</div>;
}

export function PrimaryButton({
  children,
  disabled,
  onClick,
  type = "button",
}: {
  children: React.ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#075B55] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#064943] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#E4EAE5] bg-white px-4 py-2.5 text-sm font-semibold text-[#202C2B] transition hover:bg-[#F4F5E9]"
    >
      {children}
    </button>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`min-h-11 w-full rounded-xl border border-[#E4EAE5] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#202C2B] outline-none transition placeholder:text-[#84918D]/70 focus:border-[#075B55] focus:ring-4 focus:ring-[#E8F3EF] ${props.className ?? ""}`}
    />
  );
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`min-h-11 rounded-xl border border-[#E4EAE5] bg-white px-3 py-2.5 text-base sm:text-sm text-[#202C2B] outline-none focus:border-[#075B55] focus:ring-4 focus:ring-[#E8F3EF] ${props.className ?? ""}`}
    />
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-[#202C2B]">{label}</span>
      {children}
    </label>
  );
}

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(date);
}

export function formatCurrency(amount: number, currency = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(value: number | null | undefined) {
  return new Intl.NumberFormat("en-IN").format(value ?? 0);
}

export function DataTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
      <table className="w-full min-w-[680px] text-left text-sm">{children}</table>
    </div>
  );
}

export function TableHead({ children }: { children: React.ReactNode }) {
  return <th className="bg-[#F4F5E9]/70 px-3.5 py-3 sm:px-5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#84918D] whitespace-nowrap">{children}</th>;
}

export function TableCell({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`border-t border-[#E4EAE5] px-3.5 py-3 sm:px-5 sm:py-3.5 text-xs text-[#202C2B] ${className}`}>{children}</td>;
}
