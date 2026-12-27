"use client";

import React, { FormEvent, useCallback, useEffect, useState } from "react";
import { useInAppDialog } from "@/components/shared/in-app-dialog";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Coins,
  LoaderCircle,
  MessageSquareText,
  PauseCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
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
  WhatsAppWalletSummary,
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

function startEmbeddedSignup(
  fb: MetaFacebook,
  options: { enableCoexistence: boolean }
): Promise<{
  authorizationCode: string;
  wabaId: string;
  phoneNumberId: string;
  businessId?: string;
  onboardingMode: "NEW_NUMBER" | "EXISTING_NUMBER" | "COEXISTENCE";
}> {
  return new Promise((resolve, reject) => {
    let authorizationCode = "";
    let wabaId = "";
    let phoneNumberId = "";
    let businessId: string | undefined;
    let detectedCoexistence = false;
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
        resolve({
          authorizationCode,
          wabaId,
          phoneNumberId,
          businessId,
          onboardingMode: detectedCoexistence
            ? "COEXISTENCE"
            : options.enableCoexistence
              ? "EXISTING_NUMBER"
              : "NEW_NUMBER",
        });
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
      const isCoexistenceFinish = payload.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING";
      if (!isCoexistenceFinish && payload.event !== "FINISH") return;
      const data = payload.data as Record<string, unknown> | undefined;
      if ((isCoexistenceFinish || data?.is_on_biz_app === true) && !options.enableCoexistence) {
        finish(
          new Error(
            "Select 'Connect Existing WhatsApp Business Number' with Coexistence enabled to keep using WhatsApp Business App."
          )
        );
        return;
      }
      detectedCoexistence = Boolean(isCoexistenceFinish || data?.is_on_biz_app === true);
      if (typeof data?.business_id === "string") businessId = data.business_id;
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
          features: [
            {
              name: "whatsapp_business_app_onboarding",
              enabled: options.enableCoexistence,
            },
          ],
        },
      }
    );
  });
}

