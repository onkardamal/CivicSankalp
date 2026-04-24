import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, real, timestamp, jsonb, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const citizenProfiles = pgTable("citizen_profiles", {
  id: varchar("id", { length: 100 }).primaryKey(),
  fullName: text("full_name").notNull().default("Citizen"),
  phone: text("phone").notNull().default(""),
  expoPushToken: text("expo_push_token"),
  impactPoints: integer("impact_points").notNull().default(0),
  totalReports: integer("total_reports").notNull().default(0),
  resolvedReports: integer("resolved_reports").notNull().default(0),
  wardNumber: text("ward_number"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const reports = pgTable("reports", {
  id: varchar("id", { length: 100 }).primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 50 }).notNull(),
  status: varchar("status", { length: 50 }).notNull().default("pending"),
  priority: integer("priority").notNull().default(5),
  priorityScore: integer("priority_score").notNull().default(1),
  latitude: real("latitude").notNull(),
  longitude: real("longitude").notNull(),
  address: text("address").notNull(),
  wardNumber: text("ward_number"),
  imageUris: jsonb("image_uris").$type<string[]>().default([]),
  resolutionImageUrl: text("resolution_image_url"),
  reporterId: varchar("reporter_id", { length: 100 }).notNull(),
  reporterName: text("reporter_name").notNull(),
  isAnonymous: boolean("is_anonymous").notNull().default(false),
  aiSummary: text("ai_summary"),
  aiTags: jsonb("ai_tags").$type<string[]>().default([]),
  aiPriorityReason: text("ai_priority_reason"),
  isEmergency: boolean("is_emergency").notNull().default(false),
  upvoteCount: integer("upvote_count").notNull().default(0),
  upvotedBy: jsonb("upvoted_by").$type<string[]>().default([]),
  citizenFeedback: varchar("citizen_feedback", { length: 20 }),
  citizenFeedbackNote: text("citizen_feedback_note"),
  citizenFeedbackAt: timestamp("citizen_feedback_at"),
  resolvedAt: timestamp("resolved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const statusUpdates = pgTable("status_updates", {
  id: varchar("id", { length: 100 }).primaryKey().default(sql`gen_random_uuid()`),
  reportId: varchar("report_id", { length: 100 }).notNull(),
  oldStatus: varchar("old_status", { length: 50 }),
  newStatus: varchar("new_status", { length: 50 }).notNull(),
  note: text("note").notNull(),
  authorName: text("author_name").notNull().default("System"),
  isAdminUpdate: boolean("is_admin_update").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const reportComments = pgTable("report_comments", {
  id: varchar("id", { length: 100 }).primaryKey().default(sql`gen_random_uuid()`),
  reportId: varchar("report_id", { length: 100 }).notNull(),
  authorId: varchar("author_id", { length: 100 }).notNull(),
  authorName: text("author_name").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const reportVotes = pgTable("report_votes", {
  id: varchar("id", { length: 100 }).primaryKey().default(sql`gen_random_uuid()`),
  reportId: varchar("report_id", { length: 100 }).notNull(),
  citizenId: varchar("citizen_id", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const users = pgTable("users", {
  id: varchar("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertCitizenProfileSchema = createInsertSchema(citizenProfiles);
export const insertReportSchema = createInsertSchema(reports);
export const insertStatusUpdateSchema = createInsertSchema(statusUpdates);
export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type CitizenProfile = typeof citizenProfiles.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type StatusUpdate = typeof statusUpdates.$inferSelect;
