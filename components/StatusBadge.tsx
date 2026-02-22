import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import colors from '@/constants/colors';
import { IssueStatus, STATUS_LABELS } from '@/constants/categories';

const STATUS_ICONS: Record<IssueStatus, string> = {
  pending: 'clock-outline',
  verified: 'check-circle-outline',
  in_progress: 'progress-wrench',
  resolved: 'check-decagram',
  rejected: 'close-circle-outline',
};

export default function StatusBadge({ status, size = 'small' }: { status: IssueStatus; size?: 'small' | 'large' }) {
  const statusColor = colors.status[status];
  const isLarge = size === 'large';

  return (
    <View style={[styles.badge, { backgroundColor: statusColor.bg }, isLarge && styles.badgeLarge]}>
      <MaterialCommunityIcons
        name={STATUS_ICONS[status] as any}
        size={isLarge ? 16 : 12}
        color={statusColor.text}
      />
      <Text style={[styles.text, { color: statusColor.text }, isLarge && styles.textLarge]}>
        {STATUS_LABELS[status]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  badgeLarge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  text: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    textTransform: 'capitalize',
  },
  textLarge: {
    fontSize: 13,
  },
});
