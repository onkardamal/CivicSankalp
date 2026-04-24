import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, RefreshControl, Platform, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import colors from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';
import { getMyReports, withdrawReport } from '@/lib/data-store';
import { IssueStatus, STATUS_LABELS } from '@/constants/categories';
import { Report } from '@/lib/types';
import ReportCard from '@/components/ReportCard';

const FILTER_OPTIONS: (IssueStatus | 'all')[] = ['all', 'pending', 'verified', 'in_progress', 'resolved', 'rejected'];

export function WithdrawButton({ report, userId, onWithdrawn, compact = false }: {
  report: Report;
  userId: string;
  onWithdrawn: () => void;
  compact?: boolean;
}) {
  const ageMs = Date.now() - new Date(report.createdAt).getTime();
  const canWithdraw = report.status === 'pending' && ageMs < 24 * 60 * 60 * 1000;
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!canWithdraw) return null;

  const handleInitial = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      Alert.alert(
        'Withdraw Report',
        'This will permanently delete the report and reverse the 5 points awarded. This cannot be undone.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Yes, Withdraw', style: 'destructive', onPress: handleConfirm },
        ]
      );
    } else {
      setConfirming(true);
    }
  };

  const handleConfirm = async () => {
    setLoading(true);
    setConfirming(false);
    try {
      await withdrawReport(report.id, userId);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      onWithdrawn();
    } catch (e: any) {
      const msg = e?.message || 'Failed to withdraw. Please try again.';
      if (Platform.OS !== 'web') {
        Alert.alert('Error', msg);
      } else {
        alert(msg);
      }
      setLoading(false);
    }
  };

  if (confirming) {
    return (
      <View style={[withdrawStyles.confirmRow, compact && withdrawStyles.confirmRowCompact]}>
        <Text style={withdrawStyles.confirmText}>Withdraw this report?</Text>
        <Pressable style={withdrawStyles.yesBtn} onPress={handleConfirm}>
          <Text style={withdrawStyles.yesBtnText}>{loading ? '...' : 'Yes'}</Text>
        </Pressable>
        <Pressable style={withdrawStyles.noBtn} onPress={() => setConfirming(false)}>
          <Text style={withdrawStyles.noBtnText}>No</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Pressable
      style={({ pressed }) => [
        withdrawStyles.btn,
        compact && withdrawStyles.btnCompact,
        pressed && withdrawStyles.btnPressed,
        loading && withdrawStyles.btnLoading,
      ]}
      onPress={handleInitial}
      disabled={loading}
    >
      <MaterialCommunityIcons name="delete-outline" size={14} color={colors.error} />
      <Text style={withdrawStyles.text}>{loading ? 'Withdrawing...' : 'Withdraw'}</Text>
    </Pressable>
  );
}

export const withdrawStyles = StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 8, borderWidth: 1, borderColor: colors.error + '40',
    backgroundColor: colors.error + '08',
    marginHorizontal: 16, marginTop: -6, marginBottom: 12,
    alignSelf: 'flex-end',
  },
  btnCompact: {
    marginHorizontal: 0, marginTop: 12, marginBottom: 0,
    alignSelf: 'flex-start',
  },
  btnPressed: { opacity: 0.7 },
  btnLoading: { opacity: 0.5 },
  text: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: colors.error },
  confirmRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginTop: -6, marginBottom: 12,
    alignSelf: 'flex-end',
  },
  confirmRowCompact: {
    marginHorizontal: 0, marginTop: 12, marginBottom: 0,
    alignSelf: 'flex-start',
  },
  confirmText: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.error, flex: 1 },
  yesBtn: {
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8,
    backgroundColor: colors.error,
  },
  yesBtnText: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: '#fff' },
  noBtn: {
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8,
    backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border,
  },
  noBtnText: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: colors.textSecondary },
});

