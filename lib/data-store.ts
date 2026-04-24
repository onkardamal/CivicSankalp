import { apiRequest, getApiUrl } from './query-client';
import { Report, UserProfile, StatusUpdate, LeaderboardEntry, ReportComment } from './types';
import { IssueCategory } from '@/constants/categories';
import { fetch } from 'expo/fetch';

async function apiFetch<T>(path: string): Promise<T> {
  const url = new URL(path, getApiUrl());
  const res = await fetch(url.toString(), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json();
}

export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  try {
    const url = new URL(`/api/citizens/${userId}`, getApiUrl());
    const res = await fetch(url.toString(), {
      credentials: 'include',
      headers: { 'X-User-Id': userId },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return mapProfile(data);
  } catch {
    return null;
  }
}

export async function upsertUserProfile(
  id: string,
  fullName: string,
  phone: string,
  wardNumber?: string,
  phoneConsent?: boolean,
): Promise<UserProfile> {
  const headers: Record<string, string> = {};
  if (phone.trim().length > 0 && phoneConsent) {
    headers['X-Phone-Consent'] = 'true';
  }
  const res = await apiRequest('POST', '/api/citizens', { id, fullName, phone, wardNumber }, headers);
  const data = await res.json();
  return mapProfile(data);
}

export async function updateUserProfile(
  userId: string,
  updates: Partial<UserProfile>,
  phoneConsent?: boolean,
): Promise<UserProfile> {
  const phoneVal = updates.phone;
  const headers: Record<string, string> = { 'X-User-Id': userId };
  if (typeof phoneVal === 'string' && phoneVal.trim().length > 0 && phoneConsent) {
    headers['X-Phone-Consent'] = 'true';
  }
  const res = await apiRequest('PATCH', `/api/citizens/${userId}`, updates, headers);
  const data = await res.json();
  return mapProfile(data);
}

export async function deleteAccount(userId: string): Promise<void> {
  await apiRequest('DELETE', `/api/citizens/${userId}`, undefined, { 'X-User-Id': userId });
}

export async function getAllReports({
  pageParam = 0,
  viewerId,
}: {
  pageParam?: number;
  viewerId?: string | null;
} = {}): Promise<Report[]> {
  const url = new URL('/api/reports', getApiUrl());
  url.searchParams.set('limit', '20');
  url.searchParams.set('offset', pageParam.toString());
  const headers: Record<string, string> = {};
  if (viewerId) headers['X-User-Id'] = viewerId;
  const res = await fetch(url.toString(), { credentials: 'include', headers });
  if (!res.ok) throw new Error('Failed to fetch reports');
  const data = await res.json();
  return data.map(mapReport);
}

export async function getMyReports(userId: string): Promise<Report[]> {
  const url = new URL(`/api/reports/mine`, getApiUrl());
  url.searchParams.set('reporterId', userId);
  const res = await fetch(url.toString(), {
    credentials: 'include',
    headers: { 'X-User-Id': userId },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${res.status}: ${text || 'Failed to fetch reports'}`);
  }
  const data = await res.json();
  return data.map(mapReport);
}

export async function getReportById(id: string, viewerId?: string | null): Promise<Report | undefined> {
  try {
    const url = new URL(`/api/reports/${id}`, getApiUrl());
    const headers: Record<string, string> = {};
    if (viewerId) headers['X-User-Id'] = viewerId;
    const res = await fetch(url.toString(), { credentials: 'include', headers });
    if (!res.ok) return undefined;
    const data = await res.json();
    return mapReport(data);
  } catch {
    return undefined;
  }
}

export async function downloadOfficialComplaintPdf(params: {
  reportId: string;
  viewerId?: string | null;
}): Promise<{ url: string }> {
  const { reportId, viewerId } = params;
  const url = new URL(`/api/reports/${reportId}/official-complaint.pdf`, getApiUrl());
  // Add viewer header for consistency (and future access control), even though the endpoint is public today.
  const headers: Record<string, string> = {};
  if (viewerId) headers['X-User-Id'] = viewerId;

  // For native, we’ll download via FileSystem using the returned URL.
  // For web, the UI can just open this URL to trigger the browser download.
  // We still do a lightweight fetch here to fail fast if the PDF can’t be generated.
  const res = await fetch(url.toString(), { credentials: 'include', headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || 'Failed to generate PDF');
  }
  return { url: url.toString() };
}

export async function createReport(input: {
  title: string;
  description: string;
  category: IssueCategory;
  latitude: number;
  longitude: number;
  address: string;
  wardNumber?: string;
  imageUris: string[];
  reporterId: string;
  isAnonymous?: boolean;
  isEmergency?: boolean;
  ignoreDuplicate?: boolean;
}): Promise<{ report: Report; citizen: UserProfile }> {
  const urlParams = new URLSearchParams();
  if (input.ignoreDuplicate) urlParams.set('ignoreDuplicate', 'true');
  const route = '/api/reports' + (urlParams.toString() ? `?${urlParams.toString()}` : '');
  
  const res = await apiRequest('POST', route, input, { 'X-User-Id': input.reporterId });
  const data = await res.json();
  return {
    report: mapReport(data.report),
    citizen: mapProfile(data.citizen),
  };
}

export async function getStatusUpdates(reportId: string): Promise<StatusUpdate[]> {
  const data = await apiFetch<any[]>(`/api/reports/${reportId}/updates`);
  return data.map(mapStatusUpdate);
}

export async function withdrawReport(reportId: string, userId: string): Promise<void> {
  await apiRequest('DELETE', `/api/reports/${reportId}/withdraw`, undefined, { 'X-User-Id': userId });
}

export async function upvoteReport(reportId: string, userId: string): Promise<{ upvoteCount: number; upvoted: boolean }> {
  const res = await apiRequest('POST', `/api/reports/${reportId}/upvote`, undefined, { 'X-User-Id': userId });
  return res.json();
}

export async function voteOnReport(reportId: string, userId: string): Promise<{ upvoteCount: number; upvoted: boolean }> {
  const res = await apiRequest('POST', `/api/reports/${reportId}/vote`, undefined, { 'X-User-Id': userId });
  return res.json();
}

export async function unvoteReport(reportId: string, userId: string): Promise<{ upvoteCount: number; upvoted: boolean }> {
  const res = await apiRequest('DELETE', `/api/reports/${reportId}/vote`, undefined, { 'X-User-Id': userId });
  return res.json();
}

export async function getVoteStatus(reportId: string, userId: string): Promise<{ voted: boolean; voteCount: number }> {
  const url = new URL(`/api/reports/${reportId}/vote-status`, getApiUrl());
  const res = await fetch(url.toString(), {
    credentials: 'include',
    headers: { 'X-User-Id': userId },
  });
  if (!res.ok) return { voted: false, voteCount: 0 };
  return res.json();
}

export async function submitCitizenFeedback(
  reportId: string,
  userId: string,
  feedback: 'confirmed' | 'disputed',
  note?: string,
): Promise<Report> {
  const res = await apiRequest('POST', `/api/reports/${reportId}/feedback`, { feedback, note }, { 'X-User-Id': userId });
  const data = await res.json();
  return mapReport(data);
}

export async function reopenReport(
  reportId: string,
  userId: string,
  note?: string,
): Promise<Report> {
  const res = await apiRequest('POST', `/api/reports/${reportId}/reopen`, { note }, { 'X-User-Id': userId });
  const data = await res.json();
  return mapReport(data);
}

export async function confirmReport(
  reportId: string,
  userId: string,
  note?: string,
): Promise<Report> {
  const res = await apiRequest('POST', `/api/reports/${reportId}/confirm-resolved`, { note }, { 'X-User-Id': userId });
  const data = await res.json();
  return mapReport(data);
}

export async function getComments(reportId: string): Promise<ReportComment[]> {
  const data = await apiFetch<any[]>(`/api/reports/${reportId}/comments`);
  return data.map(d => ({
    id: d.id,
    reportId: d.reportId ?? d.report_id,
    authorId: d.authorId ?? d.author_id,
    authorName: d.authorName ?? d.author_name ?? 'Citizen',
    body: d.body,
    createdAt: d.createdAt ?? d.created_at,
  }));
}

export async function postComment(reportId: string, userId: string, body: string): Promise<ReportComment> {
  const res = await apiRequest('POST', `/api/reports/${reportId}/comments`, { body }, { 'X-User-Id': userId });
  const d = await res.json();
  return {
    id: d.id,
    reportId: d.reportId ?? d.report_id,
    authorId: d.authorId ?? d.author_id,
    authorName: d.authorName ?? d.author_name ?? 'Citizen',
    body: d.body,
    createdAt: d.createdAt ?? d.created_at,
  };
}

export async function getLeaderboard(): Promise<LeaderboardEntry[]> {
  const data = await apiFetch<any[]>('/api/leaderboard');
  return data.map((d, i) => ({
    id: d.id,
    fullName: d.fullName || d.full_name || 'Citizen',
    impactPoints: d.impactPoints ?? d.impact_points ?? 0,
    totalReports: d.totalReports ?? d.total_reports ?? 0,
    resolvedReports: d.resolvedReports ?? d.resolved_reports ?? 0,
    rank: d.rank ?? i + 1,
  }));
}

export type CategoryStats = {
  total: number;
  pending: number;
  verified: number;
  in_progress: number;
  resolved: number;
  rejected: number;
};

export async function getPublicStats(): Promise<{
  total: number;
  resolved: number;
  responseRate: number;
  avgResolutionDays: number | null;
  byCategory: Record<string, CategoryStats>;
  avgResolutionDaysByCategory: Record<string, number | null>;
}> {
  const data = await apiFetch<any>('/api/stats');
  return {
    total: data.total ?? 0,
    resolved: data.resolved ?? 0,
    responseRate: data.responseRate ?? 0,
    avgResolutionDays: data.avgResolutionDays ?? null,
    byCategory: data.byCategory ?? {},
    avgResolutionDaysByCategory: data.avgResolutionDaysByCategory ?? {},
  };
}

// ─── Mappers ──────────────────────────────────────────────────────────────────

function mapProfile(d: any): UserProfile {
  return {
    id: d.id,
    fullName: d.fullName ?? d.full_name ?? 'Citizen',
    phone: d.phone ?? '',
    expoPushToken: d.expoPushToken ?? d.expo_push_token ?? undefined,
    impactPoints: d.impactPoints ?? d.impact_points ?? 0,
    totalReports: d.totalReports ?? d.total_reports ?? 0,
    resolvedReports: d.resolvedReports ?? d.resolved_reports ?? 0,
    wardNumber: d.wardNumber ?? d.ward_number,
    createdAt: d.createdAt ?? d.created_at ?? new Date().toISOString(),
  };
}

function normalizeImageUri(uri: unknown): string {
  const u = typeof uri === 'string' ? uri.trim() : '';
  if (!u) return '';

  // If object storage mount paths leaked into DB (e.g. "/replit-objstore-.../public/<file>.jpg"),
  // normalize them into our canonical served path.
  const m = u.match(/\/public\/([a-f0-9-]+\.(?:jpg|jpeg|png|gif))$/i);
  if (m?.[1]) return `/api/images/${m[1]}`;

  // If we stored an absolute URL to our own `/api/images/...` in the past, rewrite to the current API origin.
  // This avoids localhost vs 10.0.2.2 breakage across web/admin/mobile.
  try {
    const parsed = new URL(u);
    if (parsed.pathname.startsWith('/api/images/')) {
      const base = new URL(getApiUrl());
      return `${base.origin}${parsed.pathname}`;
    }
  } catch {
    // not an absolute URL
  }

  return u;
}

function mapReport(d: any): Report {
  return {
    id: d.id,
    title: d.title,
    description: d.description,
    category: d.category,
    status: d.status,
    priority: d.priority ?? 5,
    latitude: d.latitude,
    longitude: d.longitude,
    address: d.address,
    wardNumber: d.wardNumber ?? d.ward_number,
    imageUris: (d.imageUris ?? d.image_uris ?? []).map(normalizeImageUri).filter(Boolean),
    resolutionImageUrl: normalizeImageUri(d.resolutionImageUrl ?? d.resolution_image_url) || null,
    reporterId: d.reporterId ?? d.reporter_id,
    reporterName: d.reporterName ?? d.reporter_name,
    isAnonymous: d.isAnonymous ?? d.is_anonymous ?? false,
    aiSummary: d.aiSummary ?? d.ai_summary,
    aiTags: d.aiTags ?? d.ai_tags ?? [],
    aiPriorityReason: d.aiPriorityReason ?? d.ai_priority_reason,
    isEmergency: d.isEmergency ?? d.is_emergency ?? false,
    upvoteCount: d.upvoteCount ?? d.upvote_count ?? 0,
    upvotedBy: d.upvotedBy ?? d.upvoted_by ?? [],
    viewerHasUpvoted: d.viewerHasUpvoted,
    citizenFeedback: d.citizenFeedback ?? d.citizen_feedback ?? null,
    citizenFeedbackNote: d.citizenFeedbackNote ?? d.citizen_feedback_note ?? null,
    citizenFeedbackAt: d.citizenFeedbackAt ?? d.citizen_feedback_at ?? null,
    createdAt: d.createdAt ?? d.created_at,
    updatedAt: d.updatedAt ?? d.updated_at,
    resolvedAt: d.resolvedAt ?? d.resolved_at,
  };
}

function mapStatusUpdate(d: any): StatusUpdate {
  return {
    id: d.id,
    reportId: d.reportId ?? d.report_id,
    oldStatus: d.oldStatus ?? d.old_status ?? null,
    newStatus: d.newStatus ?? d.new_status,
    note: d.note,
    authorName: d.authorName ?? d.author_name ?? 'System',
    createdAt: d.createdAt ?? d.created_at,
  };
}
