import React, { useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, RefreshControl, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import colors from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';
import { getAllReports } from '@/lib/data-store';
import { Report } from '@/lib/types';
import ReportCard from '@/components/ReportCard';

function StatsCard({ icon, label, value, color }: { icon: string; label: string; value: number; color: string }) {
  return (
    <View style={statsStyles.card}>
      <View style={[statsStyles.iconBg, { backgroundColor: color + '15' }]}>
        <MaterialCommunityIcons name={icon as any} size={20} color={color} />
      </View>
      <Text style={statsStyles.value}>{value}</Text>
      <Text style={statsStyles.label}>{label}</Text>
    </View>
  );
}

const statsStyles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  iconBg: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  value: {
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
    color: colors.text,
  },
  label: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    marginTop: 2,
  },
});

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { user, refreshUser } = useAuth();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const { data: reports = [], isLoading, refetch } = useQuery({
    queryKey: ['reports'],
    queryFn: getAllReports,
    staleTime: 0,
  });

  const onRefresh = useCallback(async () => {
    await refreshUser();
    await refetch();
  }, [refreshUser, refetch]);

  const renderHeader = () => (
    <View>
      <LinearGradient
        colors={[colors.primary, colors.primaryLight]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[headerStyles.gradient, { paddingTop: (insets.top || webTopInset) + 16 }]}
      >
        <View style={headerStyles.topRow}>
          <View style={headerStyles.greeting}>
            <Text style={headerStyles.hello}>Namaste,</Text>
            <Text style={headerStyles.name}>{user?.fullName || 'Citizen'}</Text>
          </View>
          <View style={headerStyles.pointsBadge}>
            <MaterialCommunityIcons name="star-four-points" size={16} color="#FFD700" />
            <Text style={headerStyles.pointsText}>{user?.impactPoints || 0}</Text>
          </View>
        </View>

        <Text style={headerStyles.tagline}>
          Making our city better, one report at a time
        </Text>
      </LinearGradient>

      <View style={headerStyles.statsRow}>
        <StatsCard icon="file-document-outline" label="Reports" value={user?.totalReports || 0} color={colors.primary} />
        <StatsCard icon="check-decagram" label="Resolved" value={user?.resolvedReports || 0} color={colors.accent} />
        <StatsCard icon="star-four-points" label="Points" value={user?.impactPoints || 0} color="#FFD700" />
      </View>

      <View style={headerStyles.sectionHeader}>
        <Text style={headerStyles.sectionTitle}>Recent Reports</Text>
        <Text style={headerStyles.sectionCount}>{reports.length} total</Text>
      </View>
    </View>
  );

  const renderEmpty = () => {
    if (isLoading) {
      return (
        <View style={emptyStyles.container}>
          {[1, 2, 3].map(i => (
            <View key={i} style={emptyStyles.skeleton}>
              <View style={emptyStyles.skeletonHeader}>
                <View style={[emptyStyles.skeletonCircle, { opacity: 0.3 }]} />
                <View style={emptyStyles.skeletonLines}>
                  <View style={[emptyStyles.skeletonLine, { width: '60%', opacity: 0.3 }]} />
                  <View style={[emptyStyles.skeletonLine, { width: '40%', opacity: 0.2 }]} />
                </View>
              </View>
              <View style={[emptyStyles.skeletonLine, { width: '90%', opacity: 0.25 }]} />
              <View style={[emptyStyles.skeletonLine, { width: '70%', opacity: 0.2 }]} />
            </View>
          ))}
        </View>
      );
    }

    return (
      <View style={emptyStyles.empty}>
        <MaterialCommunityIcons name="clipboard-text-outline" size={48} color={colors.textTertiary} />
        <Text style={emptyStyles.emptyTitle}>No reports yet</Text>
        <Text style={emptyStyles.emptyText}>Be the first to report a civic issue in your area</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={reports}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ReportCard report={item} onPress={() => router.push({ pathname: '/report/[id]', params: { id: item.id } })} />
        )}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={onRefresh} tintColor={colors.primary} />
        }
        contentContainerStyle={[styles.list, { paddingBottom: Platform.OS === 'web' ? 34 + 84 : 100 }]}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!!reports.length || isLoading}
      />

      <Pressable
        style={({ pressed }) => [fabStyles.fab, pressed && fabStyles.fabPressed]}
        onPress={() => {
          if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          }
          router.push('/(tabs)/report');
        }}
      >
        <LinearGradient
          colors={[colors.accent, colors.accentDark]}
          style={fabStyles.fabGradient}
        >
          <Ionicons name="add" size={28} color="#fff" />
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  list: {
    flexGrow: 1,
  },
});

const headerStyles = StyleSheet.create({
  gradient: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  greeting: {
    flex: 1,
  },
  hello: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.7)',
    fontFamily: 'Inter_400Regular',
  },
  name: {
    fontSize: 24,
    color: '#fff',
    fontFamily: 'Inter_700Bold',
    marginTop: 2,
  },
  pointsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
  },
  pointsText: {
    color: '#fff',
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  tagline: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    marginTop: 4,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 16,
    marginTop: -20,
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
  },
  sectionCount: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
  },
});

const emptyStyles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 12,
  },
  skeleton: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 16,
    gap: 10,
  },
  skeletonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  skeletonCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceSecondary,
  },
  skeletonLines: {
    flex: 1,
    gap: 6,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.surfaceSecondary,
  },
  empty: {
    alignItems: 'center',
    padding: 48,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    textAlign: 'center',
  },
});

const fabStyles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    bottom: Platform.OS === 'web' ? 34 + 84 + 8 : 100,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  fabPressed: {
    transform: [{ scale: 0.92 }],
  },
  fabGradient: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
