import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Platform, Pressable, TextInput, ActivityIndicator, Share, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import colors, { shadows } from '@/constants/colors';
import {
  getReportById,
  getStatusUpdates,
  upvoteReport,
  confirmReport,
  reopenReport,
  getComments,
  postComment,
  getPublicStats,
  downloadOfficialComplaintPdf,
} from '@/lib/data-store';
import { ReportComment, Report } from '@/lib/types';
import { getCategoryInfo, STATUS_LABELS } from '@/constants/categories';
import { getApiUrl } from '@/lib/query-client';
import StatusBadge from '@/components/StatusBadge';
import CategoryIcon from '@/components/CategoryIcon';
import StatusTimeline from '@/components/StatusTimeline';
import { Image } from 'expo-image';
import { useAuth } from '@/lib/auth-context';
import { WithdrawButton } from '@/app/(tabs)/my-reports';
import * as FileSystem from 'expo-file-system/legacy';

function resolveImageUri(uri: string): string | null {
  const u = typeof uri === 'string' ? uri.trim() : '';
  if (!u) return null;
  if (u.startsWith('http://') || u.startsWith('https://')) return u;
  if (u.startsWith('/api/images/') || u.startsWith('api/images/')) {
    try {
      const base = getApiUrl().replace(/\/$/, '');
      const path = u.startsWith('/') ? u : `/${u}`;
      return `${base}${path}`;
    } catch {
      return null;
    }
  }
  // Back-compat: some reports may store only the filename (e.g. "<uuid>.jpg").
  if (/^[a-f0-9-]+\.(jpg|jpeg|png|gif)$/i.test(u)) {
    try {
      const base = getApiUrl().replace(/\/$/, '');
      return `${base}/api/images/${u}`;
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

function viewerUpvotedReport(report: Report | undefined, uid: string | null | undefined): boolean {
  if (!uid || !report) return false;
  if (report.viewerHasUpvoted !== undefined) return report.viewerHasUpvoted;
  return (report.upvotedBy ?? []).includes(uid);
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function fullDaysBetween(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 86_400_000));
}

function buildShareUrls(reportId: string): { appUrl: string; webUrl: string } {
  const appUrl = `civicsankalp://report/${reportId}`;
  const apiOrigin = getApiUrl().replace(/\/$/, '');
  const webUrl = `${apiOrigin}/report/${reportId}`;
  return { appUrl, webUrl };
}

function InfoRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={infoStyles.row}>
      <MaterialCommunityIcons name={icon as any} size={18} color={colors.textSecondary} />
      <View style={infoStyles.content}>
        <Text style={infoStyles.label}>{label}</Text>
        <Text style={infoStyles.value}>{value}</Text>
      </View>
    </View>
  );
}

const infoStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingVertical: 10 },
  content: { flex: 1 },
  label: { fontSize: 11, fontFamily: 'Inter_400Regular', color: colors.textTertiary, marginBottom: 2 },
  value: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.text, lineHeight: 20 },
});

