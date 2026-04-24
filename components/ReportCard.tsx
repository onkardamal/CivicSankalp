import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, Platform, Alert } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import colors, { shadows } from '@/constants/colors';
import { Report } from '@/lib/types';
import { getCategoryInfo } from '@/constants/categories';
import { getApiUrl } from '@/lib/query-client';
import { upvoteReport } from '@/lib/data-store';
import { useAuth } from '@/lib/auth-context';
import StatusBadge from './StatusBadge';
import CategoryIcon from './CategoryIcon';

function resolveImageUri(uri: string): string | null {
  if (!uri) return null;
  if (uri.startsWith('http://') || uri.startsWith('https://')) return uri;
  if (uri.startsWith('/api/images/')) {
    try {
      const base = getApiUrl().replace(/\/$/, '');
      return `${base}${uri}`;
    } catch {
      return null;
    }
  }
  return null;
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function isUpvotedByViewer(report: Report, uid: string | null): boolean {
  if (!uid) return false;
  if (report.viewerHasUpvoted !== undefined) return report.viewerHasUpvoted;
  return (report.upvotedBy ?? []).includes(uid);
}

export default function ReportCard({ report, onPress }: { report: Report; onPress: () => void }) {
  const catInfo = getCategoryInfo(report.category);
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const displayReporter = report.isAnonymous ? 'Anonymous Citizen' : report.reporterName;
  const statusAccent = report.isEmergency
    ? colors.error
    : colors.status[report.status]?.icon ?? colors.primary;

  const [localUpvoteCount, setLocalUpvoteCount] = useState(report.upvoteCount ?? 0);
  const [localUpvoted, setLocalUpvoted] = useState(() => isUpvotedByViewer(report, userId));

  useEffect(() => {
    setLocalUpvoted(isUpvotedByViewer(report, userId));
    setLocalUpvoteCount(report.upvoteCount ?? 0);
  }, [report, userId]);

  const voteMutation = useMutation({
    // Single toggle endpoint (updates upvoted_by); avoids mismatch with /vote + report_votes
    mutationFn: () => upvoteReport(report.id, userId!),
    onMutate: () => {
      const wasUpvoted = localUpvoted;
      const prevCount = localUpvoteCount;
      setLocalUpvoted(!wasUpvoted);
      setLocalUpvoteCount(prev => wasUpvoted ? Math.max(0, prev - 1) : prev + 1);
      return { wasUpvoted, prevCount };
    },
    onSuccess: (data) => {
      setLocalUpvoteCount(data.upvoteCount);
      setLocalUpvoted(data.upvoted);
      queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (err, _vars, ctx) => {
      if (ctx) {
        setLocalUpvoted(ctx.wasUpvoted);
        setLocalUpvoteCount(ctx.prevCount);
      }
      const msg = err instanceof Error ? err.message : 'Check your connection and try again.';
      Alert.alert('Could not update vote', msg);
    },
  });

  const handleUpvote = (e: { stopPropagation?: () => void }) => {
    e.stopPropagation?.();
    if (!userId || voteMutation.isPending) return;
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    voteMutation.mutate();
  };

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.card,
        { borderLeftColor: statusAccent },
        report.isEmergency && styles.cardUrgent,
        pressed && styles.cardPressed,
      ]}
    >
      {report.isEmergency && (
        <View style={styles.urgentBanner}>
          <MaterialCommunityIcons name="alert-circle" size={13} color="#fff" />
          <Text style={styles.urgentText}>URGENT</Text>
        </View>
      )}

      <View style={styles.header}>
        <CategoryIcon category={report.category} size={22} />
        <View style={styles.headerText}>
          <Text style={styles.category}>{catInfo.label}</Text>
          <Text style={styles.time}>
            Reported {timeAgo(report.createdAt)}
            {report.updatedAt && report.updatedAt !== report.createdAt ? ` • Updated ${timeAgo(report.updatedAt)}` : ''}
          </Text>
        </View>
        <StatusBadge status={report.status} />
      </View>

      <Text style={styles.title} numberOfLines={2}>{report.title}</Text>
      <Text style={styles.description} numberOfLines={2}>{report.description}</Text>

      {report.imageUris.length > 0 && (
        <View style={styles.imageRow}>
          {report.imageUris.slice(0, 3).map((uri, i) => {
            const resolved = resolveImageUri(uri);
            return resolved ? (
              <Image key={i} source={{ uri: resolved }} style={styles.thumbnail} contentFit="cover" />
            ) : (
              <View key={i} style={[styles.thumbnail, styles.thumbnailPlaceholder]}>
                <MaterialCommunityIcons name="image-off-outline" size={20} color={colors.textTertiary} />
                <Text style={styles.thumbnailPlaceholderText}>Photo unavailable</Text>
              </View>
            );
          })}
          {report.imageUris.length > 3 && (
            <View style={styles.moreImages}>
              <Text style={styles.moreText}>+{report.imageUris.length - 3}</Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.footer}>
        <View style={styles.footerLeft}>
          <View style={styles.locationRow}>
            <MaterialCommunityIcons name="map-marker-outline" size={14} color={colors.textSecondary} />
            <Text style={styles.address} numberOfLines={1}>{report.address}</Text>
          </View>
          <View style={styles.reporterRow}>
            <MaterialCommunityIcons name="account-outline" size={14} color={colors.textSecondary} />
            <Text style={styles.reporter}>{displayReporter}</Text>
          </View>
        </View>
        {userId && (
          <Pressable
            onPress={handleUpvote}
            disabled={voteMutation.isPending}
            style={({ pressed }) => [
              styles.upvoteBtn,
              localUpvoted && styles.upvoteBtnActive,
              pressed && styles.upvoteBtnPressed,
              voteMutation.isPending && { opacity: 0.7 },
            ]}
            hitSlop={8}
          >
            <MaterialCommunityIcons
              name={localUpvoted ? "thumb-up" : "thumb-up-outline"}
              size={16}
              color={localUpvoted ? colors.primary : colors.textSecondary}
            />
            {localUpvoteCount > 0 && (
              <Text style={[styles.upvoteCount, localUpvoted && styles.upvoteCountActive]}>
                {localUpvoteCount}
              </Text>
            )}
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: colors.radius?.lg ?? 18,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderLeftWidth: 3,
    overflow: 'hidden',
    ...shadows.md,
  } as object,
  cardUrgent: {
    borderColor: '#ef444430',
    backgroundColor: '#fff9f9',
  },
  cardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  urgentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ef4444',
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginHorizontal: -16,
    marginTop: -16,
    marginBottom: 12,
  },
  urgentText: {
    color: '#fff',
    fontSize: 11,
    fontFamily: 'Inter_700Bold',
    letterSpacing: 0.8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  headerText: {
    flex: 1,
    marginLeft: 10,
  },
  category: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
  },
  time: {
    fontSize: 11,
    color: colors.textTertiary,
    fontFamily: 'Inter_400Regular',
    marginTop: 1,
  },
  title: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    lineHeight: 22,
    marginBottom: 4,
  },
  description: {
    fontSize: 13,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    lineHeight: 19,
    marginBottom: 10,
  },
  imageRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  thumbnail: {
    width: 72,
    height: 72,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
  },
  thumbnailPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  thumbnailPlaceholderText: {
    fontSize: 8,
    color: colors.textTertiary,
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  moreImages: {
    width: 72,
    height: 72,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: colors.textSecondary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  footerLeft: {
    flex: 1,
    gap: 4,
  },
  upvoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: colors.surfaceSecondary,
  },
  upvoteBtnActive: {
    backgroundColor: colors.primary + '18',
  },
  upvoteBtnPressed: {
    opacity: 0.7,
  },
  upvoteCount: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
    color: colors.textSecondary,
  },
  upvoteCountActive: {
    color: colors.primary,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  address: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    flex: 1,
  },
  reporterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reporter: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
  },
});
