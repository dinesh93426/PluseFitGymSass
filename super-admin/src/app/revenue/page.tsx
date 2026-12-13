"use client";

import { AlertTriangle, CreditCard, IndianRupee, TrendingUp } from "lucide-react";
import { useAdminResource } from "@/hooks/use-admin-resource";
import {
  EmptyState,
  ErrorState,
  MetricCard,
  PageHeader,
  Panel,
  formatCurrency,
  formatNumber,
} from "@/components/admin-ui";

interface RevenueData {
  mrrInr: number;
  arrInr: number;
  activeSubscriptions: number;
  paidInvoices: number;
  failedPayments: number;
  collectedPaise: number;
  monthlyCollections: Array<{ month: string; totalPaise: number; invoices: number }>;
}

export default function RevenuePage() {
  const { data, loading, error, reload } = useAdminResource<RevenueData>("/admin/revenue");

  return (
    <>
      <PageHeader title="Revenue" description="Subscription run-rate is estimated from active plan prices; collected revenue is from verified paid SaaS invoices." />
      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      {loading || !data ? <div className="py-10 text-sm text-[#718587]">Loading revenue metrics…</div> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Monthly recurring revenue" value={formatCurrency(data.mrrInr)} note="Estimated from active and grace subscriptions" icon={<TrendingUp size={19} />} />
            <MetricCard label="Annual recurring revenue" value={formatCurrency(data.arrInr)} note="Annualized MRR run rate" icon={<IndianRupee size={19} />} tone="mint" />
            <MetricCard label="Collected (12 months)" value={formatCurrency(data.collectedPaise / 100)} note={`${formatNumber(data.paidInvoices)} verified paid invoices`} icon={<CreditCard size={19} />} tone="blue" />
            <MetricCard label="Failed payments (12 months)" value={formatNumber(data.failedPayments)} note={`${formatNumber(data.activeSubscriptions)} active or grace subscriptions`} icon={<AlertTriangle size={19} />} tone="amber" />
          </div>
          <Panel title="Collected SaaS payments" description="Verified paid invoice totals, grouped by the payment confirmation month, for the trailing 12 months.">
            {data.monthlyCollections.length === 0 ? <EmptyState>No monthly collections are available.</EmptyState> : (
              <div className="space-y-4 p-5">
                {data.monthlyCollections.map((item) => {
                  const maxAmount = Math.max(...data.monthlyCollections.map((row) => row.totalPaise), 1);
                  return (
                    <div key={item.month}>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#607779]">{item.month}</span>
                        <span className="text-[#829394]">{formatCurrency(item.totalPaise / 100)} · {item.invoices} invoices</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#edf4f2]">
                        <div className="h-full rounded-full bg-gradient-to-r from-[#087c78] to-[#53bba5]" style={{ width: `${Math.max(3, (item.totalPaise / maxAmount) * 100)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
