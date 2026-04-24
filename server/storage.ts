import { drizzle } from "drizzle-orm/node-postgres";
import { eq, desc, sql, and, gte, between } from "drizzle-orm";
import { Pool } from "pg";
import {
  citizenProfiles,
  reports,
  statusUpdates,
  reportComments,
  reportVotes,
  users,
  type CitizenProfile,
  type Report,
  type StatusUpdate,
  type User,
  type InsertUser,
} from "@shared/schema";

function shouldUseSsl(connectionString: string): boolean {
  try {
    const u = new URL(connectionString);
    const sslmode = (u.searchParams.get("sslmode") || "").toLowerCase();
    if (sslmode === "require" || sslmode === "verify-ca" || sslmode === "verify-full") return true;
    const host = (u.hostname || "").toLowerCase();
    if (host.endsWith(".postgres.database.azure.com")) return true;
  } catch {
    // If parsing fails, fall back to env flag.
  }
  return (process.env.PG_SSL || "").trim().toLowerCase() === "true";
}

const connectionString = process.env.DATABASE_URL || "";
export const pool = new Pool({
  connectionString,
  // Azure Database for PostgreSQL (Flexible Server) requires SSL.
  ...(connectionString && shouldUseSsl(connectionString)
    ? { ssl: { rejectUnauthorized: false } }
    : {}),
});
export const db = drizzle(pool);

export async function assertDatabaseConnection(): Promise<void> {
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  await pool.query("select 1 as ok");
}

export interface IStorage {
  // Citizen Profiles
  getCitizenProfile(id: string): Promise<CitizenProfile | undefined>;
  upsertCitizenProfile(profile: { id: string; fullName: string; phone: string; wardNumber?: string }): Promise<CitizenProfile>;
  updateCitizenProfile(id: string, updates: Partial<CitizenProfile>): Promise<CitizenProfile>;
  deleteCitizenProfile(id: string): Promise<void>;
  deleteCitizenAccount(id: string): Promise<void>;

  // Reports
  getAllReports(limit?: number, offset?: number): Promise<Report[]>;
  getMyReports(reporterId: string): Promise<Report[]>;
  getReportById(id: string): Promise<Report | undefined>;
  findNearbyRecentReports(lat: number, lng: number, radiusDeg?: number): Promise<Report[]>;
  createReport(data: {
    id: string;
    title: string;
    description: string;
    category: string;
    priority: number;
    priorityScore?: number;
    latitude: number;
    longitude: number;
    address: string;
    wardNumber?: string;
    imageUris: string[];
    resolutionImageUrl?: string | null;
    reporterId: string;
    reporterName: string;
    isAnonymous?: boolean;
    isEmergency?: boolean;
  }): Promise<Report>;
  updateReportStatus(
    id: string,
    status: string,
    params?: { resolvedAt?: Date | null; resolutionImageUrl?: string | null },
  ): Promise<Report | undefined>;
  updateReportAI(id: string, aiSummary: string, aiTags: string[], aiPriorityReason: string, priority: number): Promise<void>;
  deleteReport(id: string): Promise<void>;

  // Status Updates
  getStatusUpdates(reportId: string): Promise<StatusUpdate[]>;
  createStatusUpdate(data: {
    id: string;
    reportId: string;
    oldStatus: string | null;
    newStatus: string;
    note: string;
    authorName: string;
    isAdminUpdate: boolean;
  }): Promise<StatusUpdate>;

  // Leaderboard
  getLeaderboard(): Promise<CitizenProfile[]>;

  // Users (legacy)
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
}

export class DrizzleStorage implements IStorage {
  async getCitizenProfile(id: string): Promise<CitizenProfile | undefined> {
    const [profile] = await db.select().from(citizenProfiles).where(eq(citizenProfiles.id, id));
    return profile;
  }

  async upsertCitizenProfile(data: { id: string; fullName: string; phone: string; wardNumber?: string }): Promise<CitizenProfile> {
    const existing = await this.getCitizenProfile(data.id);
    if (existing) {
      const [updated] = await db
        .update(citizenProfiles)
        .set({
          fullName: data.fullName,
          phone: data.phone,
          ...(data.wardNumber !== undefined ? { wardNumber: data.wardNumber } : {}),
          updatedAt: new Date(),
        })
        .where(eq(citizenProfiles.id, data.id))
        .returning();
      return updated;
    }
    const [created] = await db
      .insert(citizenProfiles)
      .values({
        id: data.id,
        fullName: data.fullName,
        phone: data.phone,
        ...(data.wardNumber ? { wardNumber: data.wardNumber } : {}),
      })
      .returning();
    return created;
  }

  async updateCitizenProfile(id: string, updates: Partial<CitizenProfile>): Promise<CitizenProfile> {
    const [updated] = await db
      .update(citizenProfiles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(citizenProfiles.id, id))
      .returning();
    return updated;
  }

