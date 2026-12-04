import React, { useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BRAND, formatMinorMoney } from '@fitledger/shared';
import { DESIGN_TOKENS } from '@fitledger/ui';

type AppMode = 'STAFF' | 'MEMBER';
type StaffTab = 'KPI' | 'CHECKIN' | 'RENEW';

const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/v1';

interface OfflineCheckIn {
  offlineSyncId: string;
  memberId: string;
  method: 'MANUAL';
  checkedInAt: string;
}

interface AuthSession {
  accessToken: string;
  user: { fullName: string; phone: string };
  branches: Array<{ id: string; code: string; name: string }>;
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('STAFF');
  const [staffTab, setStaffTab] = useState<StaffTab>('KPI');
  const [phone, setPhone] = useState('+919845011101');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);

  // Staff M3/M4/M7 state
  const [kpis, setKpis] = useState<{ todayCollectionMinor: number; checkInsToday: number; totalDuesMinor: number } | null>(null);
  const [memberIdInput, setMemberIdInput] = useState('');
  const [planIdInput, setPlanIdInput] = useState('');
  const [amountMinorInput, setAmountMinorInput] = useState('499900');
  const [offlineQueue, setOfflineQueue] = useState<OfflineCheckIn[]>([]);

  // Member M8 state
  const [portalQr, setPortalQr] = useState<string | null>(null);

  const authHeaders = () => ({
    'Content-Type': 'application/json',
    ...(session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
  });

  const requestOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, purpose: 'LOGIN' }),
      });
      const json = (await res.json()) as { debugOtp?: string; message?: string };
      if (!res.ok) throw new Error(json.message ?? 'Unable to send OTP');
      if (json.debugOtp) setOtpCode(json.debugOtp);
      setOtpSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code: otpCode, purpose: 'LOGIN', deviceName: 'Expo Mobile' }),
      });
      const json = (await res.json()) as {
        accessToken?: string;
        user?: { fullName: string; phone: string };
        message?: string;
      };
      if (!res.ok || !json.accessToken) throw new Error(json.message ?? 'Verification failed');

      const meRes = await fetch(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${json.accessToken}` },
      });
      const meJson = (await meRes.json()) as {
        branches: Array<{ id: string; code: string; name: string }>;
      };

      const branchId = meJson.branches?.[0]?.id ?? null;
      setSession({
        accessToken: json.accessToken,
        user: json.user ?? { fullName: 'Staff', phone },
        branches: meJson.branches ?? [],
      });
      setActiveBranchId(branchId);

      // Load Owner KPIs & Member QR
      const dashRes = await fetch(
        `${API_BASE}/reports/dashboard${branchId ? `?branchId=${branchId}` : ''}`,
        { headers: { Authorization: `Bearer ${json.accessToken}` } },
      );
      if (dashRes.ok) {
        setKpis((await dashRes.json()) as { todayCollectionMinor: number; checkInsToday: number; totalDuesMinor: number });
      }
      const portalRes = await fetch(`${API_BASE}/portal/me`, {
        headers: { Authorization: `Bearer ${json.accessToken}` },
      });
      if (portalRes.ok) {
        const portalJson = (await portalRes.json()) as { qrToken?: string | null };
        setPortalQr(portalJson.qrToken ?? null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckIn = async () => {
    if (!activeBranchId || !memberIdInput.trim()) return;
    setError(null);
    setStatusMsg(null);
    const offlineItem: OfflineCheckIn = {
      offlineSyncId: `mob_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      memberId: memberIdInput.trim(),
      method: 'MANUAL',
      checkedInAt: new Date().toISOString(),
    };
    try {
      const res = await fetch(`${API_BASE}/attendance/check-in`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          branchId: activeBranchId,
          memberId: offlineItem.memberId,
          method: 'MANUAL',
          offlineSyncId: offlineItem.offlineSyncId,
        }),
      });
      const json = (await res.json()) as { allowed?: boolean; decision?: string; message?: string };
      if (!res.ok) throw new Error(json.message ?? 'Check-in failed');
      setStatusMsg(`Check-in result: ${json.decision}`);
    } catch {
      // Queue safely offline when network is unreachable
      setOfflineQueue((q) => [...q, offlineItem]);
      setStatusMsg('Network unavailable — check-in queued offline safely.');
    }
  };

  const syncOfflineQueue = async () => {
    if (!activeBranchId || offlineQueue.length === 0) return;
    const res = await fetch(`${API_BASE}/attendance/sync-offline`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ branchId: activeBranchId, items: offlineQueue }),
    });
    if (res.ok) {
      const count = offlineQueue.length;
      setOfflineQueue([]);
      setStatusMsg(`Synced ${count} offline check-in(s).`);
    }
  };

  const handleMobileRenewAndCollect = async () => {
    if (!activeBranchId || !memberIdInput.trim() || !planIdInput.trim()) return;
    setError(null);
    setStatusMsg(null);
    try {
      const renewRes = await fetch(`${API_BASE}/memberships/renew`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          branchId: activeBranchId,
          memberId: memberIdInput.trim(),
          planId: planIdInput.trim(),
          gapMode: 'FROM_TODAY',
        }),
      });
      if (!renewRes.ok) throw new Error('Renew failed');
      const amt = Number(amountMinorInput) || 499900;
      const invRes = await fetch(`${API_BASE}/billing/invoices`, {
        method: 'POST',
        headers: { ...authHeaders(), 'idempotency-key': `mob_inv_${Date.now()}` },
        body: JSON.stringify({
          branchId: activeBranchId,
          memberId: memberIdInput.trim(),
          items: [{ itemType: 'MEMBERSHIP', description: 'Mobile Renewal', quantity: 1, unitMinor: amt, taxRateBps: 1800, taxInclusive: true }],
          payments: [{ method: 'UPI', amountMinor: amt }],
        }),
      });
      const invJson = (await invRes.json()) as { invoice?: { invoiceNumber: string } };
      setStatusMsg(`Renewed & Paid! Invoice ${invJson.invoice?.invoiceNumber ?? ''}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Renew failed');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.card}>
          <Text style={styles.title}>{BRAND.productName}</Text>
          <Text style={styles.subtitle}>{BRAND.tagline}</Text>

          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[styles.button, mode === 'STAFF' && styles.buttonActive]}
              onPress={() => setMode('STAFF')}
            >
              <Text style={[styles.buttonText, mode === 'STAFF' && styles.buttonTextActive]}>
                Staff / Owner
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, mode === 'MEMBER' && styles.buttonActive]}
              onPress={() => setMode('MEMBER')}
            >
              <Text style={[styles.buttonText, mode === 'MEMBER' && styles.buttonTextActive]}>
                Member
              </Text>
            </TouchableOpacity>
          </View>

          {error && <Text style={styles.errorText}>{error}</Text>}
          {statusMsg && <Text style={styles.successText}>{statusMsg}</Text>}

          {!session ? (
            <View style={styles.authBox}>
              <Text style={styles.label}>Mobile Number (E.164)</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="+919845011101"
                style={styles.input}
              />
              {otpSent && (
                <>
                  <Text style={styles.label}>6-digit OTP</Text>
                  <TextInput
                    value={otpCode}
                    onChangeText={setOtpCode}
                    keyboardType="number-pad"
                    maxLength={6}
                    style={styles.input}
                  />
                </>
              )}
              <TouchableOpacity
                style={styles.primaryBtn}
                disabled={loading}
                onPress={otpSent ? verifyOtp : requestOtp}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {otpSent ? 'Verify & Sign In' : 'Send OTP'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          ) : mode === 'STAFF' ? (
            <View style={styles.authBox}>
              <Text style={styles.welcome}>
                {session.user.fullName} · Branch: {session.branches.find((b) => b.id === activeBranchId)?.code ?? '—'}
              </Text>

              <View style={styles.modeRow}>
                {(['KPI', 'CHECKIN', 'RENEW'] as const).map((tab) => (
                  <TouchableOpacity
                    key={tab}
                    style={[styles.button, staffTab === tab && styles.buttonActive]}
                    onPress={() => setStaffTab(tab)}
                  >
                    <Text style={[styles.buttonText, staffTab === tab && styles.buttonTextActive]}>
                      {tab}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {staffTab === 'KPI' && (
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiText}>
                    Today Collections: {formatMinorMoney(kpis?.todayCollectionMinor ?? 0, 'INR')}
                  </Text>
                  <Text style={styles.kpiText}>Check-ins Today: {kpis?.checkInsToday ?? 0}</Text>
                  <Text style={styles.kpiText}>
                    Open Dues: {formatMinorMoney(kpis?.totalDuesMinor ?? 0, 'INR')}
                  </Text>
                </View>
              )}

              {staffTab === 'CHECKIN' && (
                <View style={styles.authBox}>
                  <Text style={styles.label}>Member ID</Text>
                  <TextInput
                    value={memberIdInput}
                    onChangeText={setMemberIdInput}
                    placeholder="Member ID"
                    style={styles.input}
                  />
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleCheckIn}>
                    <Text style={styles.primaryBtnText}>Check In Member</Text>
                  </TouchableOpacity>
                  {offlineQueue.length > 0 && (
                    <TouchableOpacity style={styles.logoutBtn} onPress={syncOfflineQueue}>
                      <Text style={styles.buttonText}>
                        Sync {offlineQueue.length} Offline Check-in(s)
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {staffTab === 'RENEW' && (
                <View style={styles.authBox}>
                  <Text style={styles.label}>Member ID</Text>
                  <TextInput value={memberIdInput} onChangeText={setMemberIdInput} style={styles.input} />
                  <Text style={styles.label}>Plan ID</Text>
                  <TextInput value={planIdInput} onChangeText={setPlanIdInput} style={styles.input} />
                  <Text style={styles.label}>Amount (minor units)</Text>
                  <TextInput value={amountMinorInput} onChangeText={setAmountMinorInput} keyboardType="number-pad" style={styles.input} />
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleMobileRenewAndCollect}>
                    <Text style={styles.primaryBtnText}>Renew &amp; Collect UPI</Text>
                  </TouchableOpacity>
                </View>
              )}

              <TouchableOpacity
                style={styles.logoutBtn}
                onPress={() => {
                  setSession(null);
                  setOtpSent(false);
                }}
              >
                <Text style={styles.buttonText}>Sign out</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.authBox}>
              <Text style={styles.welcome}>Member Mode — {session.user.fullName}</Text>
              <Text style={styles.kpiText}>
                {portalQr ? `Rotating QR Token: ${portalQr}` : 'No linked member pass on this phone yet.'}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DESIGN_TOKENS.colors.light.background },
  scrollContent: { flexGrow: 1, justifyContent: 'center', padding: DESIGN_TOKENS.spacing.xl },
  card: {
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
    borderRadius: DESIGN_TOKENS.radii.lg,
    padding: DESIGN_TOKENS.spacing.xl,
    backgroundColor: DESIGN_TOKENS.colors.light.card,
  },
  title: { fontSize: 26, fontWeight: '700', color: DESIGN_TOKENS.colors.light.foreground },
  subtitle: { marginTop: 6, fontSize: 13, color: DESIGN_TOKENS.colors.light.mutedForeground },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  button: {
    flex: 1,
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
  },
  buttonActive: {
    backgroundColor: DESIGN_TOKENS.colors.light.primary,
    borderColor: DESIGN_TOKENS.colors.light.primary,
  },
  buttonText: { fontSize: 12, fontWeight: '600', color: DESIGN_TOKENS.colors.light.foreground },
  buttonTextActive: { color: DESIGN_TOKENS.colors.light.primaryForeground },
  authBox: { marginTop: 16, gap: 10 },
  label: { fontSize: 12, fontWeight: '600', color: DESIGN_TOKENS.colors.light.mutedForeground },
  input: {
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
    borderRadius: DESIGN_TOKENS.radii.md,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  primaryBtn: {
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    backgroundColor: DESIGN_TOKENS.colors.light.primary,
    borderRadius: DESIGN_TOKENS.radii.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: DESIGN_TOKENS.colors.light.primaryForeground, fontWeight: '600', fontSize: 14 },
  errorText: { marginTop: 10, color: DESIGN_TOKENS.colors.light.destructive, fontSize: 13 },
  successText: { marginTop: 10, color: DESIGN_TOKENS.colors.light.success, fontSize: 13 },
  welcome: { fontSize: 15, fontWeight: '700', color: DESIGN_TOKENS.colors.light.foreground },
  kpiBox: { gap: 6, padding: 12, borderRadius: 8, backgroundColor: DESIGN_TOKENS.colors.light.muted },
  kpiText: { fontSize: 13, fontWeight: '600', color: DESIGN_TOKENS.colors.light.foreground },
  logoutBtn: {
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
    marginTop: 6,
  },
});
