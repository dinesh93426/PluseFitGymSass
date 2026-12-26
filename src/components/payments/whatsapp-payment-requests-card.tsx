"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, MessageSquareText, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate, formatINR } from "@/lib/format";
import { memberPortalService } from "@/services/member-portal.service";
import { useGymStore } from "@/store/useGymStore";

export function WhatsAppPaymentRequestsCard({
  onUpdated,
}: {
  onUpdated?: () => void;
}) {
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);
  const [items, setItems] = useState<
    Array<{
      id: string;
      referenceNo: string;
      amountInr: number;
      planName: string | null;
      status: "PENDING" | "VERIFIED" | "REJECTED" | "CANCELLED";
      requestedAt: string;
      member: { id: string; fullName: string; memberCode: string; phone: string };
      branch: { id: string; name: string; code: string };
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadRequests() {
    setLoading(true);
    try {
      const res = await memberPortalService.listPaymentRequests();
      setItems(res);
    } catch {
      // ignore if user lacks permission
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRequests();
  }, []);

  async function handleVerify(id: string, ref: string) {
    setBusyId(id);
    try {
      await memberPortalService.verifyPaymentRequest(id, {
        method: "UPI",
        referenceId: ref,
        notes: "Manually verified by gym owner after WhatsApp payment confirmation.",
      });
      toast.success(`Payment ${ref} verified & receipt generated.`);
      await Promise.all([loadRequests(), hydrateFromBackend()]);
      onUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to verify payment");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(id: string) {
    setBusyId(id);
    try {
      await memberPortalService.rejectPaymentRequest(id, "Payment not received / cancelled.");
      toast.success("Payment request rejected.");
      await Promise.all([loadRequests(), hydrateFromBackend()]);
      onUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reject request");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="p-5 border-[#E4EAE5] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#202C2B]">
            <MessageSquareText className="h-4 w-4 text-[#075B55]" />
            Member Portal WhatsApp Payment Requests
          </h3>
          <p className="text-xs text-[#84918D]">
            Verify manually received WhatsApp payments here to generate a receipt and update the member&rsquo;s balance.
          </p>
        </div>
        <Button size="sm" variant="outline" disabled={loading} onClick={() => void loadRequests()}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {loading ? (
        <div className="h-16 animate-pulse rounded-lg bg-[#EEF2EA]" />
      ) : items.length === 0 ? (
        <p className="text-xs text-[#84918D]">No WhatsApp payment requests submitted yet.</p>
      ) : (
        <div className="divide-y divide-[#EEF2EA]">
          {items.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#202C2B]">
                    {r.member.fullName} ({r.member.memberCode})
                  </span>
                  <Badge variant="neutral">{r.branch.name}</Badge>
                  <Badge
                    variant={
                      r.status === "VERIFIED"
                        ? "success"
                        : r.status === "REJECTED"
                          ? "danger"
                          : "warning"
                    }
                  >
                    {r.status}
                  </Badge>
                </div>
                <p className="mt-0.5 text-[#84918D]">
                  Ref: <span className="font-mono">{r.referenceNo}</span> · {r.planName || "Membership"} ·{" "}
                  <strong className="text-[#202C2B]">{formatINR(r.amountInr)}</strong> · {formatDate(r.requestedAt)}
                </p>
              </div>
              {r.status === "PENDING" && (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    className="h-8 bg-[#075B55] text-white hover:bg-[#064A45]"
                    disabled={busyId === r.id}
                    onClick={() => void handleVerify(r.id, r.referenceNo)}
                  >
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                    Verify &amp; Record
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={busyId === r.id}
                    onClick={() => void handleReject(r.id)}
                  >
                    <XCircle className="mr-1 h-3.5 w-3.5" />
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
