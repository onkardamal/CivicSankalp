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

function WithdrawButton({ report, userId, onWithdrawn }: { report: Report; userId: string; onWithdrawn: () => void }) {
  const ageMs = Date.now() - new Date(report.createdAt).getTime();
  const canWithdraw = report.status === 'pending' && ageMs < 24 * 60 * 60 * 1000;
  if (!canWithdraw) return null;

  const handleWithdraw = () => {
    Alert.alert(
      'Withdraw Report',
      'Are you sure you want to withdraw this report? This will delete it permanently and reverse the points awarded.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Withdraw',
          style: 'destructive',
          onPress: async () => {
            try {
              if (Platform.OS !== 'web') {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              }
              await withdrawReport(report.id, userId);
              onWithdrawn();
            } catch (e: any) {
              Alert.alert('Error', e?.message || 'Failed to withdraw report. Please try again.');
            }
          },
        },
      ]
    );
  };

  return (
    <Pressable
      style={({ pressed }) => [withdrawStyles.btn, pressed && withdrawStyles.btnPressed]}
      onPress={handleWithdraw}
    >
      <MaterialCommunityIcons name="delete-outline" size={14} color={colors.error} />
      <Text style={withdrawStyles.text}>Withdraw</Text>
    </Pressable>
  );
}

const withdrawStyles = StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 8, borderWidth: 1, borderColor: colors.error + '40',
    backgroundColor: colors.error + '08',
    marginHorizontal: 16, marginTop: -4, marginBottom: 12,
    alignSelf: 'flex-end',
  },
  btnPressed: { opacity: 0.7 },
  text: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: colors.error },
});

export default function MyReportsScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [filter, setFilter] = useState<IssueStatus | 'all'>('all');
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const qc = useQueryClient();

  const { data: reports = [], isLoading, refetch } = useQuery({
    queryKey: ['myReports', user?.id],
    queryFn: () => getMyReports(user?.id || ''),
    enabled: !!user?.id,
    staleTime: 0,
  });

  const filtered = filter === 'all' ? reports : reports.filter(r => r.status === filter);

  const handleWithdrawn = useCallback(() => {
    refetch();
    qc.invalidateQueries({ queryKey: ['reports'] });
  }, [refetch, qc]);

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
            {user?.id && (
              <WithdrawButton report={item} userId={user.id} onWithdrawn={handleWithdrawn} />
            )}
          </View>
        )}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={() => refetch()} tintColor={colors.primary} />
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
