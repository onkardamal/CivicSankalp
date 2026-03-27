import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Platform,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import colors, { shadows } from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';
import { getLeaderboard } from '@/lib/data-store';
import { LeaderboardEntry } from '@/lib/types';
import LeaderboardItem from '@/components/LeaderboardItem';

function Podium({ leaders }: { leaders: LeaderboardEntry[] }) {
  if (leaders.length === 0) return null;

  if (leaders.length >= 3) {
    const top3 = leaders.slice(0, 3);
    return (
      <View style={podiumStyles.podium}>
        <View style={[podiumStyles.podiumItem, podiumStyles.second]}>
          <View style={podiumStyles.avatarSmall}>
            <MaterialCommunityIcons name="account" size={24} color={colors.primaryLight} />
          </View>
          <MaterialCommunityIcons name="medal" size={24} color="#C0C0C0" />
          <Text style={podiumStyles.podiumName} numberOfLines={1}>
            {top3[1].fullName}
          </Text>
          <Text style={podiumStyles.podiumPoints}>{top3[1].impactPoints} pts</Text>
        </View>

        <View style={[podiumStyles.podiumItem, podiumStyles.first]}>
          <View style={podiumStyles.crown}>
            <MaterialCommunityIcons name="crown" size={24} color="#FFD700" />
          </View>
          <View style={podiumStyles.avatarLarge}>
            <MaterialCommunityIcons name="account" size={32} color={colors.primary} />
          </View>
          <MaterialCommunityIcons name="medal" size={28} color="#FFD700" />
          <Text style={podiumStyles.podiumName} numberOfLines={1}>
            {top3[0].fullName}
          </Text>
          <Text style={podiumStyles.podiumPoints}>{top3[0].impactPoints} pts</Text>
        </View>

        <View style={[podiumStyles.podiumItem, podiumStyles.third]}>
          <View style={podiumStyles.avatarSmall}>
            <MaterialCommunityIcons name="account" size={24} color={colors.primaryLight} />
          </View>
          <MaterialCommunityIcons name="medal" size={24} color="#CD7F32" />
          <Text style={podiumStyles.podiumName} numberOfLines={1}>
            {top3[2].fullName}
          </Text>
          <Text style={podiumStyles.podiumPoints}>{top3[2].impactPoints} pts</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={podiumStyles.smallRow} accessibilityRole="list">
      {leaders.map((e, idx) => (
        <View
          key={e.id}
          style={podiumStyles.smallCard}
          accessibilityLabel={`Rank ${idx + 1}, ${e.fullName}, ${e.impactPoints} points`}
        >
          <Text style={podiumStyles.smallRank}>#{idx + 1}</Text>
          <MaterialCommunityIcons name="account-circle" size={36} color="rgba(255,255,255,0.9)" />
          <Text style={podiumStyles.smallName} numberOfLines={2}>
            {e.fullName}
          </Text>
          <Text style={podiumStyles.smallPts}>{e.impactPoints} pts</Text>
        </View>
      ))}
    </View>
  );
}

export default function LeaderboardScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const [refreshingManual, setRefreshingManual] = useState(false);

  const { data: leaders = [], isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['leaderboard'],
    queryFn: getLeaderboard,
  });

  const onRefresh = useCallback(async () => {
    setRefreshingManual(true);
    try {
      await refetch();
    } finally {
      setRefreshingManual(false);
    }
  }, [refetch]);

  const showRefresh = isFetching && !isPending;

  const renderHeader = () => (
    <View>
      <LinearGradient
        colors={[colors.primary, '#1a4a72']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[podiumStyles.gradient, { paddingTop: (insets.top || webTopInset) + 16 }]}
      >
        <Text style={podiumStyles.title}>Civic Heroes</Text>
        <Text style={podiumStyles.subtitle}>Top contributors making a difference</Text>

        {leaders.length === 0 && !isPending ? (
          <View style={podiumStyles.emptyHero}>
            <MaterialCommunityIcons name="trophy-outline" size={44} color="rgba(255,255,255,0.55)" />
            <Text style={podiumStyles.emptyTitle}>No rankings yet</Text>
            <Text style={podiumStyles.emptyDesc}>
              Report an issue to start earning impact points and appear on the board.
            </Text>
            <Pressable
              onPress={() => router.push('/(tabs)/report')}
              style={({ pressed }) => [podiumStyles.emptyCta, pressed && { opacity: 0.9 }]}
              accessibilityRole="button"
              accessibilityLabel="Submit a report"
            >
              <Text style={podiumStyles.emptyCtaText}>Submit a report</Text>
            </Pressable>
          </View>
        ) : (
          <Podium leaders={leaders} />
        )}
      </LinearGradient>

      <View style={podiumStyles.pointsInfo}>
        <View style={podiumStyles.pointsCard}>
          <MaterialCommunityIcons name="information-outline" size={18} color={colors.primaryLight} />
          <View style={podiumStyles.pointsDetails}>
            <Text style={podiumStyles.pointsTitle}>How points work</Text>
            <Text style={podiumStyles.pointsDesc}>
              +5 for reporting · +10 when verified · +25 when resolved
            </Text>
          </View>
        </View>
      </View>

      {leaders.length > 3 && <Text style={podiumStyles.restTitle}>All rankings</Text>}
    </View>
  );

  const rest = leaders.length > 3 ? leaders.slice(3) : [];

  if (isPending && leaders.length === 0) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color={colors.primary} accessibilityLabel="Loading leaderboard" />
        <Text style={styles.loadingText}>Loading leaderboard…</Text>
      </View>
    );
  }

  if (isError) {
    const msg = error instanceof Error ? error.message : 'Something went wrong';
    return (
      <View style={[styles.container, styles.centered]}>
        <MaterialCommunityIcons name="cloud-alert-outline" size={48} color={colors.textTertiary} />
        <Text style={styles.errorTitle}>Couldn&apos;t load leaderboard</Text>
        <Text style={styles.errorBody}>{msg}</Text>
        <Pressable
          onPress={() => refetch()}
          style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.9 }]}
          accessibilityRole="button"
          accessibilityLabel="Retry loading leaderboard"
        >
          <Text style={styles.retryBtnText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={rest}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <LeaderboardItem entry={item} isCurrentUser={item.id === user?.id} />
        )}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={
          leaders.length > 0 && leaders.length <= 3 ? (
            <View style={styles.shortListHint}>
              <Text style={styles.shortListHintText}>
                Full rankings appear here once more people join the leaderboard.
              </Text>
            </View>
          ) : null
        }
        refreshControl={
          <RefreshControl
            refreshing={showRefresh || refreshingManual}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={[styles.list, { paddingBottom: Platform.OS === 'web' ? 34 + 84 + 20 : 120 }]}
        showsVerticalScrollIndicator={false}
        accessibilityLabel="Leaderboard rankings"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    marginTop: 8,
  },
  errorTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    textAlign: 'center',
  },
  errorBody: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 8,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  retryBtnText: {
    color: '#fff',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
  },
  list: {
    flexGrow: 1,
  },
  shortListHint: {
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  shortListHintText: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: colors.textTertiary,
    textAlign: 'center',
    lineHeight: 18,
  },
});

