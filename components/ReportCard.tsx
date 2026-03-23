import React from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import colors, { shadows } from '@/constants/colors';
import { Report } from '@/lib/types';
import { getCategoryInfo } from '@/constants/categories';
import StatusBadge from './StatusBadge';
import CategoryIcon from './CategoryIcon';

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

export default function ReportCard({ report, onPress }: { report: Report; onPress: () => void }) {
  const catInfo = getCategoryInfo(report.category);

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [styles.card, report.isEmergency && styles.cardUrgent, pressed && styles.cardPressed]}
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
          <Text style={styles.time}>{timeAgo(report.createdAt)}</Text>
        </View>
        <StatusBadge status={report.status} />
      </View>

      <Text style={styles.title} numberOfLines={2}>{report.title}</Text>
      <Text style={styles.description} numberOfLines={2}>{report.description}</Text>

      {report.imageUris.length > 0 && (
        <View style={styles.imageRow}>
          {report.imageUris.slice(0, 3).map((uri, i) => (
            <Image key={i} source={{ uri }} style={styles.thumbnail} contentFit="cover" />
          ))}
          {report.imageUris.length > 3 && (
            <View style={styles.moreImages}>
              <Text style={styles.moreText}>+{report.imageUris.length - 3}</Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.footer}>
        <View style={styles.locationRow}>
          <MaterialCommunityIcons name="map-marker-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.address} numberOfLines={1}>{report.address}</Text>
        </View>
        <View style={styles.reporterRow}>
          <MaterialCommunityIcons name="account-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.reporter}>{report.reporterName}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'transparent',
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
    justifyContent: 'space-between',
    alignItems: 'center',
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
