import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Report, UserProfile, StatusUpdate, LeaderboardEntry } from './types';
import { IssueCategory, IssueStatus } from '@/constants/categories';

const KEYS = {
  USER: 'civicsankalp_user',
  REPORTS: 'civicsankalp_reports',
  STATUS_UPDATES: 'civicsankalp_status_updates',
};

function generateSampleData(): { user: UserProfile; reports: Report[]; updates: StatusUpdate[] } {
  const userId = 'user_default';
  const now = new Date().toISOString();
  const user: UserProfile = {
    id: userId,
    fullName: 'Citizen',
    phone: '+91 98765 43210',
    impactPoints: 0,
    totalReports: 0,
    resolvedReports: 0,
    createdAt: now,
  };

  const sampleReports: Report[] = [
    {
      id: 'sample_1',
      title: 'Large pothole on MG Road near bus stop',
      description: 'There is a large pothole approximately 2 feet wide on the main MG Road near the central bus stop. Multiple vehicles have been damaged and it poses a serious risk to two-wheelers especially during rain.',
      category: 'road',
      status: 'in_progress',
      priority: 8,
      latitude: 12.9716,
      longitude: 77.5946,
      address: 'MG Road, Near Central Bus Stop, Bengaluru',
      imageUris: [],
      reporterId: 'user_sample_1',
      reporterName: 'Priya Sharma',
      createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
      updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    },
    {
      id: 'sample_2',
      title: 'Garbage dumping near residential area',
      description: 'Residents are dumping garbage on the empty plot next to Sunshine Apartments. The waste has been accumulating for over a week and is attracting stray animals and mosquitoes. Urgent cleanup needed.',
      category: 'waste',
      status: 'verified',
      priority: 7,
      latitude: 12.9352,
      longitude: 77.6245,
      address: 'Near Sunshine Apartments, Koramangala, Bengaluru',
      imageUris: [],
      reporterId: 'user_sample_2',
      reporterName: 'Amit Patel',
      createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      updatedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
    },
    {
      id: 'sample_3',
      title: 'Broken streetlight on 5th Cross Road',
      description: 'The streetlight at the corner of 5th Cross Road and 2nd Main has been non-functional for two weeks. The area becomes very dark at night making it unsafe for pedestrians and residents.',
      category: 'electricity',
      status: 'pending',
      priority: 6,
      latitude: 12.9783,
      longitude: 77.6408,
      address: '5th Cross Road, Indiranagar, Bengaluru',
      imageUris: [],
      reporterId: 'user_sample_3',
      reporterName: 'Deepa Nair',
      createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
      updatedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
    },
    {
      id: 'sample_4',
      title: 'Water pipeline leaking on main street',
      description: 'A water pipeline has been leaking for the past three days on the main street near Jayanagar 4th Block. Clean water is being wasted continuously and the road has become slippery.',
      category: 'water',
      status: 'resolved',
      priority: 9,
      latitude: 12.9250,
      longitude: 77.5938,
      address: 'Main Street, Jayanagar 4th Block, Bengaluru',
      imageUris: [],
      reporterId: 'user_sample_4',
      reporterName: 'Rajesh Kumar',
      createdAt: new Date(Date.now() - 10 * 86400000).toISOString(),
      updatedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      resolvedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
    {
      id: 'sample_5',
      title: 'Blocked drainage causing flooding',
      description: 'The drainage near the market area in Malleshwaram is completely blocked with debris. Even light rain causes waterlogging on the road, disrupting traffic and daily commute.',
      category: 'drainage',
      status: 'pending',
      priority: 7,
      latitude: 12.9965,
      longitude: 77.5713,
      address: 'Market Area, Malleshwaram, Bengaluru',
      imageUris: [],
      reporterId: 'user_sample_5',
      reporterName: 'Kavitha Reddy',
      createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    },
  ];

  const sampleUpdates: StatusUpdate[] = [
    {
      id: 'update_1',
      reportId: 'sample_1',
      oldStatus: 'pending',
      newStatus: 'verified',
      note: 'Issue verified by field inspector. Pothole confirmed at reported location.',
      authorName: 'Municipal Officer',
      createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
    },
    {
      id: 'update_2',
      reportId: 'sample_1',
      oldStatus: 'verified',
      newStatus: 'in_progress',
      note: 'Road repair crew has been dispatched. Work expected to complete in 3 days.',
      authorName: 'Road Dept. Supervisor',
      createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    },
    {
      id: 'update_3',
      reportId: 'sample_4',
      oldStatus: 'in_progress',
      newStatus: 'resolved',
      note: 'Pipeline has been repaired and water supply restored. Area cleaned up.',
      authorName: 'Water Board Engineer',
      createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
  ];

  return { user, reports: sampleReports, updates: sampleUpdates };
}

export async function initializeData(): Promise<void> {
  const existingUser = await AsyncStorage.getItem(KEYS.USER);
  if (!existingUser) {
    const { user, reports, updates } = generateSampleData();
    await AsyncStorage.setItem(KEYS.USER, JSON.stringify(user));
    await AsyncStorage.setItem(KEYS.REPORTS, JSON.stringify(reports));
    await AsyncStorage.setItem(KEYS.STATUS_UPDATES, JSON.stringify(updates));
  }
}

export async function getUserProfile(): Promise<UserProfile> {
  const data = await AsyncStorage.getItem(KEYS.USER);
  if (!data) {
    await initializeData();
    return getUserProfile();
  }
  return JSON.parse(data);
}

export async function updateUserProfile(updates: Partial<UserProfile>): Promise<UserProfile> {
  const user = await getUserProfile();
  const updated = { ...user, ...updates };
  await AsyncStorage.setItem(KEYS.USER, JSON.stringify(updated));
  return updated;
}

export async function getAllReports(): Promise<Report[]> {
  const data = await AsyncStorage.getItem(KEYS.REPORTS);
  if (!data) return [];
  const reports: Report[] = JSON.parse(data);
  return reports.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function getMyReports(userId: string): Promise<Report[]> {
  const all = await getAllReports();
  return all.filter(r => r.reporterId === userId);
}

export async function getReportById(id: string): Promise<Report | undefined> {
  const all = await getAllReports();
  return all.find(r => r.id === id);
}

export async function createReport(input: {
  title: string;
  description: string;
  category: IssueCategory;
  latitude: number;
  longitude: number;
  address: string;
  imageUris: string[];
}): Promise<Report> {
  const user = await getUserProfile();
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();

  const report: Report = {
    id,
    title: input.title,
    description: input.description,
    category: input.category,
    status: 'pending',
    priority: 5,
    latitude: input.latitude,
    longitude: input.longitude,
    address: input.address,
    imageUris: input.imageUris,
    reporterId: user.id,
    reporterName: user.fullName,
    createdAt: now,
    updatedAt: now,
  };

  const reports = await getAllReports();
  reports.unshift(report);
  await AsyncStorage.setItem(KEYS.REPORTS, JSON.stringify(reports));

  await updateUserProfile({
    impactPoints: user.impactPoints + 5,
    totalReports: user.totalReports + 1,
  });

  const update: StatusUpdate = {
    id: Crypto.randomUUID(),
    reportId: id,
    oldStatus: null,
    newStatus: 'pending',
    note: 'Report submitted successfully. Under review by municipal authorities.',
    authorName: 'System',
    createdAt: now,
  };
  const updates = await getStatusUpdates(id);
  updates.push(update);
  const allUpdates = JSON.parse(await AsyncStorage.getItem(KEYS.STATUS_UPDATES) || '[]');
  allUpdates.push(update);
  await AsyncStorage.setItem(KEYS.STATUS_UPDATES, JSON.stringify(allUpdates));

  return report;
}

export async function getStatusUpdates(reportId: string): Promise<StatusUpdate[]> {
  const data = await AsyncStorage.getItem(KEYS.STATUS_UPDATES);
  if (!data) return [];
  const all: StatusUpdate[] = JSON.parse(data);
  return all
    .filter(u => u.reportId === reportId)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export async function getLeaderboard(): Promise<LeaderboardEntry[]> {
  const user = await getUserProfile();
  const sampleLeaders: LeaderboardEntry[] = [
    { id: 'leader_1', fullName: 'Priya Sharma', impactPoints: 285, totalReports: 32, resolvedReports: 18, rank: 1 },
    { id: 'leader_2', fullName: 'Rajesh Kumar', impactPoints: 240, totalReports: 28, resolvedReports: 15, rank: 2 },
    { id: 'leader_3', fullName: 'Ananya Gupta', impactPoints: 195, totalReports: 22, resolvedReports: 12, rank: 3 },
    { id: 'leader_4', fullName: 'Vikram Singh', impactPoints: 170, totalReports: 20, resolvedReports: 10, rank: 4 },
    { id: 'leader_5', fullName: 'Deepa Nair', impactPoints: 145, totalReports: 17, resolvedReports: 9, rank: 5 },
    { id: 'leader_6', fullName: 'Amit Patel', impactPoints: 120, totalReports: 14, resolvedReports: 7, rank: 6 },
    { id: 'leader_7', fullName: 'Kavitha Reddy', impactPoints: 95, totalReports: 11, resolvedReports: 5, rank: 7 },
    { id: 'leader_8', fullName: 'Suresh Menon', impactPoints: 75, totalReports: 9, resolvedReports: 4, rank: 8 },
    { id: 'leader_9', fullName: 'Meera Iyer', impactPoints: 60, totalReports: 7, resolvedReports: 3, rank: 9 },
    { id: 'leader_10', fullName: 'Arun Joshi', impactPoints: 45, totalReports: 5, resolvedReports: 2, rank: 10 },
  ];

  const userEntry: LeaderboardEntry = {
    id: user.id,
    fullName: user.fullName,
    impactPoints: user.impactPoints,
    totalReports: user.totalReports,
    resolvedReports: user.resolvedReports,
    rank: 0,
  };

  const combined = [...sampleLeaders];
  const existingIdx = combined.findIndex(l => l.id === user.id);
  if (existingIdx === -1 && user.impactPoints > 0) {
    combined.push(userEntry);
  }

  combined.sort((a, b) => b.impactPoints - a.impactPoints);
  combined.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });

  return combined;
}

export async function deleteReport(reportId: string): Promise<void> {
  const reports = await getAllReports();
  const filtered = reports.filter(r => r.id !== reportId);
  await AsyncStorage.setItem(KEYS.REPORTS, JSON.stringify(filtered));
}
