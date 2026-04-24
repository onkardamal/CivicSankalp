import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, Pressable, Platform, KeyboardAvoidingView, ScrollView, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import colors, { shadows } from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { login } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [ward, setWard] = useState('');
  const [consented, setConsented] = useState(false);
  const [phoneConsent, setPhoneConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const qc = useQueryClient();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const needsPhoneConsent = phone.trim().length > 0;
  const canSubmit =
    name.trim().length > 0 && consented && (!needsPhoneConsent || phoneConsent);

  const handleStart = async () => {
    if (!name.trim()) return;
    if (!consented) {
      Alert.alert('Consent Required', 'Please agree to the terms before continuing.');
      return;
    }
    setLoading(true);
    try {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      await login(name.trim(), phone.trim(), ward.trim(), needsPhoneConsent ? phoneConsent : undefined);
      qc.invalidateQueries();
      router.replace('/(tabs)');
    } catch (e) {
      console.error(e);
      Alert.alert(
        'Could not continue',
        e instanceof Error ? e.message : 'Please check your connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient colors={[colors.primary, colors.primaryDark]} style={styles.container}>
      <KeyboardAvoidingView style={styles.keyboardView} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: (insets.top || webTopInset) + 40 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.iconCircle}>
            <MaterialCommunityIcons name="bullhorn-variant" size={44} color={colors.accent} />
          </View>

          <Text style={styles.appName}>CivicSankalp</Text>
          <Text style={styles.tagline}>Your voice for a better community</Text>

          <View style={styles.features}>
            {[
              { icon: 'camera', text: 'Report civic issues with photos' },
              { icon: 'map-marker-check', text: 'Auto-capture GPS location' },
              { icon: 'chart-line', text: 'Track status in real-time' },
              { icon: 'star-four-points', text: 'Earn impact points' },
            ].map((f, i) => (
              <View key={i} style={styles.featureRow}>
                <MaterialCommunityIcons name={f.icon as any} size={20} color={colors.accentLight} />
                <Text style={styles.featureText}>{f.text}</Text>
              </View>
            ))}
          </View>

          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="Your full name *"
              placeholderTextColor="rgba(255,255,255,0.4)"
              value={name}
              onChangeText={setName}
            />
            <View style={styles.inputGroup}>
              <TextInput
                style={styles.input}
                placeholder="Phone number (optional)"
                placeholderTextColor="rgba(255,255,255,0.4)"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
              <Text style={styles.inputNote}>Used only for status update notifications. We do not share your number.</Text>
            </View>

            {needsPhoneConsent ? (
              <Pressable
                style={styles.consentRow}
                onPress={() => setPhoneConsent((p) => !p)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: phoneConsent }}
              >
                <View style={[styles.checkbox, phoneConsent && styles.checkboxChecked]}>
                  {phoneConsent && <MaterialCommunityIcons name="check" size={14} color="#fff" />}
                </View>
                <Text style={styles.consentText}>
                  I consent to CivicSankalp storing my phone number for status notifications, as described in the{' '}
                  <Text style={styles.consentLink} onPress={() => router.push('/privacy' as any)}>Privacy Policy</Text>.
                </Text>
              </Pressable>
            ) : null}
            <TextInput
              style={styles.input}
              placeholder="Ward / locality (optional)"
              placeholderTextColor="rgba(255,255,255,0.4)"
              value={ward}
              onChangeText={setWard}
            />

            <Pressable
              style={styles.consentRow}
              onPress={() => setConsented(prev => !prev)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: consented }}
            >
              <View style={[styles.checkbox, consented && styles.checkboxChecked]}>
                {consented && <MaterialCommunityIcons name="check" size={14} color="#fff" />}
              </View>
              <Text style={styles.consentText}>
                I agree to CivicSankalp&apos;s{' '}
                <Text style={styles.consentLink} onPress={() => router.push('/terms' as any)}>Terms</Text>
                {' '}and{' '}
                <Text style={styles.consentLink} onPress={() => router.push('/privacy' as any)}>Privacy Policy</Text>
              </Text>
            </Pressable>

            <Pressable
              testID="get-started-button"
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.startButton,
                !canSubmit && styles.startDisabled,
                pressed && canSubmit && styles.startPressed,
              ]}
              onPress={handleStart}
              disabled={!canSubmit || loading}
            >
              <Text style={styles.startText}>{loading ? 'Setting up...' : 'Get Started'}</Text>
              <MaterialCommunityIcons name="arrow-right" size={20} color="#fff" />
            </Pressable>
          </View>

          <Text style={[styles.footer, { paddingBottom: (insets.bottom || (Platform.OS === 'web' ? 34 : 0)) + 24 }]}>
            Your data is stored in a secure cloud database and used only to process civic reports.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  keyboardView: { flex: 1 },
  content: {
    paddingHorizontal: 28,
    alignItems: 'center',
    paddingBottom: 24,
  },
  iconCircle: {
    width: 88, height: 88, borderRadius: 44,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 20,
  },
  appName: { fontSize: 32, fontFamily: 'Inter_700Bold', color: '#fff', marginBottom: 6 },
  tagline: { fontSize: 15, fontFamily: 'Inter_400Regular', color: 'rgba(255,255,255,0.6)', marginBottom: 28 },
  features: { width: '100%', gap: 12, marginBottom: 28 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  featureText: { fontSize: 14, fontFamily: 'Inter_400Regular', color: 'rgba(255,255,255,0.8)' },
  form: { width: '100%', gap: 12 },
  inputGroup: { gap: 4 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 18, paddingVertical: 16,
    fontSize: 16, fontFamily: 'Inter_400Regular',
    color: '#fff',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
  },
  inputNote: {
    fontSize: 11, fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.45)',
    paddingHorizontal: 4,
  },
  consentRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  checkbox: {
    width: 20, height: 20, borderRadius: 5,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0, marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  consentText: {
    flex: 1, fontSize: 13, fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.75)', lineHeight: 19,
  },
  consentLink: {
    color: colors.accentLight,
    fontFamily: 'Inter_600SemiBold',
    textDecorationLine: 'underline',
  },
  startButton: {
    backgroundColor: colors.accent,
    borderRadius: 14, paddingVertical: 16,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, marginTop: 4,
    ...shadows.accent(colors.accent),
  },
  startDisabled: { opacity: 0.45 },
  startPressed: { transform: [{ scale: 0.98 }] },
  startText: { color: '#fff', fontSize: 17, fontFamily: 'Inter_600SemiBold' },
  footer: {
    textAlign: 'center', fontSize: 11, fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.35)', paddingHorizontal: 16, marginTop: 20, lineHeight: 17,
  },
});