export function WhatsAppBusinessView() {
  const dialog = useInAppDialog();
  const [connectionState, setConnectionState] = useState<WhatsAppConnectionState | null>(null);
  const [walletSummary, setWalletSummary] = useState<WhatsAppWalletSummary | null>(null);
  const [stats, setStats] = useState<WhatsAppMessageStats | null>(null);
  const [approvedTemplates, setApprovedTemplates] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncingTemplates, setSyncingTemplates] = useState(false);

  // Onboarding choice: EXISTING (with optional Coexistence) vs NEW number
  const [onboardingChoice, setOnboardingChoice] = useState<"EXISTING_NUMBER" | "NEW_NUMBER">(
    "EXISTING_NUMBER"
  );
  const [coexistenceToggle, setCoexistenceToggle] = useState(true);
  const [registrationPin, setRegistrationPin] = useState("");
  const [reconnectMode, setReconnectMode] = useState(false);

  // Phone verification OTP modal/inline state
  const [verifyOtp, setVerifyOtp] = useState("");
  const [verifyingPhone, setVerifyingPhone] = useState(false);

  // Send Test Message state
  const [testRecipient, setTestRecipient] = useState("+91");
  const [testTemplateName, setTestTemplateName] = useState("hello_world");
  const [testLang, setTestLang] = useState("en_US");
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{
    metaMessageId: string;
    status: string;
    recipientPhone: string;
  } | null>(null);

  // Dev manual fallback fields
  const [manualOpen, setManualOpen] = useState(false);
  const [manualBusinessId, setManualBusinessId] = useState("");
  const [manualWabaId, setManualWabaId] = useState("");
  const [manualPhoneId, setManualPhoneId] = useState("");
  const [manualDisplayPhone, setManualDisplayPhone] = useState("");
  const [manualToken, setManualToken] = useState("");

  const canManageTemplates = useAuthStore((state) =>
    state.hasAnyPermission("whatsapp.templates.manage", "whatsapp.manage")
  );
  const hydrateFromBackend = useGymStore((state) => state.hydrateFromBackend);

  const refresh = useCallback(async () => {
    try {
      const [connection, messageStats, templates, walletData] = await Promise.all([
        whatsappService.getConnection(),
        whatsappService.getMessageStats(),
        whatsappService.listTemplates(),
        whatsappService.getWallet().catch(() => null),
      ]);
      setConnectionState(connection);
      setStats(messageStats);
      setWalletSummary(walletData);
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
  const wallet = walletSummary?.wallet;
  const showOnboardingCard = !connection || connection.status === "DISCONNECTED" || reconnectMode;

  const handleEmbeddedSignup = async () => {
    const useCoexistence = onboardingChoice === "EXISTING_NUMBER" && coexistenceToggle;
    if (!useCoexistence && registrationPin.length !== 6) {
      toast.error("Enter a 6-digit Cloud API verification PIN.");
      return;
    }
    setBusy(true);
    try {
      const fb = await loadMetaSdk();
      const signup = await startEmbeddedSignup(fb, { enableCoexistence: useCoexistence });
      await whatsappService.connectEmbeddedSignup({
        ...signup,
        enableCoexistence: useCoexistence,
        ...(registrationPin.length === 6 ? { registrationPin } : {}),
      });
      toast.success("WhatsApp Business account connected and verified with Meta");
      setReconnectMode(false);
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
      const effectiveMode =
        onboardingChoice === "EXISTING_NUMBER" && coexistenceToggle
          ? "COEXISTENCE"
          : onboardingChoice;
      await whatsappService.connect({
        wabaId: manualWabaId.trim(),
        phoneNumberId: manualPhoneId.trim(),
        businessId: manualBusinessId.trim() || undefined,
        onboardingMode: effectiveMode,
        coexistenceEnabled: effectiveMode === "COEXISTENCE",
        displayPhoneNumber: manualDisplayPhone.trim() || undefined,
        accessToken: manualToken,
        verifyWithProvider: true,
      });
      setManualToken("");
      setManualOpen(false);
      setReconnectMode(false);
      toast.success("Development account verified and connected with Meta");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to verify WhatsApp credentials");
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async (method: "SMS" | "VOICE") => {
    setVerifyingPhone(true);
    try {
      await whatsappService.requestPhoneVerification({ codeMethod: method });
      toast.success(`Meta sent a ${method} verification code to your connected business number.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not request verification code");
    } finally {
      setVerifyingPhone(false);
    }
  };

  const handleConfirmOtp = async () => {
    if (!verifyOtp.trim()) return;
    setVerifyingPhone(true);
    try {
      await whatsappService.confirmPhoneVerification(verifyOtp.trim());
      toast.success("Business phone number verified with Meta");
      setVerifyOtp("");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Code verification failed");
    } finally {
      setVerifyingPhone(false);
    }
  };

  const handleSendTestMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!testRecipient.trim()) return;
    setSendingTest(true);
    setTestResult(null);
    try {
      const res = await whatsappService.sendTestMessage({
        recipientPhone: testRecipient.trim(),
        templateName: testTemplateName.trim() || "hello_world",
        languageCode: testLang.trim() || "en_US",
      });
      setTestResult({
        metaMessageId: res.metaMessageId,
        status: res.status,
        recipientPhone: res.recipientPhone,
      });
      toast.success(`Test message accepted by Meta (${res.metaMessageId})`);
      await Promise.all([refresh(), hydrateFromBackend()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to send test WhatsApp message");
    } finally {
      setSendingTest(false);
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
    if (!confirmed) return;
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
      {/* Status Banner */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#E4EAE5] bg-white p-4">
        <div className="flex items-start gap-3">
          {connectionState?.connected ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#27845C]" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 text-[#EA580C]" />
          )}
          <div>
            <p className="text-sm font-semibold text-[#202C2B]">
              {connectionState?.connected
                ? `Connected: ${connection?.verifiedBusinessName} (${connection?.displayPhoneNumber})`
                : "Connect your gym's dedicated WhatsApp Business number"}
            </p>
            <p className="mt-1 max-w-2xl text-xs text-[#84918D]">
              Your gym owns its WhatsApp Business identity while VYQORA securely routes reminders, campaigns, and credit-based billing telemetry.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {connection?.coexistenceEnabled && (
            <Badge variant="success">Business App Coexistence</Badge>
          )}
          <Badge variant={connectionState?.connected ? "success" : "neutral"}>
            {loading ? "Loading" : connectionState?.status ?? "DISCONNECTED"}
          </Badge>
        </div>
      </div>

      {/* Wallet Pause / Low Balance Alert */}
      {wallet && (wallet.adminSuspended || wallet.autoPaused || wallet.isLowBalance) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-xs ${
            wallet.adminSuspended || wallet.autoPaused
              ? "border-[#D96C6C] bg-[#FDF2F2] text-[#991B1B]"
              : "border-[#F2D77A] bg-[#FAF3D4] text-[#92400E]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <PauseCircle className="h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">
                {wallet.adminSuspended
                  ? "WhatsApp Automation Suspended by Platform Admin"
                  : wallet.autoPaused
                    ? "Messaging Auto-Paused: Insufficient WhatsApp Credits"
                    : `Low WhatsApp Credits Warning (${wallet.balanceCredits} remaining)`}
              </p>
              <p className="mt-0.5 opacity-90">
                {wallet.pauseReason ??
                  "Add VYQORA WhatsApp credits via platform billing/admin to avoid interrupting scheduled member expiry reminders."}
              </p>
            </div>
          </div>
          <Badge variant={wallet.adminSuspended || wallet.autoPaused ? "danger" : "warning"}>
            Balance: {wallet.balanceCredits} credits
          </Badge>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Main Onboarding / Connection Card */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">WhatsApp Business Cloud API &amp; Onboarding</CardTitle>
              <CardDescription>
                Connect an existing WhatsApp Business number (Coexistence eligible) or provision a new Cloud API number
              </CardDescription>
            </div>
            <MessageSquareText className="h-5 w-5 text-[#075B55]" />
          </CardHeader>

          <CardContent className="space-y-5">
            {connection && !showOnboardingCard ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Business Name</p>
                    <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-[#202C2B]">
                      <Building2 className="h-4 w-4 text-[#075B55]" />
                      {connection.verifiedBusinessName}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Connected Phone</p>
                    <p className="mt-1 flex items-center gap-2 font-mono text-sm font-semibold text-[#202C2B]">
                      <Phone className="h-4 w-4 text-[#075B55]" />
                      {connection.displayPhoneNumber}
                      {connection.phoneVerified && <Badge variant="success">Verified</Badge>}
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
                  <div className="rounded-lg border border-[#E4EAE5] p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Business ID</p>
                    <p className="mt-1 font-mono text-sm text-[#202C2B]">{connection.businessId || "Linked via WABA"}</p>
                  </div>
                  <div className="rounded-lg border border-[#E4EAE5] p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Onboarding Mode</p>
                    <p className="mt-1 text-sm font-semibold text-[#075B55]">
                      {connection.onboardingMode?.replace("_", " ") ?? "NEW NUMBER"}
                      {connection.coexistenceEnabled ? " · Coexistence Active" : ""}
                    </p>
                  </div>
                </div>

                {/* OTP Verification Section if pending */}
                <div className="rounded-lg border border-[#E4EAE5] bg-[#FAFBF9] p-3.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#202C2B]">Meta Phone Number Verification</span>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" variant="outline" disabled={verifyingPhone} onClick={() => void handleRequestOtp("SMS")}>
                        Request SMS OTP
                      </Button>
                      <Button type="button" size="sm" variant="outline" disabled={verifyingPhone} onClick={() => void handleRequestOtp("VOICE")}>
                        Voice OTP
                      </Button>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Input
                      value={verifyOtp}
                      onChange={(e) => setVerifyOtp(e.target.value)}
                      placeholder="Enter 6-digit Meta verification code..."
                      className="max-w-xs"
                    />
                    <Button type="button" size="sm" disabled={verifyingPhone || !verifyOtp.trim()} onClick={() => void handleConfirmOtp()}>
                      Verify Number
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF2EA] pt-4">
                  <div className="text-xs text-[#84918D]">
                    <p>Connected on: {connection.lastConnectedAt ? new Date(connection.lastConnectedAt).toLocaleString() : "Not recorded"}</p>
                    <p className="mt-1 flex items-center gap-1.5">
                      <Webhook className="h-3.5 w-3.5" />
                      Meta webhook: {connection.webhookConfigured ? "Subscribed" : "Pending subscription"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canManageTemplates && (
                      <Button variant="outline" onClick={() => void handleTemplateSync()} disabled={syncingTemplates || busy || loading}>
                        {syncingTemplates ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                        Sync Meta Templates
                      </Button>
                    )}
                    <Button variant="outline" onClick={() => void handleTest()} disabled={busy || loading}>
                      {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                      Test
                    </Button>
                    <Button variant="outline" onClick={() => setReconnectMode(true)} disabled={busy || loading}>
                      Reconnect
                    </Button>
                    <Button variant="outline" onClick={() => void handleDisconnect()} disabled={busy || loading}>
                      <Unplug className="h-4 w-4" />
                      Disconnect
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                {/* 2 Onboarding Options */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setOnboardingChoice("EXISTING_NUMBER")}
                    className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                      onboardingChoice === "EXISTING_NUMBER"
                        ? "border-[#075B55] bg-[#E8F3EF]"
                        : "border-[#E4EAE5] bg-white hover:bg-[#FAFBF9]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Smartphone className="h-5 w-5 text-[#075B55]" />
                      <Badge variant="success">Recommended</Badge>
                    </div>
                    <p className="mt-2 text-sm font-bold text-[#202C2B]">
                      1. Connect Existing WhatsApp Business Number
                    </p>
                    <p className="mt-1 text-xs text-[#6B7A74]">
                      Supports Meta WhatsApp Business App Coexistence where eligible so you can keep chatting on your phone app while VYQORA automates reminders.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOnboardingChoice("NEW_NUMBER")}
                    className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                      onboardingChoice === "NEW_NUMBER"
                        ? "border-[#075B55] bg-[#E8F3EF]"
                        : "border-[#E4EAE5] bg-white hover:bg-[#FAFBF9]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Sparkles className="h-5 w-5 text-[#075B55]" />
                      <Badge variant="neutral">Cloud API</Badge>
                    </div>
                    <p className="mt-2 text-sm font-bold text-[#202C2B]">
                      2. Connect New WhatsApp Business Number
                    </p>
                    <p className="mt-1 text-xs text-[#6B7A74]">
                      Register a fresh SIM/virtual business number directly with Meta Cloud API and verify it with a 6-digit registration PIN.
                    </p>
                  </button>
                </div>

                {onboardingChoice === "EXISTING_NUMBER" && (
                  <label className="flex items-center gap-2.5 rounded-xl border border-[#CFE2DA] bg-[#F2F8F5] px-4 py-3 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={coexistenceToggle}
                      onChange={(e) => setCoexistenceToggle(e.target.checked)}
                      className="h-4 w-4 accent-[#075B55]"
                    />
                    <div>
                      <span className="font-semibold text-[#202C2B]">
                        Enable Meta WhatsApp Business App Coexistence
                      </span>
                      <p className="text-[11px] text-[#6B7A74]">
                        Allows eligible SMB accounts to share their number between the mobile WhatsApp Business App and VYQORA Cloud API.
                      </p>
                    </div>
                  </label>
                )}

                <div className="space-y-4 rounded-lg border border-dashed border-[#A8D5C8] bg-[#E8F3EF]/50 p-5">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#075B55]" />
                    <div>
                      <p className="text-sm font-semibold text-[#202C2B]">Official Meta Embedded Signup</p>
                      <p className="mt-1 text-xs leading-relaxed text-[#84918D]">
                        Authorize your WABA in Meta&apos;s secure popup. VYQORA exchanges the authorization code server-side, subscribes webhooks, and encrypts your token at rest.
                      </p>
                    </div>
                  </div>

                  {embeddedSignupAvailable ? (
                    <div className="max-w-sm space-y-3">
                      {!(onboardingChoice === "EXISTING_NUMBER" && coexistenceToggle) && (
                        <div className="space-y-1">
                          <Label htmlFor="whatsapp-registration-pin">Cloud API two-step PIN (6 digits)</Label>
                          <Input
                            id="whatsapp-registration-pin"
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            maxLength={6}
                            autoComplete="off"
                            value={registrationPin}
                            onChange={(event) => setRegistrationPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                          />
                        </div>
                      )}
                      <div className="flex gap-2">
                        <Button
                          onClick={() => void handleEmbeddedSignup()}
                          disabled={
                            busy ||
                            loading ||
                            (!(onboardingChoice === "EXISTING_NUMBER" && coexistenceToggle) &&
                              registrationPin.length !== 6)
                          }
                        >
                          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MessageSquareText className="h-4 w-4" />}
                          {onboardingChoice === "EXISTING_NUMBER"
                            ? "Launch Embedded Signup (Existing Number)"
                            : "Launch Embedded Signup (New Number)"}
                        </Button>
                        {reconnectMode && (
                          <Button type="button" variant="outline" onClick={() => setReconnectMode(false)}>
                            Cancel
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs text-[#84918D]">
                        Meta Embedded Signup requires <code className="font-mono">NEXT_PUBLIC_META_APP_ID</code>, <code className="font-mono">NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID</code>, and server-side Meta credentials.
                      </p>
                      {devManualMode && (
                        <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                          <p className="text-xs font-semibold text-amber-900">Development / QA Verification Onboarding</p>
                          <Button variant="outline" onClick={() => setManualOpen((open) => !open)}>
                            {manualOpen ? "Hide manual fields" : "Open manual Meta credential onboarding"}
                          </Button>
                          {manualOpen && (
                            <form onSubmit={handleManualConnect} className="grid gap-3 sm:grid-cols-2">
                              <div className="space-y-1">
                                <Label>Business ID (optional)</Label>
                                <Input value={manualBusinessId} onChange={(e) => setManualBusinessId(e.target.value)} />
                              </div>
                              <div className="space-y-1">
                                <Label>WABA ID *</Label>
                                <Input value={manualWabaId} onChange={(e) => setManualWabaId(e.target.value)} required />
                              </div>
                              <div className="space-y-1">
                                <Label>Phone Number ID *</Label>
                                <Input value={manualPhoneId} onChange={(e) => setManualPhoneId(e.target.value)} required />
                              </div>
                              <div className="space-y-1">
                                <Label>Display Phone (optional)</Label>
                                <Input value={manualDisplayPhone} onChange={(e) => setManualDisplayPhone(e.target.value)} />
                              </div>
                              <div className="space-y-1 sm:col-span-2">
                                <Label>Meta Access Token *</Label>
                                <Input
                                  type="password"
                                  autoComplete="new-password"
                                  value={manualToken}
                                  onChange={(e) => setManualToken(e.target.value)}
                                  required
                                />
                              </div>
                              <Button type="submit" disabled={busy} className="sm:col-span-2">
                                {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                                Verify and Connect
                              </Button>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right Column: Wallet Balance & Messaging Telemetry */}
        <div className="space-y-4">
          <Card className="border-[#CFE2DA]">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">WhatsApp Credit Wallet</CardTitle>
                <Coins className="h-5 w-5 text-[#075B55]" />
              </div>
              <CardDescription>Prepaid VYQORA messaging credits &amp; Meta usage ledger</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="rounded-xl border border-[#CFE2DA] bg-[#E8F3EF] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#075B55]">
                  Available Credits
                </p>
                <p className="mt-1 text-3xl font-extrabold text-[#075B55] tabular-nums">
                  {wallet ? wallet.balanceCredits.toLocaleString("en-IN") : "—"}
                </p>
                <p className="mt-1 text-[11px] text-[#6B7A74]">
                  Utility: {wallet?.utilityCostCredits ?? 1} cr · Marketing: {wallet?.marketingCostCredits ?? 2} cr
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-[#E4EAE5] p-2.5">
                  <p className="text-[#84918D]">Total Credited</p>
                  <p className="font-bold text-[#202C2B] tabular-nums">{wallet?.totalCredited ?? 0}</p>
                </div>
                <div className="rounded-lg border border-[#E4EAE5] p-2.5">
                  <p className="text-[#84918D]">Credits Used</p>
                  <p className="font-bold text-[#202C2B] tabular-nums">{wallet?.totalDebited ?? 0}</p>
                </div>
              </div>

              {walletSummary?.recentTransactions.length ? (
                <div className="border-t border-[#EEF2EA] pt-2.5 space-y-1.5">
                  <p className="font-semibold text-[#202C2B]">Recent Wallet Activity</p>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {walletSummary.recentTransactions.slice(0, 5).map((t) => (
                      <div key={t.id} className="flex items-center justify-between rounded-lg bg-[#FAFBF9] px-2.5 py-1.5 text-[11px]">
                        <div className="min-w-0 pr-2">
                          <p className="truncate font-medium text-[#202C2B]">{t.reason}</p>
                          <p className="text-[#84918D]">{new Date(t.createdAt).toLocaleDateString("en-IN")}</p>
                        </div>
                        <span
                          className={`font-bold tabular-nums ${
                            t.type === "TOPUP" || t.type === "REFUND" ? "text-[#27845C]" : "text-[#D96C6C]"
                          }`}
                        >
                          {t.type === "TOPUP" || t.type === "REFUND" ? "+" : "-"}
                          {t.amountCredits}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Delivery Counts</CardTitle>
              <CardDescription>Live outbound counts for this gym</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {[
                ["Outbound Sent", stats?.totalOutbound],
                ["Delivered", stats?.delivered],
                ["Read", stats?.read],
                ["Pending", stats?.pending],
                ["Failed", stats?.failed],
                ["Approved Templates", approvedTemplates],
              ].map(([label, count]) => (
                <div key={String(label)} className="flex items-center justify-between border-b border-[#EEF2EA] pb-2 text-xs last:border-0">
                  <span className="text-[#84918D]">{label}</span>
                  <span className="font-semibold tabular-nums text-[#202C2B]">{loading ? "…" : count ?? 0}</span>
                </div>
              ))}
              <Button variant="ghost" className="w-full" onClick={() => void refresh()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                Refresh Status
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Send Test WhatsApp Message</CardTitle>
              <CardDescription>
                Verify live Meta Cloud API delivery to your mobile number (e.g. hello_world)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSendTestMessage} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label htmlFor="wa-test-phone">Recipient Mobile Number</Label>
                  <Input
                    id="wa-test-phone"
                    value={testRecipient}
                    onChange={(e) => setTestRecipient(e.target.value)}
                    placeholder="+9198XXXXXXXX"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="wa-test-tpl">Template Name</Label>
                    <Input
                      id="wa-test-tpl"
                      value={testTemplateName}
                      onChange={(e) => setTestTemplateName(e.target.value)}
                      placeholder="hello_world"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="wa-test-lang">Language</Label>
                    <Input
                      id="wa-test-lang"
                      value={testLang}
                      onChange={(e) => setTestLang(e.target.value)}
                      placeholder="en_US"
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={sendingTest || loading}>
                  {sendingTest ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MessageSquareText className="h-4 w-4" />}
                  {sendingTest ? "Sending via Meta Cloud API..." : "Send Test Message"}
                </Button>
                {testResult && (
                  <div className="rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] p-2.5 text-[11px] text-[#075B55]">
                    <p className="font-bold">Accepted ({testResult.status})</p>
                    <p className="font-mono break-all">wamid: {testResult.metaMessageId}</p>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
