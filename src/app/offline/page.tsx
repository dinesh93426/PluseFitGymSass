import Link from "next/link";
import { WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F5E9] p-5">
      <section className="w-full max-w-md rounded-2xl border border-[#D6E1DA] bg-white p-7 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E8F3EF] text-[#075B55]">
          <WifiOff aria-hidden="true" className="h-7 w-7" />
        </div>
        <h1 className="mt-5 text-xl font-bold text-[#202C2B]">You&apos;re offline</h1>
        <p className="mt-2 text-sm leading-6 text-[#65736F]">
          FitBoat needs an internet connection to load live gym data or save changes. Nothing is
          queued while offline.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#075B55] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#064943]"
        >
          Reconnect and retry
        </Link>
        <p className="mt-4 text-xs text-[#84918D]">
          Your sign-in remains protected by the existing secure session.
        </p>
      </section>
    </main>
  );
}
