import React from 'react';
import { View, Text, StyleSheet, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import colors from '@/constants/colors';
import { getReportById, getStatusUpdates } from '@/lib/data-store';
import { getCategoryInfo, STATUS_LABELS } from '@/constants/categories';
import StatusBadge from '@/components/StatusBadge';
import CategoryIcon from '@/components/CategoryIcon';
import StatusTimeline from '@/components/StatusTimeline';
import { Image } from 'expo-image';
import { useAuth } from '@/lib/auth-context';
import { WithdrawButton } from '@/app/(tabs)/my-reports';

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function InfoRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={infoStyles.row}>
      <MaterialCommunityIcons name={icon as any} size={18} color={colors.textSecondary} />
      <View style={infoStyles.content}>
        <Text style={infoStyles.label}>{label}</Text>
        <Text style={infoStyles.value}>{value}</Text>
      </View>
    </View>
  );
}

const infoStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingVertical: 10 },
  content: { flex: 1 },
  label: { fontSize: 11, fontFamily: 'Inter_400Regular', color: colors.textTertiary, marginBottom: 2 },
  value: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.text, lineHeight: 20 },
});

export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: report } = useQuery({
    queryKey: ['report', id],
    queryFn: () => getReportById(id),
    enabled: !!id,
    staleTime: 0,
  });

  const { data: updates = [] } = useQuery({
    queryKey: ['statusUpdates', id],
    queryFn: () => getStatusUpdates(id),
    enabled: !!id,
    staleTime: 0,
  });

  if (!report) {
    return (
      <View style={styles.loading}>
        <MaterialCommunityIcons name="file-document-outline" size={48} color={colors.textTertiary} />
        <Text style={styles.loadingText}>Loading report...</Text>
      </View>
    );
  }

  const catInfo = getCategoryInfo(report.category);
  const priorityColor = report.priority >= 8 ? colors.error : report.priority >= 6 ? '#F59E0B' : colors.accent;
  const isOwner = user?.id && report.reporterId === user.id;

  const handleWithdrawn = () => {
    qc.invalidateQueries({ queryKey: ['myReports'] });
    qc.invalidateQueries({ queryKey: ['reports'] });
    router.back();
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={detailStyles.statusHeader}>
        <StatusBadge status={report.status} size="large" />
        <View style={detailStyles.rightBadges}>
          {report.isEmergency && (
            <View style={detailStyles.urgentBadge}>
              <MaterialCommunityIcons name="alert-circle" size={13} color="#fff" />
              <Text style={detailStyles.urgentText}>Urgent</Text>
            </View>
          )}
          <View style={detailStyles.priorityBadge}>
            <View style={[detailStyles.priorityDot, { backgroundColor: priorityColor }]} />
            <Text style={[detailStyles.priority, { color: priorityColor }]}>Priority {report.priority}/10</Text>
          </View>
        </View>
      </View>

      <Text style={detailStyles.title}>{report.title}</Text>

      <View style={detailStyles.categoryRow}>
        <CategoryIcon category={report.category} size={18} />
        <Text style={detailStyles.categoryLabel}>{catInfo.label}</Text>
        <Text style={detailStyles.dot}>  ·  </Text>
        <Text style={detailStyles.dateLabel}>{formatDate(report.createdAt)}</Text>
      </View>

      {(report.aiSummary || (report.aiTags && report.aiTags.length > 0)) && (
        <View style={detailStyles.aiCard}>
          <View style={detailStyles.aiHeader}>
            <MaterialCommunityIcons name="robot-outline" size={16} color={colors.accent} />
            <Text style={detailStyles.aiTitle}>AI Analysis</Text>
          </View>
          {report.aiSummary ? (
            <Text style={detailStyles.aiSummary}>{report.aiSummary}</Text>
          ) : null}
          {report.aiPriorityReason ? (
            <Text style={detailStyles.aiReason}>{report.aiPriorityReason}</Text>
          ) : null}
          {report.aiTags && report.aiTags.length > 0 && (
            <View style={detailStyles.tagsRow}>
              {report.aiTags.map((tag, i) => (
                <View key={i} style={detailStyles.tag}>
                  <Text style={detailStyles.tagText}>{tag}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      <Text style={detailStyles.description}>{report.description}</Text>

      {report.imageUris.length > 0 && (
        <View style={detailStyles.imageSection}>
          <Text style={detailStyles.sectionTitle}>Photos</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={detailStyles.imageScroll}>
            {report.imageUris.map((uri, i) => (
              <Image key={i} source={{ uri }} style={detailStyles.image} contentFit="cover" />
            ))}
          </ScrollView>
        </View>
      )}

      <View style={detailStyles.infoSection}>
        <Text style={detailStyles.sectionTitle}>Details</Text>
        <View style={detailStyles.infoCard}>
          <InfoRow icon="map-marker-outline" label="Location" value={report.address} />
          <View style={detailStyles.separator} />
          <InfoRow icon="account-outline" label="Reported by" value={report.reporterName} />
          <View style={detailStyles.separator} />
          <InfoRow icon="calendar-outline" label="Reported on" value={formatDate(report.createdAt)} />
          {report.resolvedAt && (
            <>
              <View style={detailStyles.separator} />
              <InfoRow icon="check-circle-outline" label="Resolved on" value={formatDate(report.resolvedAt)} />
            </>
          )}
          <View style={detailStyles.separator} />
          <InfoRow icon="map-marker-radius-outline" label="Coordinates" value={`${report.latitude.toFixed(6)}, ${report.longitude.toFixed(6)}`} />
        </View>
      </View>

      {isOwner && user?.id && (
        <View style={detailStyles.ownerSection}>
          <Text style={detailStyles.sectionTitle}>Your Report</Text>
          <View style={detailStyles.ownerCard}>
            <Text style={detailStyles.ownerNote}>
              {report.status === 'pending'
                ? 'This report is awaiting review. You can withdraw it within 24 hours of submission.'
                : `Status: ${STATUS_LABELS[report.status]}. Reports that have been reviewed cannot be withdrawn.`}
            </Text>
            <WithdrawButton
              report={report}
              userId={user.id}
              onWithdrawn={handleWithdrawn}
              compact
            />
          </View>
        </View>
      )}

      <View style={detailStyles.timelineSection}>
        <Text style={detailStyles.sectionTitle}>Status Timeline</Text>
        <View style={detailStyles.timelineCard}>
          <StatusTimeline updates={updates} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, gap: 12 },
  loadingText: { fontSize: 15, fontFamily: 'Inter_400Regular', color: colors.textSecondary },
});

const detailStyles = StyleSheet.create({
  statusHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  rightBadges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  urgentBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.error, borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  urgentText: { fontSize: 11, fontFamily: 'Inter_700Bold', color: '#fff' },
  priorityBadge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  priorityDot: { width: 7, height: 7, borderRadius: 4 },
  priority: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  title: { fontSize: 22, fontFamily: 'Inter_700Bold', color: colors.text, lineHeight: 30, marginBottom: 10 },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 },
  categoryLabel: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: colors.textSecondary },
  dot: { color: colors.textTertiary },
  dateLabel: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textTertiary },
  aiCard: {
    backgroundColor: colors.accent + '0D', borderRadius: 12, padding: 14, marginBottom: 20,
    borderWidth: 1, borderColor: colors.accent + '25',
  },
  aiHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  aiTitle: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: colors.accent, textTransform: 'uppercase', letterSpacing: 0.5 },
  aiSummary: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.text, lineHeight: 21, marginBottom: 4 },
  aiReason: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textSecondary, lineHeight: 18, marginBottom: 8 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { backgroundColor: colors.accent + '18', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 11, fontFamily: 'Inter_600SemiBold', color: colors.accent },
  description: { fontSize: 15, fontFamily: 'Inter_400Regular', color: colors.text, lineHeight: 24, marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', color: colors.text, marginBottom: 12 },
  imageSection: { marginBottom: 24 },
  imageScroll: { gap: 10 },
  image: { width: 200, height: 150, borderRadius: 12, backgroundColor: colors.surfaceSecondary },
  infoSection: { marginBottom: 24 },
  infoCard: {
    backgroundColor: colors.surface, borderRadius: 14, padding: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1,
  },
  separator: { height: 1, backgroundColor: colors.borderLight, marginVertical: 2 },
  ownerSection: { marginBottom: 24 },
  ownerCard: {
    backgroundColor: colors.surface, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: colors.border,
  },
  ownerNote: { fontSize: 13, fontFamily: 'Inter_400Regular', color: colors.textSecondary, lineHeight: 19 },
  timelineSection: { marginBottom: 16 },
  timelineCard: {
    backgroundColor: colors.surface, borderRadius: 14, padding: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1,
  },
});
