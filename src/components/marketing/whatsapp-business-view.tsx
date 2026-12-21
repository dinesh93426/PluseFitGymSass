"use client";

import React, { FormEvent, useCallback, useEffect, useState } from "react";
import { useInAppDialog } from "@/components/shared/in-app-dialog";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  LoaderCircle,
  MessageSquareText,
  Phone,
  RefreshCw,
  ShieldCheck,
  Unplug,
  Webhook,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  whatsappService,
  WhatsAppConnectionState,
  WhatsAppMessageStats,
} from "@/services/whatsapp.service";
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { toast } from "sonner";

type MetaLoginResponse = {
  authResponse?: { code?: string };
  status?: string;
};

type MetaFacebook = {
  init(options: { appId: string; xfbml: boolean; version: string }): void;
  login(
    callback: (response: MetaLoginResponse) => void,
    options: {
      config_id: string;
      response_type: "code";
      override_default_response_type: boolean;
      extras: {
        version: "v5";
        setup: Record<string, never>;
        features: Array<{ name: string; enabled: boolean }>;
      };
    }
  ): void;
};

declare global {
  interface Window {
    FB?: MetaFacebook;
    fbAsyncInit?: () => void;
  }
}

const META_APP_ID = process.env.NEXT_PUBLIC_META_APP_ID ?? "";
const META_SIGNUP_CONFIG_ID = process.env.NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID ?? "";
const META_GRAPH_VERSION = process.env.NEXT_PUBLIC_META_GRAPH_API_VERSION ?? "v27.0";
const SDK_SCRIPT_ID = "facebook-jssdk";

function loadMetaSdk(): Promise<MetaFacebook> {
  if (window.FB) return Promise.resolve(window.FB);

  return new Promise((resolve, reject) => {
    const script = document.getElementById(SDK_SCRIPT_ID) as HTMLScriptElement | null;
    const onLoad = () => {
      const fb = window.FB;
      if (!fb) {
        reject(new Error("Meta SDK loaded without its login API"));
        return;
      }
      fb.init({ appId: META_APP_ID, xfbml: true, version: META_GRAPH_VERSION });
      resolve(fb);
    };
    if (script) {
      script.addEventListener("load", onLoad, { once: true });
      script.addEventListener("error", () => reject(new Error("Unable to load Meta Embedded Signup")), {
        once: true,
      });
      return;
    }

    window.fbAsyncInit = onLoad;
    const sdkScript = document.createElement("script");
    sdkScript.id = SDK_SCRIPT_ID;
    sdkScript.async = true;
    sdkScript.defer = true;
    sdkScript.crossOrigin = "anonymous";
    sdkScript.src = "https://connect.facebook.net/en_US/sdk.js";
    sdkScript.onerror = () => reject(new Error("Unable to load Meta Embedded Signup"));
    document.head.appendChild(sdkScript);
  });
}

