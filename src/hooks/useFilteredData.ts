"use client";

import { useMemo } from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { mapBranch, mapOrganization, mapRoleSlugToUiRole } from "@/lib/backend-mappers";

export function useTenantContext() {
  const authOrg = useAuthStore((s) => s.organization);
  const authBranches = useAuthStore((s) => s.branches);
  const authUser = useAuthStore((s) => s.user);
  const authSelectedBranch = useAuthStore((s) => s.selectedBranchId);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const gyms = useGymStore((s) => s.gyms);
  const branches = useGymStore((s) => s.branches);
  const storeGymId = useGymStore((s) => s.activeGymId);
  const storeBranchId = useGymStore((s) => s.activeBranchId);
  const storeRole = useGymStore((s) => s.activeRole);

  const activeGymId = isAuthenticated && authOrg ? authOrg.id : storeGymId;
  const activeBranchId = isAuthenticated ? authSelectedBranch : storeBranchId;
  const activeRole =
    isAuthenticated && authUser?.roles?.[0]
      ? mapRoleSlugToUiRole(authUser.roles[0])
      : storeRole;

  const activeGym = useMemo(() => {
    if (isAuthenticated && authOrg) {
      return mapOrganization(authOrg as unknown as Record<string, unknown>);
    }
    return gyms.find((g) => g.id === activeGymId) ?? gyms[0];
  }, [isAuthenticated, authOrg, gyms, activeGymId]);

  const gymBranches = useMemo(() => {
    if (isAuthenticated && authBranches.length > 0 && authOrg) {
      return authBranches.map((b) =>
        mapBranch(b as unknown as Record<string, unknown>, authOrg.id)
      );
    }
    return branches.filter((b) => b.gymId === activeGymId);
  }, [isAuthenticated, authBranches, authOrg, branches, activeGymId]);

  const activeBranch = useMemo(
    () => (activeBranchId === "all" ? null : gymBranches.find((b) => b.id === activeBranchId) ?? null),
    [gymBranches, activeBranchId]
  );

  const filterByScope = useMemo(() => {
    return <T extends { gymId: string; branchId?: string }>(items: T[]): T[] =>
      items.filter((item) => {
        if (item.gymId !== activeGymId) return false;
        if (activeBranchId !== "all" && item.branchId && item.branchId !== activeBranchId) {
          return false;
        }
        return true;
      });
  }, [activeGymId, activeBranchId]);

  const getBranchName = useMemo(() => {
    const map = new Map(gymBranches.map((b) => [b.id, b.name]));
    return (branchId: string) => map.get(branchId) ?? "Main Branch";
  }, [gymBranches]);

  return {
    activeGym,
    activeGymId,
    activeBranchId,
    activeBranch,
    gymBranches,
    activeRole,
    filterByScope,
    getBranchName,
  };
}
