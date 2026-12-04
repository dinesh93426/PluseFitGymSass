import React, { useState } from 'react';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BRAND } from '@fitledger/shared';
import { DESIGN_TOKENS } from '@fitledger/ui';

type AppMode = 'STAFF' | 'MEMBER';

export default function App() {
  const [mode, setMode] = useState<AppMode>('STAFF');

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>{BRAND.productName}</Text>
        <Text style={styles.subtitle}>{BRAND.tagline}</Text>
        <View style={styles.modeRow}>
          <TouchableOpacity
            style={[styles.button, mode === 'STAFF' && styles.buttonActive]}
            onPress={() => setMode('STAFF')}
          >
            <Text style={[styles.buttonText, mode === 'STAFF' && styles.buttonTextActive]}>
              Staff / Owner Mode
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, mode === 'MEMBER' && styles.buttonActive]}
            onPress={() => setMode('MEMBER')}
          >
            <Text style={[styles.buttonText, mode === 'MEMBER' && styles.buttonTextActive]}>
              Member Mode
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.caption}>
          Active shell: {mode}. Offline check-in queue &amp; flows arrive in M4–M8.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DESIGN_TOKENS.colors.light.background,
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
    marginTop: 8,
    fontSize: 15,
    color: DESIGN_TOKENS.colors.light.mutedForeground,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  button: {
    flex: 1,
    minHeight: DESIGN_TOKENS.touchTargetMinPx,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.colors.light.border,
    paddingHorizontal: 12,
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
  caption: {
    marginTop: 16,
    fontSize: 13,
    color: DESIGN_TOKENS.colors.light.mutedForeground,
  },
});

