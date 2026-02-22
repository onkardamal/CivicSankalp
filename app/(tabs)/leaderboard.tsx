import React from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery } from '@tanstack/react-query';
import colors from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';
import { getLeaderboard } from '@/lib/data-store';
import LeaderboardItem from '@/components/LeaderboardItem';

export default function LeaderboardScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const { data: leaders = [], refetch } = useQuery({
    queryKey: ['leaderboard'],
    queryFn: getLeaderboard,
  });

  const top3 = leaders.slice(0, 3);
  const rest = leaders.slice(3);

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

        {top3.length >= 3 && (
          <View style={podiumStyles.podium}>
            <View style={[podiumStyles.podiumItem, podiumStyles.second]}>
              <View style={podiumStyles.avatarSmall}>
                <MaterialCommunityIcons name="account" size={24} color={colors.primaryLight} />
              </View>
              <MaterialCommunityIcons name="medal" size={24} color="#C0C0C0" />
              <Text style={podiumStyles.podiumName} numberOfLines={1}>{top3[1].fullName}</Text>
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
              <Text style={podiumStyles.podiumName} numberOfLines={1}>{top3[0].fullName}</Text>
              <Text style={podiumStyles.podiumPoints}>{top3[0].impactPoints} pts</Text>
            </View>

            <View style={[podiumStyles.podiumItem, podiumStyles.third]}>
              <View style={podiumStyles.avatarSmall}>
                <MaterialCommunityIcons name="account" size={24} color={colors.primaryLight} />
              </View>
              <MaterialCommunityIcons name="medal" size={24} color="#CD7F32" />
              <Text style={podiumStyles.podiumName} numberOfLines={1}>{top3[2].fullName}</Text>
              <Text style={podiumStyles.podiumPoints}>{top3[2].impactPoints} pts</Text>
            </View>
          </View>
        )}
      </LinearGradient>

      <View style={podiumStyles.pointsInfo}>
        <View style={podiumStyles.pointsCard}>
          <MaterialCommunityIcons name="information-outline" size={18} color={colors.primaryLight} />
          <View style={podiumStyles.pointsDetails}>
            <Text style={podiumStyles.pointsTitle}>How Points Work</Text>
            <Text style={podiumStyles.pointsDesc}>
              +5 for reporting  |  +10 when verified  |  +25 when resolved
            </Text>
          </View>
        </View>
      </View>

      {rest.length > 0 && (
        <Text style={podiumStyles.restTitle}>All Rankings</Text>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={rest}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <LeaderboardItem entry={item} isCurrentUser={item.id === user?.id} />
        )}
        ListHeaderComponent={renderHeader}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={() => refetch()} tintColor={colors.primary} />
        }
        contentContainerStyle={[styles.list, { paddingBottom: Platform.OS === 'web' ? 34 + 84 + 20 : 120 }]}
        showsVerticalScrollIndicator={false}
      />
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
  podium: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: 12,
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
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