export default function MyReportsScreen() {
  const insets = useSafeAreaInsets();
  const { user, userId } = useAuth();
  const [filter, setFilter] = useState<IssueStatus | 'all'>('all');
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const qc = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { data: reports = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['myReports', userId],
    queryFn: () => getMyReports(userId!),
    enabled: !!userId,
    staleTime: 0,
  });

  const filtered = filter === 'all' ? reports : reports.filter(r => r.status === filter);

  const handleWithdrawn = useCallback(() => {
    refetch();
    qc.invalidateQueries({ queryKey: ['reports'] });
  }, [refetch, qc]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refetch();
    } finally {
      setIsRefreshing(false);
    }
  }, [refetch]);

  const renderHeader = () => (
    <View style={[headerStyles.container, { paddingTop: (insets.top || webTopInset) + 8 }]}>
      <Text style={headerStyles.title}>My Reports</Text>
      <Text style={headerStyles.subtitle}>{reports.length} issues reported</Text>

      <FlatList
        horizontal
        data={FILTER_OPTIONS}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={headerStyles.filterList}
        renderItem={({ item }) => {
          const isActive = filter === item;
          const count = item === 'all' ? reports.length : reports.filter(r => r.status === item).length;
          return (
            <Pressable
              onPress={() => setFilter(item)}
              style={[headerStyles.filterChip, isActive && headerStyles.filterChipActive]}
            >
              <Text style={[headerStyles.filterText, isActive && headerStyles.filterTextActive]}>
                {item === 'all' ? 'All' : STATUS_LABELS[item]}
              </Text>
              <View style={[headerStyles.filterCount, isActive && headerStyles.filterCountActive]}>
                <Text style={[headerStyles.filterCountText, isActive && headerStyles.filterCountTextActive]}>
                  {count}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );

  const renderEmpty = () => {
    if (isLoading) {
      return (
        <View style={emptyStyles.container}>
          {[1, 2].map(i => (
            <View key={i} style={emptyStyles.skeleton}>
              <View style={[emptyStyles.skeletonLine, { width: '80%', opacity: 0.3 }]} />
              <View style={[emptyStyles.skeletonLine, { width: '60%', opacity: 0.2 }]} />
            </View>
          ))}
        </View>
      );
    }

    if (isError) {
      const msg = error instanceof Error ? error.message : 'Failed to load reports';
      return (
        <View style={emptyStyles.empty}>
          <MaterialCommunityIcons name="cloud-alert-outline" size={48} color={colors.textTertiary} />
          <Text style={emptyStyles.emptyTitle}>Couldn&apos;t load your reports</Text>
          <Text style={emptyStyles.emptyText}>{msg}</Text>
          <Pressable
            onPress={() => refetch()}
            style={({ pressed }) => [{ marginTop: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: colors.primary }, pressed && { opacity: 0.9 }]}
            accessibilityRole="button"
            accessibilityLabel="Retry loading my reports"
          >
            <Text style={{ color: '#fff', fontFamily: 'Inter_600SemiBold' }}>Try again</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={emptyStyles.empty}>
        <MaterialCommunityIcons name="file-document-edit-outline" size={48} color={colors.textTertiary} />
        <Text style={emptyStyles.emptyTitle}>
          {filter === 'all' ? 'No reports yet' : `No ${STATUS_LABELS[filter as IssueStatus].toLowerCase()} reports`}
        </Text>
        <Text style={emptyStyles.emptyText}>
          {filter === 'all' ? 'Start reporting civic issues to earn impact points' : 'Try changing the filter to see more reports'}
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View>
            <ReportCard report={item} onPress={() => router.push({ pathname: '/report/[id]', params: { id: item.id } })} />
            {item.isAnonymous ? (
              <View style={styles.anonymousChipWrap}>
                <View style={styles.anonymousChip}>
                  <MaterialCommunityIcons name="account-off-outline" size={12} color={colors.primaryLight} />
                  <Text style={styles.anonymousChipText}>Anonymous submission</Text>
                </View>
              </View>
            ) : null}
            {user?.id && (
              <WithdrawButton report={item} userId={user.id} onWithdrawn={handleWithdrawn} />
            )}
          </View>
        )}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={colors.primary} />
        }
        contentContainerStyle={[styles.list, { paddingBottom: Platform.OS === 'web' ? 34 + 84 + 20 : 120 }]}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!!filtered.length || isLoading}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { flexGrow: 1 },
  anonymousChipWrap: { paddingHorizontal: 16, marginTop: -6, marginBottom: 8 },
  anonymousChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary + '10',
    borderWidth: 1,
    borderColor: colors.primary + '33',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  anonymousChipText: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    color: colors.primaryLight,
  },
});

const headerStyles = StyleSheet.create({
  container: { paddingHorizontal: 20, marginBottom: 16 },
  title: { fontSize: 28, fontFamily: 'Inter_700Bold', color: colors.text },
  subtitle: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.textSecondary, marginTop: 4, marginBottom: 16 },
  filterList: { gap: 8, paddingRight: 20 },
  filterChip: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 20, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, gap: 6,
  },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { fontSize: 13, fontFamily: 'Inter_400Regular', color: colors.textSecondary },
  filterTextActive: { color: '#fff', fontFamily: 'Inter_600SemiBold' },
  filterCount: {
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, minWidth: 20, alignItems: 'center',
  },
  filterCountActive: { backgroundColor: 'rgba(255,255,255,0.2)' },
  filterCountText: { fontSize: 11, fontFamily: 'Inter_600SemiBold', color: colors.textSecondary },
  filterCountTextActive: { color: '#fff' },
});

const emptyStyles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  skeleton: { backgroundColor: colors.surface, borderRadius: 16, padding: 20, marginHorizontal: 16, gap: 10 },
  skeletonLine: { height: 12, borderRadius: 6, backgroundColor: colors.surfaceSecondary },
  empty: { alignItems: 'center', padding: 48, gap: 8 },
  emptyTitle: { fontSize: 17, fontFamily: 'Inter_600SemiBold', color: colors.text },
  emptyText: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.textSecondary, textAlign: 'center' },
});