function startEmbeddedSignup(fb: MetaFacebook): Promise<{
  authorizationCode: string;
  wabaId: string;
  phoneNumberId: string;
}> {
  return new Promise((resolve, reject) => {
    let authorizationCode = "";
    let wabaId = "";
    let phoneNumberId = "";
    const timer = window.setTimeout(() => finish(new Error("Meta signup timed out")), 120000);

    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
    const finish = (error?: Error) => {
      cleanup();
      if (error) {
        reject(error);
      } else if (authorizationCode && wabaId && phoneNumberId) {
        resolve({ authorizationCode, wabaId, phoneNumberId });
      } else {
        reject(new Error("Meta signup did not return the account and phone details"));
      }
    };
    const onMessage = (event: MessageEvent) => {
      const originHost = new URL(event.origin).hostname;
      if (originHost !== "facebook.com" && !originHost.endsWith(".facebook.com")) return;
      let payload = event.data as Record<string, unknown> | string;
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload) as Record<string, unknown>;
        } catch {
          return;
        }
      }
      if (!payload || typeof payload !== "object" || payload.type !== "WA_EMBEDDED_SIGNUP") return;
      if (payload.event === "CANCEL" || payload.event === "ERROR") {
        finish(new Error("Meta Embedded Signup was cancelled or failed"));
        return;
      }
      if (payload.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") {
        finish(new Error("WhatsApp Business app coexistence is not enabled for this Cloud API connection"));
        return;
      }
      if (payload.event !== "FINISH") return;
      const data = payload.data as Record<string, unknown> | undefined;
      if (data?.is_on_biz_app === true) {
        finish(new Error("WhatsApp Business app coexistence is not enabled for this Cloud API connection"));
        return;
      }
      const messagingIds = Array.isArray(data?.messaging_account_ids)
        ? data.messaging_account_ids.filter((id): id is string => typeof id === "string")
        : typeof data?.waba_id === "string"
          ? [data.waba_id]
          : Array.isArray(data?.waba_ids)
            ? data.waba_ids.filter((id): id is string => typeof id === "string")
            : [];
      if (messagingIds.length !== 1) {
        finish(new Error("Choose exactly one WhatsApp messaging account for this organization"));
        return;
      }
      wabaId = messagingIds[0] ?? "";
      if (typeof data?.phone_number_id === "string") phoneNumberId = data.phone_number_id;
      if (authorizationCode && wabaId && phoneNumberId) finish();
    };

    window.addEventListener("message", onMessage);
    fb.login(
      (response) => {
        authorizationCode = response.authResponse?.code ?? "";
        if (!authorizationCode) {
          finish(new Error("Meta did not return an authorization code"));
        } else if (wabaId && phoneNumberId) {
          finish();
        }
      },
      {
        config_id: META_SIGNUP_CONFIG_ID,
        response_type: "code",
        override_default_response_type: true,
        extras: {
          version: "v5",
          setup: {},
          features: [{ name: "whatsapp_business_app_onboarding", enabled: false }],
        },
      }
    );
  });
}

