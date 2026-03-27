import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import colors, { shadows } from '@/constants/colors';
import { LeaderboardEntry } from '@/lib/types';

const MEDAL_COLORS = ['#FFD700', '#C0C0C0', '#CD7F32'];

export default function LeaderboardItem({ entry, isCurrentUser }: { entry: LeaderboardEntry; isCurrentUser: boolean }) {
  const isTop3 = entry.rank <= 3;

  const a11y = `Rank ${entry.rank}, ${entry.fullName}, ${entry.impactPoints} impact points, ${entry.totalReports} reports, ${entry.resolvedReports} resolved${isCurrentUser ? ', you' : ''}`;

  return (
    <View
      style={[styles.container, isCurrentUser && styles.currentUser]}
      accessibilityLabel={a11y}
      accessible
    >
      <View style={styles.rankContainer}>
        {isTop3 ? (
          <MaterialCommunityIcons name="medal" size={28} color={MEDAL_COLORS[entry.rank - 1]} />
        ) : (
          <Text style={styles.rank}>{entry.rank}</Text>
        )}
      </View>

      <View style={styles.avatar}>
        <Ionicons name="person" size={20} color={colors.primaryLight} />
      </View>

      <View style={styles.info}>
        <Text style={[styles.name, isCurrentUser && styles.nameHighlight]} numberOfLines={1}>
          {entry.fullName}
          {isCurrentUser ? ' (You)' : ''}
        </Text>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <MaterialCommunityIcons name="file-document-outline" size={12} color={colors.textTertiary} />
            <Text style={styles.statText}>{entry.totalReports} reports</Text>
          </View>
          <View style={styles.stat}>
            <MaterialCommunityIcons name="check-circle-outline" size={12} color={colors.accent} />
            <Text style={styles.statText}>{entry.resolvedReports} resolved</Text>
          </View>
        </View>
      </View>

      <View style={styles.pointsContainer}>
        <Text style={[styles.points, isTop3 && styles.pointsHighlight]}>{entry.impactPoints}</Text>
        <Text style={styles.pointsLabel}>pts</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 14,
    ...shadows.sm,
  } as object,
  currentUser: {
    backgroundColor: colors.primary + '08',
    borderWidth: 1.5,
    borderColor: colors.primary + '20',
  },
  rankContainer: {
    width: 36,
    alignItems: 'center',
  },
  rank: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: colors.textSecondary,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary + '10',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  info: {
    flex: 1,
    marginLeft: 12,
  },
  name: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    marginBottom: 3,
  },
  nameHighlight: {
    color: colors.primary,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  statText: {
    fontSize: 11,
    color: colors.textTertiary,
    fontFamily: 'Inter_400Regular',
  },
  pointsContainer: {
    alignItems: 'center',
    marginLeft: 8,
  },
  points: {
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
    color: colors.text,
  },
  pointsHighlight: {
    color: colors.accent,
  },
  pointsLabel: {
    fontSize: 10,
    color: colors.textTertiary,
    fontFamily: 'Inter_400Regular',
  },
});
