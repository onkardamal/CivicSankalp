import { IssueCategory, IssueStatus } from '@/constants/categories';

export interface UserProfile {
  id: string;
  fullName: string;
  phone: string;
  expoPushToken?: string;
  impactPoints: number;
  totalReports: number;
  resolvedReports: number;
  avatarUrl?: string;
  wardNumber?: string;
  createdAt: string;
}

export interface Report {
  id: string;
  title: string;
  description: string;
  category: IssueCategory;
  status: IssueStatus;
  priority: number;
  latitude: number;
  longitude: number;
  address: string;
  wardNumber?: string;
  imageUris: string[];
  resolutionImageUrl?: string | null;
  reporterId: string;
  reporterName: string;
  isAnonymous?: boolean;
  aiSummary?: string;
  aiTags?: string[];
  aiPriorityReason?: string;
  isEmergency?: boolean;
  upvoteCount: number;
  upvotedBy: string[];
  /** When API omits upvotedBy (e.g. anonymous reports), server sends this for the viewer */
  viewerHasUpvoted?: boolean;
  citizenFeedback?: 'confirmed' | 'disputed' | null;
  citizenFeedbackNote?: string | null;
  citizenFeedbackAt?: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface ReportComment {
  id: string;
  reportId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface StatusUpdate {
  id: string;
  reportId: string;
  oldStatus: IssueStatus | null;
  newStatus: IssueStatus;
  note: string;
  authorName: string;
  createdAt: string;
}

export interface LeaderboardEntry {
  id: string;
  fullName: string;
  impactPoints: number;
  totalReports: number;
  resolvedReports: number;
  rank: number;
}
