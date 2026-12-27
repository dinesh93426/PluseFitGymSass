"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Cpu,
  Fingerprint,
  FlaskConical,
  Plus,
  RefreshCw,
  ScanFace,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Branch } from "@/types/gym";
import {
  biometricsService,
  type BiometricDeviceRecord,
  type BiometricDeviceType,
  type BiometricEventLogItem,
  type BiometricHardwareOption,
  type BiometricVendor,
} from "@/services/biometrics.service";
import { formatDateTime } from "@/lib/format";
import { toast } from "sonner";

export function BiometricDevicesView({
  branches,
  activeBranchId,
}: {
  branches: Branch[];
  activeBranchId: string;
}) {
  const [devices, setDevices] = useState<BiometricDeviceRecord[]>([]);
  const [matrix, setMatrix] = useState<BiometricHardwareOption[]>([]);
  const [events, setEvents] = useState<BiometricEventLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Add device modal state
  const [addOpen, setAddOpen] = useState(false);
  const [branchId, setBranchId] = useState(
    activeBranchId !== "all" ? activeBranchId : (branches[0]?.id ?? "")
  );
  const [deviceName, setDeviceName] = useState("");
  const [deviceType, setDeviceType] = useState<BiometricDeviceType>("DUAL_BIOMETRIC_TERMINAL");
  const [vendor, setVendor] = useState<BiometricVendor>("ZKTECO_ESSL");
  const [deviceIdentifier, setDeviceIdentifier] = useState("");
  const [apiEndpoint, setApiEndpoint] = useState("");
  const [isSim, setIsSim] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qBranch = activeBranchId !== "all" ? activeBranchId : undefined;
      const [devList, hwMatrix, evList] = await Promise.all([
        biometricsService.listDevices({ branchId: qBranch }),
        biometricsService.getHardwareMatrix(),
        biometricsService.listEvents({ branchId: qBranch, limit: 12 }),
      ]);
      setDevices(devList);
      setMatrix(hwMatrix);
      setEvents(evList.items);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load biometric hardware.");
    } finally {
      setLoading(false);
    }
  }, [activeBranchId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchId || !deviceName.trim() || !deviceIdentifier.trim()) {
      toast.error("Branch, Device Name, and Serial / Hardware ID are required.");
      return;
    }
    setSubmitting(true);
    try {
      await biometricsService.createDevice({
        branchId,
        deviceName: deviceName.trim(),
        deviceType,
        vendor,
        deviceIdentifier: deviceIdentifier.trim(),
        apiEndpoint: apiEndpoint.trim() || null,
        connectionStatus: "ONLINE",
        isSimulationMode: isSim,
      });
      toast.success(`Registered biometric device "${deviceName.trim()}".`);
      setAddOpen(false);
      setDeviceName("");
      setDeviceIdentifier("");
      setApiEndpoint("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add biometric device.");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (device: BiometricDeviceRecord) => {
    const nextStatus = device.connectionStatus === "ONLINE" ? "OFFLINE" : "ONLINE";
    try {
      await biometricsService.updateDevice(device.id, { connectionStatus: nextStatus });
      toast.success(`${device.deviceName} set to ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Status update failed.");
    }
  };

  const toggleSimulation = async (device: BiometricDeviceRecord) => {
    try {
      await biometricsService.updateDevice(device.id, {
        isSimulationMode: !device.isSimulationMode,
      });
      toast.success(
        `${device.deviceName} ${!device.isSimulationMode ? "switched to Simulation Mode" : "switched to Live Gate Mode"}.`
      );
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed.");
    }
  };

  const handleDelete = async (device: BiometricDeviceRecord) => {
    try {
      await biometricsService.deleteDevice(device.id);
      toast.success(`Removed ${device.deviceName}.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#202C2B]">
            Biometric Terminals &amp; Hardware Scanners
          </h3>
          <p className="text-xs text-[#6B7A74]">
            Branch-isolated fingerprint scanners, edge face recognition cameras, offline buffers &amp; webhooks
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Register Biometric Device
          </Button>
        </div>
      </div>

      {/* Connected Devices Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {devices.map((d) => (
          <Card key={d.id} className="border-[#E4EAE5]">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  {d.deviceType === "FACE_CAMERA" ? (
                    <ScanFace className="h-4 w-4 text-[#075B55]" />
                  ) : (
                    <Fingerprint className="h-4 w-4 text-[#075B55]" />
                  )}
                  <CardTitle className="text-sm">{d.deviceName}</CardTitle>
                </div>
                <Badge
                  variant={
                    d.connectionStatus === "ONLINE"
                      ? "success"
                      : d.connectionStatus === "SYNCING"
                        ? "warning"
                        : "danger"
                  }
                >
                  {d.connectionStatus}
                </Badge>
              </div>
              <CardDescription className="text-[11px]">
                {d.branch?.name ?? "Branch"} · {d.vendor} · ID: <span className="font-mono">{d.deviceIdentifier}</span>
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="neutral">{d.deviceType.replace(/_/g, " ")}</Badge>
                {d.isSimulationMode && (
                  <Badge variant="warning">
                    <FlaskConical className="mr-1 h-3 w-3" /> Simulation
                  </Badge>
                )}
              </div>

              <div className="text-[11px] text-[#6B7A74]">
                Last Sync: {d.lastSyncAt ? formatDateTime(d.lastSyncAt) : "Awaiting first event"}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[#EEF2EA] pt-2.5">
                <Button type="button" size="sm" variant="outline" onClick={() => void toggleStatus(d)}>
                  {d.connectionStatus === "ONLINE" ? (
                    <>
                      <WifiOff className="h-3.5 w-3.5 text-[#D96C6C]" /> Set Offline
                    </>
                  ) : (
                    <>
                      <Wifi className="h-3.5 w-3.5 text-[#27845C]" /> Set Online
                    </>
                  )}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => void toggleSimulation(d)}>
                  {d.isSimulationMode ? "Go Live" : "Simulate"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-[#D96C6C]"
                  onClick={() => void handleDelete(d)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}

        {!loading && devices.length === 0 && (
          <Card className="md:col-span-2 lg:col-span-3 p-6 text-center text-xs text-[#84918D]">
            No biometric hardware devices registered yet for this branch scope. Register a ZKTeco/eSSL, Mantra USB, Suprema BioStar, Edge Face Camera, or Virtual Simulation device above.
          </Card>
        )}
      </div>

      {/* Hardware Compatibility Matrix (Module 10) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#075B55]" />
            <div>
              <CardTitle>Supported Biometric Hardware &amp; Modular SDK Drivers</CardTitle>
              <CardDescription>
                Verified LAN webhook, USB reader, and edge camera protocols supported by VYQORA
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
          {matrix.map((item) => (
            <div key={item.vendor} className="rounded-xl border border-[#E4EAE5] bg-[#FAFBF9] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-[#202C2B]">{item.name}</p>
                <Badge variant={item.offlineEventBuffer ? "success" : "neutral"}>
                  {item.offlineEventBuffer ? "Offline Buffer" : "Live Stream"}
                </Badge>
              </div>
              <p className="font-mono text-[11px] text-[#075B55]">{item.sdkProtocol}</p>
              <p className="text-[11px] text-[#6B7A74]">{item.notes}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Biometric Telemetry Events */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Biometric Scan Events</CardTitle>
          <CardDescription>
            Audit trail of fingerprint &amp; face recognition scans (clearly separating LIVE vs SIMULATED runs)
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-[#EEF2EA] text-xs">
          {events.map((ev) => (
            <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold text-[#202C2B]">
                  {ev.member?.fullName ?? "Unknown / Unrecognized"} ({ev.member?.memberCode ?? "—"})
                </p>
                <p className="text-[11px] text-[#6B7A74]">
                  {ev.eventType.replace("_", " ")} · {ev.branch?.name ?? "Branch"} ·{" "}
                  {ev.device?.deviceName ?? "Desk Sensor"} · {formatDateTime(ev.attendanceTimestamp)}
                </p>
                {ev.rejectionReason && (
                  <p className="text-[11px] text-[#D96C6C]">{ev.rejectionReason}</p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {ev.isSimulated && <Badge variant="warning">SIMULATED</Badge>}
                <Badge
                  variant={
                    ev.processingStatus === "RECORDED" || ev.processingStatus === "SIMULATED_PASS"
                      ? "success"
                      : "danger"
                  }
                >
                  {ev.processingStatus}
                </Badge>
              </div>
            </div>
          ))}
          {events.length === 0 && (
            <p className="py-6 text-center text-[#84918D]">No biometric events logged yet.</p>
          )}
        </CardContent>
      </Card>

      {/* Add Device Modal */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Register Biometric Hardware Device</DialogTitle>
            <DialogDescription>
              Bind a branch fingerprint scanner or face camera terminal
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddDevice} className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <Label>Branch *</Label>
            <SelectField
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              options={branches.map((b) => ({ label: `${b.name} (${b.city})`, value: b.id }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Device Name *</Label>
              <Input
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="e.g. Main Lobby ZKTeco Gate"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Serial / Device ID *</Label>
              <Input
                value={deviceIdentifier}
                onChange={(e) => setDeviceIdentifier(e.target.value)}
                placeholder="e.g. ZK-IND-8842"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Device Type</Label>
              <SelectField
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value as BiometricDeviceType)}
                options={[
                  { label: "Dual Biometric Terminal", value: "DUAL_BIOMETRIC_TERMINAL" },
                  { label: "Fingerprint Scanner", value: "FINGERPRINT_SCANNER" },
                  { label: "Face Recognition Camera", value: "FACE_CAMERA" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Hardware SDK / Vendor</Label>
              <SelectField
                value={vendor}
                onChange={(e) => setVendor(e.target.value as BiometricVendor)}
                options={[
                  { label: "ZKTeco / eSSL (ADMS)", value: "ZKTECO_ESSL" },
                  { label: "Mantra MFS100 / RD Service", value: "MANTRA_USB" },
                  { label: "Suprema BioStar 2", value: "SUPREMA_BIOSTAR" },
                  { label: "Edge Face Camera", value: "EDGE_FACE_CAMERA" },
                  { label: "Simulation Virtual Device", value: "SIMULATION" },
                ]}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>LAN Endpoint / Gateway URL (optional)</Label>
            <Input
              value={apiEndpoint}
              onChange={(e) => setApiEndpoint(e.target.value)}
              placeholder="https://192.168.1.50/api/biometric"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isSim}
              onChange={(e) => setIsSim(e.target.checked)}
              className="accent-[#075B55]"
            />
            <span>Run this device in Simulation Mode (isolated from live attendance)</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Registering..." : "Save Device"}
            </Button>
          </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