export function WhatsAppBusinessView() {
  const dialog = useInAppDialog();
  const [connectionState, setConnectionState] = useState<WhatsAppConnectionState | null>(null);
  const [stats, setStats] = useState<WhatsAppMessageStats | null>(null);
  const [approvedTemplates, setApprovedTemplates] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncingTemplates, setSyncingTemplates] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualWabaId, setManualWabaId] = useState("");
  const [manualPhoneId, setManualPhoneId] = useState("");
  const [manualDisplayPhone, setManualDisplayPhone] = useState("");
  const [manualToken, setManualToken] = useState("");
  const [registrationPin, setRegistrationPin] = useState("");
  const canManageTemplates = useAuthStore((state) =>
    state.hasAnyPermission("whatsapp.templates.manage", "whatsapp.manage")
  );
  const hydrateFromBackend = useGymStore((state) => state.hydrateFromBackend);

  const refresh = useCallback(async () => {
    try {
      const [connection, messageStats, templates] = await Promise.all([
        whatsappService.getConnection(),
        whatsappService.getMessageStats(),
        whatsappService.listTemplates(),
      ]);
      setConnectionState(connection);
      setStats(messageStats);
      setApprovedTemplates(
        templates.filter((template) => template.approvalStatus === "APPROVED").length
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load WhatsApp account status");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return refresh();
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [refresh]);

  const embeddedSignupAvailable =
    Boolean(META_APP_ID && META_SIGNUP_CONFIG_ID) &&
    Boolean(connectionState?.embeddedSignupConfigured);
  const devManualMode = process.env.NODE_ENV !== "production" && !embeddedSignupAvailable;
  const connection = connectionState?.connection;

  const handleEmbeddedSignup = async () => {
    setBusy(true);
    try {
      const fb = await loadMetaSdk();
      const signup = await startEmbeddedSignup(fb);
      await whatsappService.connectEmbeddedSignup({ ...signup, registrationPin });
      toast.success("WhatsApp Business account connected and verified with Meta");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Meta Embedded Signup failed");
    } finally {
      setRegistrationPin("");
      setBusy(false);
    }
  };

  const handleManualConnect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      await whatsappService.connect({
        wabaId: manualWabaId.trim(),
        phoneNumberId: manualPhoneId.trim(),
        displayPhoneNumber: manualDisplayPhone.trim() || undefined,
        accessToken: manualToken,
        verifyWithProvider: true,
      });
      setManualToken("");
      setManualOpen(false);
      toast.success("Development account verified and connected with Meta");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to verify WhatsApp credentials");
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setBusy(true);
    try {
      const result = await whatsappService.testConnection();
      const ok = result.ok === true;
      toast[ok ? "success" : "error"](ok ? "Meta connection test succeeded" : "Meta connection test failed");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Connection test failed");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleTemplateSync = async () => {
    setSyncingTemplates(true);
    try {
      await whatsappService.syncTemplates();
      await Promise.all([refresh(), hydrateFromBackend()]);
      toast.success("WhatsApp templates synchronized from Meta");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to synchronize Meta templates");
    } finally {
      setSyncingTemplates(false);
    }
  };

  const handleDisconnect = async () => {
    const confirmed = await dialog.confirm({
      title: "Disconnect WhatsApp Business",
      message: "Disconnect this gym's WhatsApp Business account? Queued messages will not be sent.",
      confirmText: "Disconnect",
      variant: "danger",
    });
    if (!confirmed) {
      return;
    }
    setBusy(true);
    try {
      await whatsappService.disconnect();
      toast.success("WhatsApp Business account disconnected");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to disconnect WhatsApp");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#E4EAE5] bg-white p-4">
        <div className="flex items-start gap-3">
          {connectionState?.connected ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#27845C]" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 text-[#EA580C]" />
          )}
          <div>
            <p className="text-sm font-semibold text-[#202C2B]">
              {connectionState?.connected ? "Gym WhatsApp account connected" : "Connect this gym's WhatsApp account"}
            </p>
            <p className="mt-1 max-w-2xl text-xs text-[#84918D]">
              Messages are sent through this organization&apos;s own Meta WABA and phone number. Meta charges remain
              on that WABA; VYQORA subscription billing is separate.
            </p>
          </div>
        </div>
        <Badge variant={connectionState?.connected ? "success" : "neutral"}>
          {loading ? "Loading" : connectionState?.status ?? "DISCONNECTED"}
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">WhatsApp Business Cloud API</CardTitle>
              <CardDescription>Official Meta account connection for the active organization</CardDescription>
            </div>
            <MessageSquareText className="h-5 w-5 text-[#075B55]" />
          </CardHeader>
          <CardContent className="space-y-5">
            {connection ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Business name</p>
                    <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-[#202C2B]">
                      <Building2 className="h-4 w-4 text-[#075B55]" />
                      {connection.verifiedBusinessName}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Connected phone</p>
                    <p className="mt-1 flex items-center gap-2 font-mono text-sm font-semibold text-[#202C2B]">
                      <Phone className="h-4 w-4 text-[#075B55]" />
                      {connection.displayPhoneNumber}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E4EAE5] p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">WABA ID</p>
                    <p className="mt-1 font-mono text-sm text-[#202C2B]">{connection.wabaId}</p>
                  </div>
                  <div className="rounded-lg border border-[#E4EAE5] p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Phone Number ID</p>
                    <p className="mt-1 font-mono text-sm text-[#202C2B]">{connection.phoneNumberId}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF2EA] pt-4">
                  <div className="text-xs text-[#84918D]">
                    <p>Last successful connection: {connection.lastConnectedAt ? new Date(connection.lastConnectedAt).toLocaleString() : "Not recorded"}</p>
                    <p className="mt-1 flex items-center gap-1.5">
                      <Webhook className="h-3.5 w-3.5" />
                      Meta webhook subscription: {connection.webhookConfigured ? "Confirmed" : "Not confirmed"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canManageTemplates && (
                      <Button
                        variant="outline"
                        onClick={() => void handleTemplateSync()}
                        disabled={syncingTemplates || busy || loading}
                      >
                        {syncingTemplates ? (
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                        ) : (
                          <RefreshCw className="h-4 w-4" />
                        )}
                        Sync templates from Meta
                      </Button>
                    )}
                    <Button variant="outline" onClick={() => void handleTest()} disabled={busy || loading}>
                      {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                      Test connection
                    </Button>
                    <Button variant="outline" onClick={() => void handleDisconnect()} disabled={busy || loading}>
                      <Unplug className="h-4 w-4" />
                      Disconnect
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-4 rounded-lg border border-dashed border-[#A8D5C8] bg-[#E8F3EF]/50 p-5">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#075B55]" />
                  <div>
                    <p className="text-sm font-semibold text-[#202C2B]">Official Meta Embedded Signup</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#84918D]">
                      Authorize your business in Meta. VYQORA exchanges the one-time authorization code on the
                      server, verifies the selected WABA and phone, then encrypts the access token.
                    </p>
                  </div>
                </div>
                {embeddedSignupAvailable ? (
                  <div className="max-w-sm space-y-2">
                    <Label htmlFor="whatsapp-registration-pin">Cloud API two-step verification PIN (6 digits)</Label>
                    <Input
                      id="whatsapp-registration-pin"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      autoComplete="off"
                      value={registrationPin}
                      onChange={(event) => setRegistrationPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    />
                    <p className="text-[11px] text-[#84918D]">
                      Used once to register the number with Meta. VYQORA does not store this PIN.
                    </p>
                    <Button
                      onClick={() => void handleEmbeddedSignup()}
                      disabled={busy || loading || registrationPin.length !== 6}
                    >
                      {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MessageSquareText className="h-4 w-4" />}
                      Connect WhatsApp Business
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-[#84918D]">
                      Meta Embedded Signup is not configured. Set WHATSAPP_PROVIDER=meta_cloud, the Meta app ID, Embedded Signup configuration ID,
                      app secret and webhook settings on the server before production onboarding.
                    </p>
                    {devManualMode && (
                      <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                        <p className="text-xs font-semibold text-amber-900">Development/testing manual onboarding only</p>
                        <p className="text-xs text-amber-800">
                          Credentials are submitted directly to the backend and must be verified with Meta. This option
                          is disabled in production and is not production-ready onboarding.
                        </p>
                        <Button variant="outline" onClick={() => setManualOpen((open) => !open)}>
                          {manualOpen ? "Hide manual fields" : "Open manual verification form"}
                        </Button>
                        {manualOpen && (
                          <form onSubmit={handleManualConnect} className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                              <Label>WABA ID</Label>
                              <Input value={manualWabaId} onChange={(event) => setManualWabaId(event.target.value)} required />
                            </div>
                            <div className="space-y-1">
                              <Label>Phone Number ID</Label>
                              <Input value={manualPhoneId} onChange={(event) => setManualPhoneId(event.target.value)} required />
                            </div>
                            <div className="space-y-1 sm:col-span-2">
                              <Label>Display phone number (optional)</Label>
                              <Input value={manualDisplayPhone} onChange={(event) => setManualDisplayPhone(event.target.value)} />
                            </div>
                            <div className="space-y-1 sm:col-span-2">
                              <Label>Temporary Meta access token</Label>
                              <Input
                                type="password"
                                autoComplete="new-password"
                                value={manualToken}
                                onChange={(event) => setManualToken(event.target.value)}
                                required
                              />
                            </div>
                            <Button type="submit" disabled={busy} className="sm:col-span-2">
                              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                              Verify and connect for development
                            </Button>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account Usage</CardTitle>
            <CardDescription>Live delivery counts from this gym&apos;s message records</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              ["Outbound", stats?.totalOutbound],
              ["Delivered", stats?.delivered],
              ["Read", stats?.read],
              ["Pending", stats?.pending],
              ["Failed", stats?.failed],
              ["Approved templates", approvedTemplates],
            ].map(([label, count]) => (
              <div key={String(label)} className="flex items-center justify-between border-b border-[#EEF2EA] pb-2 text-sm last:border-0">
                <span className="text-[#84918D]">{label}</span>
                <span className="font-semibold tabular-nums text-[#202C2B]">{loading ? "…" : count ?? 0}</span>
              </div>
            ))}
            <div className="rounded-lg bg-[#EEF2EA] p-3 text-xs text-[#84918D]">
              Campaign pricing estimates are not shown because Meta pricing and category rates are not yet available
              as reliable account-level data. VYQORA does not charge WhatsApp usage through subscription credits.
            </div>
            <Button variant="ghost" className="w-full" onClick={() => void refresh()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh status
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
