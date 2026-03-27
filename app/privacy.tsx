import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import colors from '@/constants/colors';

export default function PrivacyScreen() {
  const insets = useSafeAreaInsets();
  
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Privacy Policy', headerStyle: { backgroundColor: colors.background } }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 20 }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.heading}>Privacy Policy</Text>
        <Text style={styles.date}>Last updated: March 24, 2026</Text>
        
        <Text style={styles.sectionTitle}>1. Data Collection</Text>
        <Text style={styles.paragraph}>
          CivicSankalp collects the following personal data to process civic issue reports:
          {'\n'}• Name and Optional Phone Number
          {'\n'}• Device Location (GPS coordinates) when submitting a report
          {'\n'}• Images captured/uploaded for reports
          {'\n'}• Ward/Locality information
        </Text>

        <Text style={styles.sectionTitle}>2. Data Storage & Security</Text>
        <Text style={styles.paragraph}>
          Your data is NOT just stored locally on your device. It is transmitted securely over HTTPS and stored in our cloud-hosted PostgreSQL database. We implement modern security practices to protect your data against unauthorized access.
        </Text>

        <Text style={styles.sectionTitle}>3. Use of Data</Text>
        <Text style={styles.paragraph}>
          The collected information is used exclusively to:
          {'\n'}• Display civic issues on a public map.
          {'\n'}• Enable municipal authorities to locate and resolve the reported issues.
          {'\n'}• Notify you of status updates regarding your reports.
          {'\n'}We do not sell, rent, or trade your personal information to any third parties for marketing purposes.
        </Text>

        <Text style={styles.sectionTitle}>4. Right to Erasure (DPDP Act Compliance)</Text>
        <Text style={styles.paragraph}>
          You have the right to request full deletion of your personal data. By navigating to Profile {'>'} Danger Zone {'>'} Delete Account, our system will permanently and securely wipe your profile, reports, votes, and comments from our servers.
        </Text>

        <Text style={styles.sectionTitle}>5. Third-Party Services</Text>
        <Text style={styles.paragraph}>
          We use automated AI (OpenAI) to generate brief text summaries of reports and validate that uploaded images depict civic issues. Limited report metadata (title, description, category, image payload) is sent to these services for processing. No identifiable user profile data is shared with the AI.
        </Text>

        <Text style={styles.sectionTitle}>6. Grievance Officer (India — IT Rules 2021)</Text>
        <Text style={styles.paragraph}>
          For questions or complaints about how we handle your personal data, contact the Grievance Officer at:{' '}
          {process.env.EXPO_PUBLIC_GRIEVANCE_EMAIL || 'grievance@civicsankalp.app'}
          {'\n\n'}We will acknowledge your concern within a reasonable time and work to resolve it in line with applicable law.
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
