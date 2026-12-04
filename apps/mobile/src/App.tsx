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
import { BRAND } from '@fitledger/shared';
import { DESIGN_TOKENS } from '@fitledger/ui';

type AppMode = 'STAFF' | 'MEMBER';

const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/v1';

interface AuthSession {
  accessToken: string;
  user: { fullName: string; phone: string };
  branches: Array<{ id: string; code: string; name: string }>;
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('STAFF');
  const [phone, setPhone] = useState('+919845011101');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);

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

      setSession({
        accessToken: json.accessToken,
        user: json.user ?? { fullName: 'Staff', phone },
        branches: meJson.branches ?? [],
      });
      setActiveBranchId(meJson.branches?.[0]?.id ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed');
    } finally {
      setLoading(false);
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
          ) : (
            <View style={styles.authBox}>
              <Text style={styles.welcome}>Signed in as {session.user.fullName}</Text>
              <Text style={styles.label}>Active Branch ({session.branches.length})</Text>
              {session.branches.map((b) => (
                <TouchableOpacity
                  key={b.id}
                  style={[styles.branchItem, activeBranchId === b.id && styles.branchActive]}
                  onPress={() => setActiveBranchId(b.id)}
                >
                  <Text style={styles.buttonText}>
                    {b.name} ({b.code})
                  </Text>
                </TouchableOpacity>
              ))}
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
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DESIGN_TOKENS.colors.light.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: DESIGN_TOKENS.spacing.xl,
  },
  card: {
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
    borderRadius: DESIGN_TOKENS.radii.lg,
    padding: DESIGN_TOKENS.spacing.xl,
    backgroundColor: DESIGN_TOKENS.colors.light.card,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: DESIGN_TOKENS.colors.light.foreground,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    color: DESIGN_TOKENS.colors.light.mutedForeground,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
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
  buttonText: {
    fontSize: 13,
    fontWeight: '600',
    color: DESIGN_TOKENS.colors.light.foreground,
  },
  buttonTextActive: {
    color: DESIGN_TOKENS.colors.light.primaryForeground,
  },
  authBox: {
    marginTop: 20,
    gap: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: DESIGN_TOKENS.colors.light.mutedForeground,
  },
  input: {
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
    borderRadius: DESIGN_TOKENS.radii.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  primaryBtn: {
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    backgroundColor: DESIGN_TOKENS.colors.light.primary,
    borderRadius: DESIGN_TOKENS.radii.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
  },
  primaryBtnText: {
    color: DESIGN_TOKENS.colors.light.primaryForeground,
    fontWeight: '600',
    fontSize: 15,
  },
  errorText: {
    marginTop: 12,
    color: DESIGN_TOKENS.colors.light.destructive,
    fontSize: 13,
  },
  welcome: {
    fontSize: 16,
    fontWeight: '700',
    color: DESIGN_TOKENS.colors.light.foreground,
  },
  branchItem: {
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
  },
  branchActive: {
    borderColor: DESIGN_TOKENS.colors.light.primary,
    backgroundColor: '#ECFDF5',
  },
  logoutBtn: {
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
    marginTop: 8,
  },
});
