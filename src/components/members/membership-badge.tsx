import { MemberStatus } from "@/types/gym";
import { cn } from "@/lib/utils";

const STYLES: Record<MemberStatus, { bg: string; dot: string }> = {
  Active: { bg: "border-[#A8D5C8] bg-[#E8F3EF] text-[#27845C]", dot: "bg-[#27845C]" },
  "Expiring Soon": { bg: "border-[#F2D77A] bg-[#FAF3D4] text-[#B45309]", dot: "bg-[#D4A72C]" },
  Expired: { bg: "border-[#D96C6C] bg-[#F9EBEB] text-[#D96C6C]", dot: "bg-[#D96C6C]" },
  Frozen: { bg: "border-[#CFE0EC] bg-[#EBF3F8] text-[#4D7FA4]", dot: "bg-[#6D9FC4]" },
  Suspended: { bg: "border-[#E4EAE5] bg-[#EEF2EA] text-[#202C2B]", dot: "bg-[#84918D]" },
};

export function MembershipBadge({
  status,
  className,
}: {
  status: MemberStatus;
  className?: string;
}) {
  const style = STYLES[status] ?? STYLES.Suspended;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        style.bg,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
      {status}
    </span>
  );
}
