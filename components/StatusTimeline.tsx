import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import colors from '@/constants/colors';
import { StatusUpdate } from '@/lib/types';
import { STATUS_LABELS, IssueStatus } from '@/constants/categories';

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTime(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function TimelineItem({ update, isLast }: { update: StatusUpdate; isLast: boolean }) {
  const statusColor = colors.status[update.newStatus];

  return (
    <View style={styles.item}>
      <View style={styles.dotColumn}>
        <View style={[styles.dot, { backgroundColor: statusColor.icon }]} />
        {!isLast && <View style={styles.line} />}
      </View>
      <View style={styles.content}>
        <View style={styles.statusRow}>
          <Text style={[styles.statusText, { color: statusColor.text }]}>
            {STATUS_LABELS[update.newStatus]}
          </Text>
          <Text style={styles.dateText}>{formatDate(update.createdAt)}</Text>
        </View>
        <Text style={styles.note}>{update.note}</Text>
        <View style={styles.authorRow}>
          <MaterialCommunityIcons name="account-outline" size={12} color={colors.textTertiary} />
          <Text style={styles.author}>{update.authorName}</Text>
          <Text style={styles.timeText}>{formatTime(update.createdAt)}</Text>
        </View>
      </View>
    </View>
  );
}

export default function StatusTimeline({ updates }: { updates: StatusUpdate[] }) {
  if (updates.length === 0) {
    return (
      <View style={styles.empty}>
        <MaterialCommunityIcons name="timeline-clock-outline" size={32} color={colors.textTertiary} />
        <Text style={styles.emptyText}>No status updates yet</Text>
      </View>
    );
  }

  const reversed = [...updates].reverse();

  return (
    <View style={styles.container}>
      {reversed.map((update, i) => (
        <TimelineItem key={update.id} update={update} isLast={i === reversed.length - 1} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingLeft: 4,
  },
  item: {
    flexDirection: 'row',
    minHeight: 80,
  },
  dotColumn: {
    alignItems: 'center',
    width: 24,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
  },
  line: {
    width: 2,
    flex: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  content: {
    flex: 1,
    marginLeft: 12,
    paddingBottom: 20,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  statusText: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  dateText: {
    fontSize: 12,
    color: colors.textTertiary,
    fontFamily: 'Inter_400Regular',
  },
  note: {
    fontSize: 13,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    lineHeight: 19,
    marginBottom: 6,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  author: {
    fontSize: 11,
    color: colors.textTertiary,
    fontFamily: 'Inter_400Regular',
    flex: 1,
  },
  timeText: {
    fontSize: 11,
    color: colors.textTertiary,
    fontFamily: 'Inter_400Regular',
  },
  empty: {
    alignItems: 'center',
    padding: 24,
    gap: 8,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textTertiary,
    fontFamily: 'Inter_400Regular',
  },
});
