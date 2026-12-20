export function VyqoraLogoMark({
  className = "h-9 w-9",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 96 96"
      role="img"
      aria-label="VYQORA logo"
      className={className}
    >
      <rect width="96" height="96" rx="24" fill="#14161A" />
      <rect x="28" y="45" width="40" height="6" rx="3" fill="#F6F4EF" />
      <rect x="21" y="30" width="9" height="36" rx="3.5" fill="#12A05C" />
      <rect x="66" y="30" width="9" height="36" rx="3.5" fill="#12A05C" />
      <rect x="12" y="37" width="7" height="22" rx="3" fill="#F6F4EF" />
      <rect x="77" y="37" width="7" height="22" rx="3" fill="#F6F4EF" />
      <rect x="30" y="76" width="8" height="4" rx="2" fill="#F6F4EF" opacity="0.45" />
      <rect x="44" y="76" width="8" height="4" rx="2" fill="#F6F4EF" opacity="0.45" />
      <rect x="58" y="76" width="8" height="4" rx="2" fill="#12A05C" />
    </svg>
  );
}

export function VyqoraWordmark({
  variant = "dark",
  className = "",
}: {
  variant?: "dark" | "light";
  className?: string;
}) {
  const vyColor = variant === "light" ? "text-white" : "text-[#14161A]";
  return (
    <span className={`font-bold tracking-tight ${className}`}>
      <span className={vyColor}>VY</span>
      <span className="text-[#12A05C]">QORA</span>
    </span>
  );
}
