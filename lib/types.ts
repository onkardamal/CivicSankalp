import { IssueCategory, IssueStatus } from '@/constants/categories';

export interface UserProfile {
  id: string;
  fullName: string;
  phone: string;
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
  reporterId: string;
  reporterName: string;
  aiSummary?: string;
  aiTags?: string[];
  aiPriorityReason?: string;
  isEmergency?: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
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