const podiumStyles = StyleSheet.create({
  gradient: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  title: {
    fontSize: 28,
    fontFamily: 'Inter_700Bold',
    color: '#fff',
  },
  subtitle: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.6)',
    marginTop: 4,
    marginBottom: 24,
  },
  emptyHero: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 10,
    paddingHorizontal: 8,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    color: '#fff',
  },
  emptyDesc: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.65)',
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  emptyCta: {
    marginTop: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 14,
  },
  emptyCtaText: {
    color: '#fff',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
  },
  podium: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: 12,
  },
  smallRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 14,
    paddingBottom: 8,
  },
  smallCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 18,
    minWidth: 130,
    maxWidth: 160,
    gap: 6,
  },
  smallRank: {
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
    color: 'rgba(255,255,255,0.85)',
  },
  smallName: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
    color: '#fff',
    textAlign: 'center',
  },
  smallPts: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.7)',
  },
  podiumItem: {
    alignItems: 'center',
    gap: 4,
  },
  first: {
    marginBottom: 20,
  },
  second: {
    marginBottom: 0,
  },
  third: {
    marginBottom: 0,
  },
  crown: {
    marginBottom: 4,
  },
  avatarLarge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  avatarSmall: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  podiumName: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: '#fff',
    maxWidth: 90,
    textAlign: 'center',
  },
  podiumPoints: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.7)',
  },
  pointsInfo: {
    marginHorizontal: 16,
    marginTop: -16,
    marginBottom: 20,
  },
  pointsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    gap: 12,
    ...shadows.md,
  } as object,
  pointsDetails: {
    flex: 1,
  },
  pointsTitle: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    marginBottom: 2,
  },
  pointsDesc: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    lineHeight: 16,
  },
  restTitle: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
});
