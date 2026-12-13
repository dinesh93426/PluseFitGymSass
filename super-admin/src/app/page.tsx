"use client";

import {
  Building2,
  Coins,
  CreditCard,
  MapPin,
  Users,
  Wallet,
} from "lucide-react";
import { useAdminResource } from "@/hooks/use-admin-resource";
import {
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  MetricCard,
  PageHeader,
  Panel,
  StatusBadge,
  TableCell,
  TableHead,
  formatCurrency,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

interface DashboardData {
  organizations: {
    total: number;
    active: number;
    suspended: number;
    trials: number;
    expiredSubscriptions: number;
  };
  branches: { total: number };
  members: { total: number };
  credits: { allocated: number; consumed: number; available: number };
  revenue: { mrrInr: number; arrInr: number };
  upcomingRenewals: Array<{
    organizationId: string;
    organizationName: string;
    planName: string;
    status: string;
    renewalAt: string | null;
  }>;
  organizationGrowth: Array<{ month: string; count: number }>;
}

export default function PlatformOverviewPage() {
  const { data, loading, error, reload } = useAdminResource<DashboardData>("/admin/dashboard");

  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Live operational, subscription, and credit metrics across registered FitBoat gyms."
      />
      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      {loading || !data ? (
        <LoadingState />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Registered gyms" value={formatNumber(data.organizations.total)} note={`${data.organizations.active} active · ${data.organizations.suspended} suspended`} icon={<Building2 size={19} />} />
            <MetricCard label="Trial organizations" value={formatNumber(data.organizations.trials)} note={`${data.organizations.expiredSubscriptions} expired subscriptions`} icon={<Users size={19} />} tone="mint" />
            <MetricCard label="Total branches" value={formatNumber(data.branches.total)} note={`${formatNumber(data.members.total)} gym members`} icon={<MapPin size={19} />} tone="blue" />
            <MetricCard label="Monthly recurring revenue" value={formatCurrency(data.revenue.mrrInr)} note={`ARR run rate ${formatCurrency(data.revenue.arrInr)}`} icon={<CreditCard size={19} />} />
            <MetricCard label="Credits allocated" value={formatNumber(data.credits.allocated)} note={`${formatNumber(data.credits.consumed)} consumed`} icon={<Coins size={19} />} tone="mint" />
            <MetricCard label="Available platform credits" value={formatNumber(data.credits.available)} note="Remaining organization credit balance" icon={<Wallet size={19} />} tone="amber" />
          </div>

          <div className="mt-6 grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
            <Panel title="Upcoming renewals" description="Next 30 days, based on stored subscription billing dates">
              {data.upcomingRenewals.length === 0 ? (
                <EmptyState>No upcoming renewals in the next 30 days.</EmptyState>
              ) : (
                <DataTable>
                  <thead>
                    <tr>
                      <TableHead>Gym organization</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Billing date</TableHead>
                    </tr>
                  </thead>
                  <tbody>
                    {data.upcomingRenewals.map((renewal) => (
                      <tr key={renewal.organizationId}>
                        <TableCell className="font-semibold text-[#29494a]">{renewal.organizationName}</TableCell>
                        <TableCell>{renewal.planName}</TableCell>
                        <TableCell><StatusBadge value={renewal.status} /></TableCell>
                        <TableCell>{formatDate(renewal.renewalAt)}</TableCell>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </Panel>

            <Panel title="Organization growth" description="New organization registrations by month">
              {data.organizationGrowth.length === 0 ? (
                <EmptyState>No organization registrations in this period.</EmptyState>
              ) : (
                <div className="space-y-4 p-5">
                  {data.organizationGrowth.map((item) => {
                    const maxCount = Math.max(...data.organizationGrowth.map((row) => row.count), 1);
                    return (
                      <div key={item.month}>
                        <div className="mb-1.5 flex justify-between text-xs">
                          <span className="font-medium text-[#607779]">{item.month}</span>
                          <span className="tabular-nums text-[#829394]">{item.count}</span>
                        </div>
                        <div className="h-2.5 rounded-full bg-[#edf4f2]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#087c78] to-[#53bba5]"
                            style={{ width: `${Math.max(4, (item.count / maxCount) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
