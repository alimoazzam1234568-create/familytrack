import {
  double,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const profiles = mysqlTable(
  "profiles",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    displayName: varchar("displayName", { length: 160 }).notNull(),
    avatarUrl: varchar("avatarUrl", { length: 500 }),
    timezone: varchar("timezone", { length: 64 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({ userUnique: uniqueIndex("profiles_user_unique").on(table.userId) }),
);

export const groups = mysqlTable(
  "groups",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: int("ownerId").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    inviteCode: varchar("inviteCode", { length: 24 }).notNull().unique(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ ownerIndex: index("groups_owner_idx").on(table.ownerId) }),
);

export const groupMembers = mysqlTable(
  "group_members",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    groupId: varchar("groupId", { length: 36 }).notNull().references(() => groups.id, { onDelete: "cascade" }),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: mysqlEnum("status", ["pending", "active", "removed"]).default("pending").notNull(),
    role: mysqlEnum("role", ["owner", "member"]).default("member").notNull(),
    joinedAt: timestamp("joinedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ groupIndex: index("group_members_group_idx").on(table.groupId), userIndex: index("group_members_user_idx").on(table.userId) }),
);

export const invitations = mysqlTable(
  "invitations",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    groupId: varchar("groupId", { length: 36 }).notNull().references(() => groups.id, { onDelete: "cascade" }),
    inviterId: int("inviterId").notNull().references(() => users.id, { onDelete: "cascade" }),
    inviteCode: varchar("inviteCode", { length: 24 }).notNull(),
    invitedEmail: varchar("invitedEmail", { length: 320 }),
    status: mysqlEnum("status", ["pending", "accepted", "rejected", "expired"]).default("pending").notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ groupIndex: index("invitations_group_idx").on(table.groupId), codeIndex: index("invitations_code_idx").on(table.inviteCode) }),
);

export const devices = mysqlTable(
  "devices",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    identifier: varchar("identifier", { length: 160 }).notNull(),
    type: mysqlEnum("type", ["browser", "android", "ios", "unknown"]).default("unknown").notNull(),
    sharingStatus: mysqlEnum("sharingStatus", ["stopped", "active", "unavailable"]).default("stopped").notNull(),
    batteryLevel: int("batteryLevel"),
    lastActiveAt: timestamp("lastActiveAt"),
    lastLocationAt: timestamp("lastLocationAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ userIndex: index("devices_user_idx").on(table.userId), identifierUnique: uniqueIndex("devices_identifier_unique").on(table.identifier) }),
);

export const locationSharingSessions = mysqlTable(
  "location_sharing_sessions",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    deviceId: varchar("deviceId", { length: 36 }).notNull().references(() => devices.id, { onDelete: "cascade" }),
    startedAt: timestamp("startedAt").defaultNow().notNull(),
    endedAt: timestamp("endedAt"),
  },
  table => ({ userIndex: index("sessions_user_idx").on(table.userId), deviceIndex: index("sessions_device_idx").on(table.deviceId) }),
);

export const locations = mysqlTable(
  "locations",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    deviceId: varchar("deviceId", { length: 36 }).notNull().references(() => devices.id, { onDelete: "cascade" }),
    sessionId: varchar("sessionId", { length: 36 }).notNull().references(() => locationSharingSessions.id, { onDelete: "cascade" }),
    latitude: double("latitude").notNull(),
    longitude: double("longitude").notNull(),
    accuracy: double("accuracy"),
    recordedAt: timestamp("recordedAt").defaultNow().notNull(),
  },
  table => ({ sessionIndex: index("locations_session_idx").on(table.sessionId), userTimeIndex: index("locations_user_time_idx").on(table.userId, table.recordedAt) }),
);

export const notifications = mysqlTable(
  "notifications",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 64 }).notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    body: text("body").notNull(),
    readAt: timestamp("readAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ userIndex: index("notifications_user_idx").on(table.userId), unreadIndex: index("notifications_unread_idx").on(table.userId, table.readAt) }),
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Device = typeof devices.$inferSelect;
export type Location = typeof locations.$inferSelect;
export type LocationSession = typeof locationSharingSessions.$inferSelect;
