import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, jsonb, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Users table for Discord bot
export const users = pgTable("users", {
  id: varchar("id").primaryKey(), // Discord user ID
  username: text("username").notNull(),
  discriminator: text("discriminator"),
  displayName: text("display_name"),
  afkStatus: boolean("afk_status").notNull().default(false),
  afkMessage: text("afk_message"),
  afkStartTime: timestamp("afk_start_time"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Deleted messages for snipe command
export const deletedMessages = pgTable("deleted_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  messageId: varchar("message_id").notNull(),
  channelId: varchar("channel_id").notNull(),
  guildId: varchar("guild_id").notNull(),
  authorId: varchar("author_id").notNull(),
  authorUsername: text("author_username").notNull(),
  content: text("content").notNull(),
  deletedAt: timestamp("deleted_at").defaultNow().notNull(),
});

// AFK mentions tracking
export const afkMentions = pgTable("afk_mentions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  afkUserId: varchar("afk_user_id").notNull().references(() => users.id),
  mentionerId: varchar("mentioner_id").notNull(),
  mentionerUsername: text("mentioner_username").notNull(),
  messageContent: text("message_content").notNull(),
  messageId: varchar("message_id").notNull(),
  channelId: varchar("channel_id").notNull(),
  mentionedAt: timestamp("mentioned_at").defaultNow().notNull(),
});

// Custom admin commands
export const customCommands = pgTable("custom_commands", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  guildId: varchar("guild_id").notNull(),
  commandName: text("command_name").notNull(),
  commandType: text("command_type").notNull(), // 'ban', 'kick', 'timeout', etc.
  response: text("response"),
  requiredRole: varchar("required_role"),
  createdBy: varchar("created_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Timeout tracking
export const timeouts = pgTable("timeouts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  guildId: varchar("guild_id").notNull(),
  userId: varchar("user_id").notNull(),
  moderatorId: varchar("moderator_id").notNull(),
  reason: text("reason"),
  duration: text("duration").notNull(), // formatted duration like "1d", "2h", etc.
  expiresAt: timestamp("expires_at").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Insert schemas
export const insertUserSchema = createInsertSchema(users).omit({
  createdAt: true,
});

export const insertDeletedMessageSchema = createInsertSchema(deletedMessages).omit({
  id: true,
  deletedAt: true,
});

export const insertAfkMentionSchema = createInsertSchema(afkMentions).omit({
  id: true,
  mentionedAt: true,
});

export const insertCustomCommandSchema = createInsertSchema(customCommands).omit({
  id: true,
  createdAt: true,
});

export const insertTimeoutSchema = createInsertSchema(timeouts).omit({
  id: true,
  createdAt: true,
});

// Tickets table
export const tickets = pgTable("tickets", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  guildId: varchar("guild_id").notNull(),
  channelId: varchar("channel_id").notNull(),
  ticketNumber: integer("ticket_number").notNull(),
  ticketType: text("ticket_type").notNull(), // 'تشهير', 'استفسار', 'استلام'
  createdBy: varchar("created_by").notNull(),
  claimedBy: varchar("claimed_by"),
  assistantId: varchar("assistant_id"),
  status: text("status").notNull().default('open'), // 'open', 'claimed', 'closed'
  createdAt: timestamp("created_at").defaultNow().notNull(),
  closedAt: timestamp("closed_at"),
});

// Support points table
export const supportPoints = pgTable("support_points", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  guildId: varchar("guild_id").notNull(),
  userId: varchar("user_id").notNull(),
  points: integer("points").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Persistent embeds table
export const persistentEmbeds = pgTable("persistent_embeds", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  guildId: varchar("guild_id").notNull(),
  channelId: varchar("channel_id").notNull(),
  messageId: varchar("message_id").notNull(),
  embedType: text("embed_type").notNull(), // 'support'
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Insert schemas
export const insertTicketSchema = createInsertSchema(tickets).omit({
  id: true,
  createdAt: true,
});

export const insertSupportPointsSchema = createInsertSchema(supportPoints).omit({
  id: true,
  updatedAt: true,
});

export const insertPersistentEmbedSchema = createInsertSchema(persistentEmbeds).omit({
  id: true,
  createdAt: true,
});

// Types
export type User = typeof users.$inferSelect;
export type DeletedMessage = typeof deletedMessages.$inferSelect;
export type AfkMention = typeof afkMentions.$inferSelect;
export type CustomCommand = typeof customCommands.$inferSelect;
export type Timeout = typeof timeouts.$inferSelect;
export type Ticket = typeof tickets.$inferSelect;
export type SupportPoints = typeof supportPoints.$inferSelect;
export type PersistentEmbed = typeof persistentEmbeds.$inferSelect;

export type InsertUser = z.infer<typeof insertUserSchema>;
export type InsertDeletedMessage = z.infer<typeof insertDeletedMessageSchema>;
export type InsertAfkMention = z.infer<typeof insertAfkMentionSchema>;
export type InsertCustomCommand = z.infer<typeof insertCustomCommandSchema>;
export type InsertTimeout = z.infer<typeof insertTimeoutSchema>;
export type InsertTicket = z.infer<typeof insertTicketSchema>;
export type InsertSupportPoints = z.infer<typeof insertSupportPointsSchema>;
export type InsertPersistentEmbed = z.infer<typeof insertPersistentEmbedSchema>;