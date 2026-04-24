import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import colors from '@/constants/colors';

export default function TermsScreen() {
  const insets = useSafeAreaInsets();
  
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Terms of Service', headerStyle: { backgroundColor: colors.background } }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 20 }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.heading}>Terms of Service</Text>
        <Text style={styles.date}>Last updated: March 24, 2026</Text>
        
        <Text style={styles.sectionTitle}>1. Acceptance of Terms</Text>
        <Text style={styles.paragraph}>
          By accessing and using the CivicSankalp application (&quot;App&quot;), you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use the App.
        </Text>

        <Text style={styles.sectionTitle}>2. Purpose of the App</Text>
        <Text style={styles.paragraph}>
          CivicSankalp is designed to facilitate the reporting of civic issues (such as potholes, garbage, broken streetlights) to appropriate municipal authorities. The App relies on community participation to improve urban infrastructure.
        </Text>

        <Text style={styles.sectionTitle}>3. User Accounts & Data</Text>
        <Text style={styles.paragraph}>
          To submit a report, you must create a profile using your name. Your phone number is optional but recommended for follow-ups by authorities. You agree to provide accurate and complete information. You can delete your account and all associated data at any time via the Profile Settings.
        </Text>

        <Text style={styles.sectionTitle}>4. Acceptable Use</Text>
        <Text style={styles.paragraph}>
          You agree to report genuine civic issues only. You must not upload images or text that are:
          {'\n'}• Abusive, defamatory, or obscene.
          {'\n'}• Completely unrelated to civic issues (e.g., selfies, food).
          {'\n'}• Intended to spam or attack the system.
          {'\n'}Violation of these rules may result in immediate account termination and permanent ban.
        </Text>

        <Text style={styles.sectionTitle}>5. Disclaimer of Warranties</Text>
        <Text style={styles.paragraph}>
          The App is provided &quot;as is&quot; and &quot;as available&quot;. We do not guarantee that issues reported will be resolved by the municipal authorities within a specific timeframe, or at all. The App simply acts as an intermediary communication platform.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: 24,
  },
  heading: {
    fontSize: 28,
    fontFamily: 'Inter_700Bold',
    color: colors.text,
    marginBottom: 8,
  },
  date: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    marginTop: 24,
    marginBottom: 12,
  },
  paragraph: {
    fontSize: 16,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    lineHeight: 24,
  },
});