export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const qc = useQueryClient();

  const { data: report, isLoading: reportLoading, isError: reportError } = useQuery({
    queryKey: ['report', id, userId],
    queryFn: () => getReportById(String(id), userId),
    enabled: !!id,
    staleTime: 0,
  });

  const { data: updates = [] } = useQuery({
    queryKey: ['statusUpdates', id],
    queryFn: () => getStatusUpdates(id),
    enabled: !!id,
    staleTime: 0,
  });

  const [localUpvoteCount, setLocalUpvoteCount] = useState<number | null>(null);
  const [localUpvoted, setLocalUpvoted] = useState<boolean | null>(null);
  const [commentText, setCommentText] = useState('');
  const [feedbackNote, setFeedbackNote] = useState('');
  const [showDisputeNote, setShowDisputeNote] = useState(false);

  const { data: comments = [] } = useQuery({
    queryKey: ['comments', id],
    queryFn: () => getComments(id),
    enabled: !!id,
  });

  const { data: cityStats } = useQuery({
    queryKey: ['publicStats'],
    queryFn: getPublicStats,
    staleTime: 60_000,
  });

  const upvoteCount = localUpvoteCount ?? (report?.upvoteCount ?? 0);
  const upvoted = localUpvoted ?? viewerUpvotedReport(report, userId);

  const upvoteMutation = useMutation({
    mutationFn: () => upvoteReport(String(id), userId!),
    onMutate: () => {
      const was = localUpvoted ?? viewerUpvotedReport(report, userId);
      const prevCount = localUpvoteCount ?? (report?.upvoteCount ?? 0);
      setLocalUpvoted(!was);
      setLocalUpvoteCount(was ? Math.max(0, prevCount - 1) : prevCount + 1);
      return { was, prevCount };
    },
    onSuccess: (data) => {
      setLocalUpvoteCount(data.upvoteCount);
      setLocalUpvoted(data.upvoted);
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['report', id] });
    },
    onError: (err, _vars, ctx) => {
      if (ctx) {
        setLocalUpvoted(ctx.was);
        setLocalUpvoteCount(ctx.prevCount);
      } else {
        setLocalUpvoted(null);
        setLocalUpvoteCount(null);
      }
      const msg = err instanceof Error ? err.message : 'Check your connection and try again.';
      Alert.alert('Could not update vote', msg);
    },
  });

  const handleUpvote = () => {
    if (!userId || upvoteMutation.isPending) return;
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    upvoteMutation.mutate();
  };

  const confirmMutation = useMutation({
    mutationFn: () => confirmReport(id, userId!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['report', id] });
      qc.invalidateQueries({ queryKey: ['statusUpdates', id] });
    },
  });

  const reopenMutation = useMutation({
    mutationFn: (note?: string) => reopenReport(id, userId!, note),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['report', id] });
      qc.invalidateQueries({ queryKey: ['statusUpdates', id] });
      setShowDisputeNote(false);
      setFeedbackNote('');
    },
  });

  const commentMutation = useMutation({
    mutationFn: (body: string) => postComment(id, userId!, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['comments', id] });
      setCommentText('');
    },
  });

  if (reportLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading report...</Text>
      </View>
    );
  }

  if (reportError || !report) {
    return (
      <View style={styles.loading}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={colors.text} />
        </Pressable>
        <MaterialCommunityIcons name="file-document-alert-outline" size={48} color={colors.textTertiary} />
        <Text style={styles.loadingText}>Report not found</Text>
        <Text style={styles.loadingSubtext}>This report may have been removed.</Text>
      </View>
    );
  }

  const catInfo = getCategoryInfo(report.category);
  const priorityColor = report.priority >= 8 ? colors.error : report.priority >= 6 ? '#F59E0B' : colors.accent;
  const isOwner = !!userId && report.reporterId === userId;
  const displayReporter = report.isAnonymous ? 'Anonymous Citizen' : report.reporterName;

  const handleWithdrawn = () => {
    qc.invalidateQueries({ queryKey: ['myReports'] });
    qc.invalidateQueries({ queryKey: ['reports'] });
    router.back();
  };

  const handleShare = async () => {
    const { appUrl, webUrl } = buildShareUrls(report.id);
    const message = [
      `Civic issue report: ${report.title}`,
      `Status: ${STATUS_LABELS[report.status]}`,
      `Location: ${report.address}`,
      '',
      `Open in app: ${appUrl}`,
      `Open on web: ${webUrl}`,
    ].join('\n');
    await Share.share({ message, url: webUrl });
  };

  const handleDownloadComplaintPdf = async () => {
    try {
      if (Platform.OS === 'web') {
        const apiOrigin = getApiUrl().replace(/\/$/, '');
        const url = `${apiOrigin}/api/reports/${report.id}/official-complaint.pdf`;
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }

      const { url } = await downloadOfficialComplaintPdf({ reportId: report.id, viewerId: userId });
      const filename = `civicsankalp-complaint-${report.id}.pdf`;
      const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? '';
      const targetUri = `${baseDir}${filename}`;
      const result = await FileSystem.downloadAsync(url, targetUri);
      await Share.share({
        url: result.uri,
        message: `Official complaint PDF for: ${report.title}`,
      });
    } catch (e: any) {
      Alert.alert('Could not download PDF', e?.message ?? 'Please try again.');
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topActions}>
        <Pressable
          style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.6 }]}
          onPress={() => router.back()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <MaterialCommunityIcons name="arrow-left" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.actionButtons}>
          <Pressable
            style={({ pressed }) => [styles.pdfBtn, pressed && { opacity: 0.7 }]}
            onPress={handleDownloadComplaintPdf}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Download Official Complaint PDF"
            accessibilityHint="Downloads an Official Action Kit complaint PDF for this report"
          >
            <MaterialCommunityIcons name="file-pdf-box" size={18} color={colors.textSecondary} />
            <Text style={styles.shareText}>PDF</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.shareBtn, pressed && { opacity: 0.7 }]}
            onPress={handleShare}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Share report"
            accessibilityHint="Shares this report with a deep link"
          >
            <MaterialCommunityIcons name="share-variant-outline" size={18} color={colors.textSecondary} />
            <Text style={styles.shareText}>Share</Text>
          </Pressable>
        </View>
      </View>
      <View style={detailStyles.statusHeader}>
        <StatusBadge status={report.status} size="large" />
        <View style={detailStyles.rightBadges}>
          {report.isEmergency && (
            <View style={detailStyles.urgentBadge}>
              <MaterialCommunityIcons name="alert-circle" size={13} color="#fff" />
              <Text style={detailStyles.urgentText}>Urgent</Text>
            </View>
          )}
          <View style={detailStyles.priorityBadge}>
            <View style={[detailStyles.priorityDot, { backgroundColor: priorityColor }]} />
            <Text style={[detailStyles.priority, { color: priorityColor }]}>Priority {report.priority}/10</Text>
          </View>
        </View>
      </View>

      <Text style={detailStyles.title}>{report.title}</Text>

      <View style={detailStyles.categoryRow}>
        <CategoryIcon category={report.category} size={18} />
        <Text style={detailStyles.categoryLabel}>{catInfo.label}</Text>
        <Text style={detailStyles.dot}>  ·  </Text>
        <Text style={detailStyles.dateLabel}>{formatDate(report.createdAt)}</Text>
        <View style={{ flex: 1 }} />
        {userId && (
          <Pressable
            onPress={handleUpvote}
            disabled={upvoteMutation.isPending}
            style={({ pressed }) => [
              detailStyles.upvoteBtn,
              upvoted && detailStyles.upvoteBtnActive,
              pressed && { opacity: 0.7 },
              upvoteMutation.isPending && { opacity: 0.7 },
            ]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={upvoted ? "Remove support vote" : "Support this report"}
          >
            <MaterialCommunityIcons
              name={upvoted ? "thumb-up" : "thumb-up-outline"}
              size={16}
              color={upvoted ? colors.primary : colors.textSecondary}
            />
            <Text style={[detailStyles.upvoteCount, upvoted && detailStyles.upvoteCountActive]}>
              {upvoteCount > 0 ? upvoteCount : 'Me too'}
            </Text>
          </Pressable>
        )}
      </View>

      {(report.aiSummary || (report.aiTags && report.aiTags.length > 0)) && (
        <View style={detailStyles.aiCard}>
          <View style={detailStyles.aiHeader}>
            <MaterialCommunityIcons name="robot-outline" size={16} color={colors.accent} />
            <Text style={detailStyles.aiTitle}>AI Analysis</Text>
          </View>
          {report.aiSummary ? (
            <Text style={detailStyles.aiSummary}>{report.aiSummary}</Text>
          ) : null}
          {report.aiPriorityReason ? (
            <Text style={detailStyles.aiReason}>{report.aiPriorityReason}</Text>
          ) : null}
          {report.aiTags && report.aiTags.length > 0 && (
            <View style={detailStyles.tagsRow}>
              {report.aiTags.map((tag, i) => (
                <View key={i} style={detailStyles.tag}>
                  <Text style={detailStyles.tagText}>{tag}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      <Text style={detailStyles.description}>{report.description}</Text>

      {report.imageUris.length > 0 && (
        <View style={detailStyles.imageSection}>
          <Text style={detailStyles.sectionTitle}>Photos</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={detailStyles.imageScroll}>
            {report.imageUris.map((uri, i) => {
              const resolved = resolveImageUri(uri);
              return resolved ? (
                <Image key={i} source={{ uri: resolved }} style={detailStyles.image} contentFit="cover" />
              ) : (
                <View key={i} style={[detailStyles.image, detailStyles.imagePlaceholder]}>
                  <MaterialCommunityIcons name="image-off-outline" size={28} color={colors.textTertiary} />
                  <Text style={detailStyles.imagePlaceholderText}>Photo unavailable</Text>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      <View style={detailStyles.infoSection}>
        <Text style={detailStyles.sectionTitle}>Details</Text>
        <View style={detailStyles.infoCard}>
          <InfoRow icon="map-marker-outline" label="Location" value={report.address} />
          <View style={detailStyles.separator} />
          <InfoRow icon="account-outline" label="Reported by" value={displayReporter} />
          <View style={detailStyles.separator} />
          <InfoRow icon="calendar-outline" label="Reported on" value={formatDate(report.createdAt)} />
          <View style={detailStyles.separator} />
          <InfoRow icon="update" label="Last updated" value={formatDate(report.updatedAt)} />
          {report.resolvedAt && (
            <>
              <View style={detailStyles.separator} />
              <InfoRow icon="check-circle-outline" label="Resolved on" value={formatDate(report.resolvedAt)} />
            </>
          )}
          <View style={detailStyles.separator} />
          <InfoRow icon="map-marker-radius-outline" label="Coordinates" value={`${report.latitude.toFixed(6)}, ${report.longitude.toFixed(6)}`} />
        </View>
      </View>

      {cityStats && (
        <View style={detailStyles.transparencySection}>
          <Text style={detailStyles.sectionTitle}>Resolution context</Text>
          <View style={detailStyles.transparencyCard}>
            {(() => {
              const catLabel = catInfo.label;
              const typical =
                cityStats.avgResolutionDaysByCategory?.[report.category] ?? cityStats.avgResolutionDays;
              const created = new Date(report.createdAt);
              if (report.status === 'resolved' && report.resolvedAt) {
                const closedIn = fullDaysBetween(created, new Date(report.resolvedAt));
                return (
                  <>
                    <Text style={detailStyles.transparencyLead}>
                      Closed in {closedIn} day{closedIn !== 1 ? 's' : ''}.
                    </Text>
                    {typical != null ? (
                      <Text style={detailStyles.transparencySub}>
                        Typical for {catLabel} issues in this program: ~{typical} day{typical !== 1 ? 's' : ''} (from past
                        resolved reports).
                      </Text>
                    ) : (
                      <Text style={detailStyles.transparencySub}>
                        Category benchmarks appear once enough similar issues are resolved.
                      </Text>
                    )}
                  </>
                );
              }
              const openFor = fullDaysBetween(created, new Date());
              return (
                <>
                  <Text style={detailStyles.transparencyLead}>
                    Open for {openFor} day{openFor !== 1 ? 's' : ''}.
                  </Text>
                  {typical != null ? (
                    <Text style={detailStyles.transparencySub}>
                      Typical resolution for {catLabel} issues: ~{typical} day{typical !== 1 ? 's' : ''} (based on resolved
                      reports in this category).
                    </Text>
                  ) : (
                    <Text style={detailStyles.transparencySub}>
                      We will show a typical timeline for this category once enough reports are resolved.
                    </Text>
                  )}
                </>
              );
            })()}
          </View>
        </View>
      )}

      {isOwner && userId && (
        <View style={detailStyles.ownerSection}>
          <Text style={detailStyles.sectionTitle}>Your Report</Text>
          <View style={detailStyles.ownerCard}>
            <Text style={detailStyles.ownerNote}>
              {report.status === 'pending'
                ? 'This report is awaiting review. You can withdraw it within 24 hours of submission.'
                : `Status: ${STATUS_LABELS[report.status]}. Reports that have been reviewed cannot be withdrawn.`}
            </Text>
            <WithdrawButton
              report={report}
              userId={userId}
              onWithdrawn={handleWithdrawn}
              compact
            />
          </View>
        </View>
      )}

      {isOwner && userId && report.status === 'resolved' && (
        <View style={detailStyles.feedbackSection}>
          <Text style={detailStyles.sectionTitle}>Was this resolved?</Text>
          {report.citizenFeedback ? (
            <View style={[detailStyles.feedbackCard, report.citizenFeedback === 'confirmed' ? detailStyles.feedbackConfirmed : detailStyles.feedbackDisputed]}>
              <View style={detailStyles.feedbackResultRow}>
                <MaterialCommunityIcons
                  name={report.citizenFeedback === 'confirmed' ? 'check-circle' : 'alert-circle'}
                  size={20}
                  color={report.citizenFeedback === 'confirmed' ? colors.success : colors.error}
                />
                <Text style={[detailStyles.feedbackLabel, { color: report.citizenFeedback === 'confirmed' ? colors.success : colors.error }]}>
                  {report.citizenFeedback === 'confirmed' ? 'You confirmed this is resolved' : 'You disputed this resolution'}
                </Text>
              </View>
              {report.citizenFeedbackNote ? (
                <Text style={detailStyles.feedbackNote}>{report.citizenFeedbackNote}</Text>
              ) : null}
            </View>
          ) : (
            <View style={detailStyles.feedbackCard}>
              <Text style={detailStyles.feedbackPrompt}>
                Has the issue actually been fixed? Let the municipality know.
              </Text>
              <View style={detailStyles.feedbackButtons}>
                <Pressable
                  style={({ pressed }) => [detailStyles.feedbackBtn, detailStyles.feedbackBtnConfirm, pressed && { opacity: 0.75 }]}
                  onPress={() => confirmMutation.mutate()}
                  disabled={confirmMutation.isPending || reopenMutation.isPending}
                >
                  <MaterialCommunityIcons name="check" size={16} color="#fff" />
                  <Text style={detailStyles.feedbackBtnText}>Yes, fixed</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [detailStyles.feedbackBtn, detailStyles.feedbackBtnDispute, pressed && { opacity: 0.75 }]}
                  onPress={() => setShowDisputeNote(v => !v)}
                  disabled={confirmMutation.isPending || reopenMutation.isPending}
                >
                  <MaterialCommunityIcons name="reload" size={16} color="#fff" />
                  <Text style={detailStyles.feedbackBtnText}>Not fixed (Reopen)</Text>
                </Pressable>
              </View>
              {showDisputeNote && (
                <View style={detailStyles.disputeNote}>
                  <TextInput
                    style={detailStyles.disputeInput}
                    placeholder="What's still wrong? (optional)"
                    placeholderTextColor={colors.textTertiary}
                    value={feedbackNote}
                    onChangeText={setFeedbackNote}
                    multiline
                    maxLength={300}
                  />
                  <Pressable
                    style={({ pressed }) => [detailStyles.submitDisputeBtn, pressed && { opacity: 0.75 }]}
                    onPress={() => reopenMutation.mutate(feedbackNote)}
                    disabled={reopenMutation.isPending}
                  >
                    <Text style={detailStyles.submitDisputeText}>Reopen Report</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      <View style={detailStyles.timelineSection}>
        <Text style={detailStyles.sectionTitle}>Status Timeline</Text>
        <View style={detailStyles.timelineCard}>
          <StatusTimeline updates={updates} />
        </View>
      </View>

      <View style={detailStyles.commentsSection}>
        <Text style={detailStyles.sectionTitle}>
          Discussion {comments.length > 0 ? `(${comments.length})` : ''}
        </Text>
        {comments.length === 0 && (
          <Text style={detailStyles.emptyComments}>No comments yet. Be the first to add context.</Text>
        )}
        {comments.map((c: ReportComment) => (
          <View key={c.id} style={detailStyles.commentItem}>
            <View style={detailStyles.commentAvatar}>
              <Text style={detailStyles.commentAvatarText}>
                {(report.isAnonymous && c.authorId === report.reporterId ? 'Anonymous Citizen' : c.authorName)
                  .split(' ')
                  .map((n: string) => n[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={detailStyles.commentHeader}>
                <Text style={detailStyles.commentAuthor}>
                  {report.isAnonymous && c.authorId === report.reporterId ? 'Anonymous Citizen' : c.authorName}
                </Text>
                <Text style={detailStyles.commentTime}>{timeAgo(c.createdAt)}</Text>
              </View>
              <Text style={detailStyles.commentBody}>{c.body}</Text>
            </View>
          </View>
        ))}
        {userId && (
          <View style={detailStyles.commentInputRow}>
            <TextInput
              style={detailStyles.commentInput}
              placeholder="Add a comment..."
              placeholderTextColor={colors.textTertiary}
              value={commentText}
              onChangeText={setCommentText}
              maxLength={500}
              multiline
            />
            <Pressable
              style={({ pressed }) => [detailStyles.commentSendBtn, (!commentText.trim() || commentMutation.isPending) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
              onPress={() => { if (commentText.trim()) commentMutation.mutate(commentText); }}
              disabled={!commentText.trim() || commentMutation.isPending}
            >
              <MaterialCommunityIcons name="send" size={20} color="#fff" />
            </Pressable>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, gap: 12 },
  loadingText: { fontSize: 15, fontFamily: 'Inter_400Regular', color: colors.textSecondary },
  loadingSubtext: { fontSize: 13, fontFamily: 'Inter_400Regular', color: colors.textTertiary, textAlign: 'center' },
  backBtn: {
    alignSelf: 'flex-start',
    padding: 4,
    borderRadius: 8,
  },
  topActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  actionButtons: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  shareText: { fontSize: 13, fontFamily: 'Inter_600SemiBold', color: colors.textSecondary },
});

const detailStyles = StyleSheet.create({
  statusHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  rightBadges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  urgentBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.error, borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  urgentText: { fontSize: 11, fontFamily: 'Inter_700Bold', color: '#fff' },
  priorityBadge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  priorityDot: { width: 7, height: 7, borderRadius: 4 },
  priority: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  title: { fontSize: 22, fontFamily: 'Inter_700Bold', color: colors.text, lineHeight: 30, marginBottom: 10 },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 },
  categoryLabel: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: colors.textSecondary },
  dot: { color: colors.textTertiary },
  dateLabel: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textTertiary },
  upvoteBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 20, backgroundColor: colors.surfaceSecondary,
  },
  upvoteBtnActive: { backgroundColor: colors.primary + '18' },
  upvoteCount: { fontSize: 13, fontFamily: 'Inter_600SemiBold', color: colors.textSecondary },
  upvoteCountActive: { color: colors.primary },
  aiCard: {
    backgroundColor: colors.accent + '0D', borderRadius: 12, padding: 14, marginBottom: 20,
    borderWidth: 1, borderColor: colors.accent + '25',
  },
  aiHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  aiTitle: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: colors.accent, textTransform: 'uppercase', letterSpacing: 0.5 },
  aiSummary: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.text, lineHeight: 21, marginBottom: 4 },
  aiReason: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textSecondary, lineHeight: 18, marginBottom: 8 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { backgroundColor: colors.accent + '18', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 11, fontFamily: 'Inter_600SemiBold', color: colors.accent },
  description: { fontSize: 15, fontFamily: 'Inter_400Regular', color: colors.text, lineHeight: 24, marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', color: colors.text, marginBottom: 12 },
  imageSection: { marginBottom: 24 },
  imageScroll: { gap: 10 },
  image: { width: 200, height: 150, borderRadius: 12, backgroundColor: colors.surfaceSecondary },
  imagePlaceholder: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  imagePlaceholderText: { fontSize: 11, fontFamily: 'Inter_400Regular', color: colors.textTertiary },
  infoSection: { marginBottom: 24 },
  transparencySection: { marginBottom: 24 },
  transparencyCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  } as object,
  transparencyLead: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    lineHeight: 22,
    marginBottom: 8,
  },
  transparencySub: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    lineHeight: 20,
  },
  infoCard: {
    backgroundColor: colors.surface, borderRadius: 14, padding: 16,
    ...shadows.sm,
  } as object,
  separator: { height: 1, backgroundColor: colors.borderLight, marginVertical: 2 },
  ownerSection: { marginBottom: 24 },
  ownerCard: {
    backgroundColor: colors.surface, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: colors.border,
  },
  ownerNote: { fontSize: 13, fontFamily: 'Inter_400Regular', color: colors.textSecondary, lineHeight: 19 },
  timelineSection: { marginBottom: 24 },
  timelineCard: {
    backgroundColor: colors.surface, borderRadius: 14, padding: 16,
    ...shadows.sm,
  } as object,
  feedbackSection: { marginBottom: 24 },
  feedbackCard: {
    backgroundColor: colors.surface, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: colors.border, gap: 12,
  },
  feedbackResultRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  feedbackConfirmed: { borderColor: colors.success + '40', backgroundColor: colors.success + '08' },
  feedbackDisputed: { borderColor: colors.error + '40', backgroundColor: colors.error + '08' },
  feedbackPrompt: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.textSecondary, lineHeight: 20 },
  feedbackButtons: { flexDirection: 'row', gap: 10 },
  feedbackBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingVertical: 10, borderRadius: 10,
  },
  feedbackBtnConfirm: { backgroundColor: colors.success },
  feedbackBtnDispute: { backgroundColor: colors.error },
  feedbackBtnText: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: '#fff' },
  feedbackLabel: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  feedbackNote: { fontSize: 13, fontFamily: 'Inter_400Regular', color: colors.textSecondary, marginTop: 4 },
  disputeNote: { gap: 8 },
  disputeInput: {
    backgroundColor: colors.surfaceSecondary, borderRadius: 10, padding: 12,
    fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.text,
    minHeight: 72, textAlignVertical: 'top',
  },
  submitDisputeBtn: {
    backgroundColor: colors.error, borderRadius: 10, paddingVertical: 10,
    alignItems: 'center',
  },
  submitDisputeText: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: '#fff' },
  commentsSection: { marginBottom: 32 },
  emptyComments: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.textTertiary, marginBottom: 16 },
  commentItem: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  commentAvatar: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: colors.primary + '22', alignItems: 'center', justifyContent: 'center',
  },
  commentAvatarText: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: colors.primary },
  commentHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 3 },
  commentAuthor: { fontSize: 13, fontFamily: 'Inter_600SemiBold', color: colors.text },
  commentTime: { fontSize: 11, fontFamily: 'Inter_400Regular', color: colors.textTertiary },
  commentBody: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.textSecondary, lineHeight: 20 },
  commentInputRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-end', marginTop: 4 },
  commentInput: {
    flex: 1, backgroundColor: colors.surface, borderRadius: 12, padding: 12,
    fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.text,
    borderWidth: 1, borderColor: colors.border, maxHeight: 100, textAlignVertical: 'top',
  },
  commentSendBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
});
