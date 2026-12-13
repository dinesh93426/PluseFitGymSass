"use client";

import React, { useState } from "react";
import { Lock, LogOut, Save, Shield } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";

export function PortalProfile({ member }: { member: Member }) {
  const updateMember = useGymStore((s) => s.updateMember);
  const logoutPortalMember = useGymStore((s) => s.logoutPortalMember);

  const [phone, setPhone] = useState(member.phone);
  const [email, setEmail] = useState(member.email);
  const [city, setCity] = useState(member.city);
  const [address, setAddress] = useState(member.address ?? "");
  const [emergencyContact, setEmergencyContact] = useState(member.emergencyContact);

  const [notifyClass, setNotifyClass] = useState(true);
  const [notifyPayment, setNotifyPayment] = useState(true);
  const [notifyPromo, setNotifyPromo] = useState(false);
  const [privateProgress, setPrivateProgress] = useState(true);
  const [newPassword, setNewPassword] = useState("");

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateMember(member.id, { phone, email, city, address, emergencyContact });
    toast.success("Updated contact & profile information");
  };

  const handlePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    setNewPassword("");
    toast.success("Simulated password updated successfully");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Editable Personal Info */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Personal &amp; Contact Information</CardTitle>
            <CardDescription>
              Member ID: <strong>{member.memberCode}</strong> · Joined {formatDate(member.joinDate)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Full Name (Managed by Gym)</Label>
                  <Input value={member.fullName} disabled />
                </div>
                <div className="space-y-1">
                  <Label>Date of Birth</Label>
                  <Input value={formatDate(member.dateOfBirth)} disabled />
                </div>
                <div className="space-y-1">
                  <Label>Phone Number</Label>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label>Email Address</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label>City</Label>
                  <Input value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Emergency Contact</Label>
                  <Input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} />
                </div>
                <div className="space-y-1 col-span-2">
                  <Label>Address</Label>
                  <Input value={address} onChange={(e) => setAddress(e.target.value)} />
                </div>
              </div>
              <Button type="submit">
                <Save className="h-4 w-4" />
                Save Permitted Details
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Preferences, Privacy & Password */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4 text-[#075B55]" />
                Notifications &amp; Privacy Preferences
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span>Class booking &amp; waitlist alerts</span>
                <Switch checked={notifyClass} onCheckedChange={setNotifyClass} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Membership expiry &amp; payment reminders</span>
                <Switch checked={notifyPayment} onCheckedChange={setNotifyPayment} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Promotional offers &amp; challenges</span>
                <Switch checked={notifyPromo} onCheckedChange={setNotifyPromo} />
              </div>
              <div className="flex items-center justify-between text-xs border-t border-[#E4EAE5] pt-3">
                <span>Keep body composition measurements trainer-only</span>
                <Switch checked={privateProgress} onCheckedChange={setPrivateProgress} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-4 w-4 text-[#075B55]" />
                Change Password (Simulated)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handlePasswordChange} className="flex gap-2">
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New demo password..."
                />
                <Button type="submit" variant="outline">
                  Update
                </Button>
              </form>
              <Button
                variant="destructive"
                size="sm"
                className="w-full"
                onClick={() => logoutPortalMember()}
              >
                <LogOut className="h-4 w-4" />
                Sign Out of Member Portal
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
