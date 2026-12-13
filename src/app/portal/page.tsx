"use client";

import React, { useState } from "react";
import { useGymStore } from "@/store/useGymStore";
import { MemberAuthScreen } from "@/components/portal/member-auth";
import { PortalShell, PortalTab } from "@/components/portal/portal-shell";
import { PortalHome } from "@/components/portal/portal-home";
import { PortalMembership } from "@/components/portal/portal-membership";
import { PortalFitness } from "@/components/portal/portal-fitness";
import { PortalClasses } from "@/components/portal/portal-classes";
import { PortalAttendance } from "@/components/portal/portal-attendance";
import { PortalPayments } from "@/components/portal/portal-payments";
import { PortalProgress } from "@/components/portal/portal-progress";
import { PortalTrainer } from "@/components/portal/portal-trainer";
import { PortalNotifications } from "@/components/portal/portal-notifications";
import { PortalProfile } from "@/components/portal/portal-profile";

export default function MemberPortalPage() {
  const portalMemberId = useGymStore((s) => s.portalMemberId);
  const members = useGymStore((s) => s.members);
  const [activeTab, setActiveTab] = useState<PortalTab>("home");

  const activeMember = members.find((m) => m.id === portalMemberId) ?? null;

  if (!activeMember) {
    return <MemberAuthScreen />;
  }

  return (
    <PortalShell member={activeMember} activeTab={activeTab} onSelectTab={setActiveTab}>
      {activeTab === "home" && <PortalHome member={activeMember} onNavigate={setActiveTab} />}
      {activeTab === "membership" && <PortalMembership member={activeMember} />}
      {activeTab === "fitness" && <PortalFitness member={activeMember} />}
      {activeTab === "classes" && <PortalClasses member={activeMember} />}
      {activeTab === "attendance" && <PortalAttendance member={activeMember} />}
      {activeTab === "payments" && <PortalPayments member={activeMember} />}
      {activeTab === "progress" && <PortalProgress member={activeMember} />}
      {activeTab === "trainer" && <PortalTrainer member={activeMember} />}
      {activeTab === "notifications" && <PortalNotifications member={activeMember} />}
      {activeTab === "profile" && <PortalProfile member={activeMember} />}
    </PortalShell>
  );
}
