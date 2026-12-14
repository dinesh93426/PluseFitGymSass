import Link from "next/link";
import { WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F8F6] p-5">
      <section className="w-full max-w-md rounded-2xl border border-[#D5E4E0] bg-white p-7 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E8F7F4] text-[#075C59]">
          <WifiOff aria-hidden="true" className="h-7 w-7" />
        </div>
        <h1 className="mt-5 text-xl font-bold text-[#173F40]">You&apos;re offline</h1>
        <p className="mt-2 text-sm leading-6 text-[#647779]">
          FitBoat Admin needs an internet connection to load platform data or save changes.
          Nothing is queued while offline.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#087C78] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#075C59]"
        >
          Reconnect and retry
        </Link>
        <p className="mt-4 text-xs text-[#718587]">
          Your admin session continues to use the existing secure authentication flow.
        </p>
      </section>
    </main>
  );
}