  async deleteCitizenProfile(id: string): Promise<void> {
    const myReports = await this.getMyReports(id);
    for (const report of myReports) {
      await db.delete(statusUpdates).where(eq(statusUpdates.reportId, report.id));
    }
    await db.delete(reports).where(eq(reports.reporterId, id));
    await db.delete(citizenProfiles).where(eq(citizenProfiles.id, id));
  }

  async getAllReports(limit: number = 50, offset: number = 0): Promise<Report[]> {
    return db
      .select()
      .from(reports)
      .orderBy(desc(reports.priorityScore), desc(reports.createdAt))
      .limit(limit)
      .offset(offset);
  }

  async getMyReports(reporterId: string): Promise<Report[]> {
    return db.select().from(reports).where(eq(reports.reporterId, reporterId)).orderBy(desc(reports.createdAt));
  }

  async getReportById(id: string): Promise<Report | undefined> {
    const [report] = await db.select().from(reports).where(eq(reports.id, id));
    return report;
  }

  async findNearbyRecentReports(lat: number, lng: number, radiusDeg: number = 0.005): Promise<Report[]> {
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    return db.select().from(reports).where(
      and(
        gte(reports.createdAt, fortyEightHoursAgo),
        between(reports.latitude, lat - radiusDeg, lat + radiusDeg),
        between(reports.longitude, lng - radiusDeg, lng + radiusDeg)
      )
    ).orderBy(desc(reports.createdAt));
  }

  async createReport(data: {
    id: string;
    title: string;
    description: string;
    category: string;
    priority: number;
    priorityScore?: number;
    latitude: number;
    longitude: number;
    address: string;
    wardNumber?: string;
    imageUris: string[];
    resolutionImageUrl?: string | null;
    reporterId: string;
    reporterName: string;
    isAnonymous?: boolean;
    isEmergency?: boolean;
  }): Promise<Report> {
    const [report] = await db.insert(reports).values({
      ...data,
      isAnonymous: data.isAnonymous ?? false,
      isEmergency: data.isEmergency ?? false,
      ...(typeof data.priorityScore === "number" ? { priorityScore: data.priorityScore } : {}),
    }).returning();
    return report;
  }

  async updateReportStatus(
    id: string,
    status: string,
    params?: { resolvedAt?: Date | null; resolutionImageUrl?: string | null },
  ): Promise<Report | undefined> {
    const [updated] = await db
      .update(reports)
      .set({
        status,
        updatedAt: new Date(),
        ...(params?.resolvedAt === undefined ? {} : { resolvedAt: params.resolvedAt }),
        ...(params?.resolutionImageUrl === undefined ? {} : { resolutionImageUrl: params.resolutionImageUrl }),
      })
      .where(eq(reports.id, id))
      .returning();
    return updated;
  }

  async updateReportAI(id: string, aiSummary: string, aiTags: string[], aiPriorityReason: string, priority: number): Promise<void> {
    await db
      .update(reports)
      .set({ aiSummary, aiTags, aiPriorityReason, priority, updatedAt: new Date() })
      .where(eq(reports.id, id));
  }

  async deleteReport(id: string): Promise<void> {
    await db.delete(statusUpdates).where(eq(statusUpdates.reportId, id));
    await db.delete(reportComments).where(eq(reportComments.reportId, id));
    await db.delete(reportVotes).where(eq(reportVotes.reportId, id));
    await db.delete(reports).where(eq(reports.id, id));
  }

  async deleteCitizenAccount(id: string): Promise<void> {
    // Delete all votes by this user
    await db.delete(reportVotes).where(eq(reportVotes.citizenId, id));
    
    // Delete all comments by this user
    await db.delete(reportComments).where(eq(reportComments.authorId, id));
    
    // Find and delete all reports by this user (which cascades to statuses, comments, and votes on those reports)
    const userReports = await db.select({ id: reports.id }).from(reports).where(eq(reports.reporterId, id));
    for (const r of userReports) {
      await this.deleteReport(r.id);
    }
    
    // Finally, delete the citizen profile
    await db.delete(citizenProfiles).where(eq(citizenProfiles.id, id));
  }

  async getStatusUpdates(reportId: string): Promise<StatusUpdate[]> {
    return db
      .select()
      .from(statusUpdates)
      .where(eq(statusUpdates.reportId, reportId))
      .orderBy(statusUpdates.createdAt);
  }

  async createStatusUpdate(data: {
    id: string;
    reportId: string;
    oldStatus: string | null;
    newStatus: string;
    note: string;
    authorName: string;
    isAdminUpdate: boolean;
  }): Promise<StatusUpdate> {
    const [update] = await db.insert(statusUpdates).values(data).returning();
    return update;
  }

  async getLeaderboard(): Promise<CitizenProfile[]> {
    return db
      .select()
      .from(citizenProfiles)
      .where(sql`${citizenProfiles.impactPoints} > 0`)
      .orderBy(desc(citizenProfiles.impactPoints))
      .limit(50);
  }

  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }
}

export const storage = new DrizzleStorage();
