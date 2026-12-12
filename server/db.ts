import { and, desc, eq, gte, isNull, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { randomUUID } from "node:crypto";
import {
  devices,
  groups,
  groupMembers,
  invitations,
  InsertUser,
  locations,
  locationSharingSessions,
  profiles,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";
import { randomBytes } from "node:crypto";

const IDLE_TIMEOUT_MS = 240_000;
const CONNECTION_LOST_CODES = new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);

function isConnectionLost(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}

function isReadStatement(query: unknown): boolean {
  const sql = typeof query === "string" ? query : (query as { sql?: unknown } | null)?.sql;
  return typeof sql === "string" && /^\s*(select|show)\b/i.test(sql);
}

function createDb(uri: string) {
  const pool = mysql.createPool({ uri, connectionLimit: 10, maxIdle: 5, idleTimeout: IDLE_TIMEOUT_MS });
  for (const method of ["query", "execute"] as const) {
    const run = pool[method].bind(pool) as (...args: unknown[]) => Promise<unknown>;
    const runWithRetry = async (...args: unknown[]) => {
      try {
        return await run(...args);
      } catch (error) {
        if (!isReadStatement(args[0]) || !isConnectionLost(error)) throw error;
        return run(...args);
      }
    };
    Object.assign(pool, { [method]: runWithRetry });
  }
  return drizzle(pool);
}

let _db: ReturnType<typeof createDb> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = createDb(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = user[field] ?? null;
    }
  }
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  } else {
    values.lastSignedIn = new Date();
    updateSet.lastSignedIn = new Date();
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

async function ensureProfile(userId: number, displayName: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const existing = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (existing[0]) return existing[0];
  const profile = { id: randomUUID(), userId, displayName, timezone: "UTC" };
  await db.insert(profiles).values(profile);
  return (await db.select().from(profiles).where(eq(profiles.id, profile.id)).limit(1))[0];
}

export async function getTrackingOverview(userId: number, displayName: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const profile = await ensureProfile(userId, displayName);
  const userDevices = await db.select().from(devices).where(eq(devices.userId, userId)).orderBy(desc(devices.lastActiveAt));
  const latestLocations = await db.select().from(locations).where(eq(locations.userId, userId)).orderBy(desc(locations.recordedAt)).limit(30);
  const activeSession = await db.select().from(locationSharingSessions).where(and(eq(locationSharingSessions.userId, userId), isNull(locationSharingSessions.endedAt))).orderBy(desc(locationSharingSessions.startedAt)).limit(1);
  return { profile, devices: userDevices, locations: latestLocations, activeSession: activeSession[0] ?? null };
}

export async function startTrackingSession(userId: number, displayName: string, deviceName: string, identifier: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await ensureProfile(userId, displayName);
  const existingDevice = await db.select().from(devices).where(and(eq(devices.userId, userId), eq(devices.identifier, identifier))).limit(1);
  const device = existingDevice[0] ?? { id: randomUUID(), userId, name: deviceName, identifier, type: "browser" as const };
  if (existingDevice[0]) {
    await db.update(devices).set({ name: deviceName, sharingStatus: "active", lastActiveAt: new Date() }).where(and(eq(devices.id, device.id), eq(devices.userId, userId)));
  } else {
    await db.insert(devices).values({ ...device, sharingStatus: "active", lastActiveAt: new Date() });
  }
  const session = { id: randomUUID(), userId, deviceId: device.id, startedAt: new Date() };
  await db.insert(locationSharingSessions).values(session);
  return session;
}

export async function ingestLocation(userId: number, sessionId: string, latitude: number, longitude: number, accuracy: number | null) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const session = await db.select().from(locationSharingSessions).where(and(eq(locationSharingSessions.id, sessionId), eq(locationSharingSessions.userId, userId), isNull(locationSharingSessions.endedAt))).limit(1);
  if (!session[0]) throw new Error("Sharing session is not active");
  const now = new Date();
  await db.insert(locations).values({ userId, deviceId: session[0].deviceId, sessionId, latitude, longitude, accuracy, recordedAt: now });
  await db.update(devices).set({ sharingStatus: "active", lastActiveAt: now, lastLocationAt: now }).where(and(eq(devices.id, session[0].deviceId), eq(devices.userId, userId)));
  return { recordedAt: now };
}

export async function stopTrackingSession(userId: number, sessionId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const session = await db.select().from(locationSharingSessions).where(and(eq(locationSharingSessions.id, sessionId), eq(locationSharingSessions.userId, userId), isNull(locationSharingSessions.endedAt))).limit(1);
  if (!session[0]) return false;
  const endedAt = new Date();
  await db.update(locationSharingSessions).set({ endedAt }).where(and(eq(locationSharingSessions.id, sessionId), eq(locationSharingSessions.userId, userId)));
  await db.update(devices).set({ sharingStatus: "stopped", lastActiveAt: endedAt }).where(and(eq(devices.id, session[0].deviceId), eq(devices.userId, userId)));
  return true;
}

export async function getLocationHistory(userId: number, from: Date, to: Date) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select().from(locations).where(and(eq(locations.userId, userId), gte(locations.recordedAt, from), lt(locations.recordedAt, to))).orderBy(locations.recordedAt);
}

function makeInviteCode() {
  return randomBytes(6).toString("base64url").toUpperCase();
}

export async function getFamilyOverview(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const memberships = await db.select().from(groupMembers).where(and(eq(groupMembers.userId, userId), eq(groupMembers.status, "active")));
  const ownedGroups = await db.select().from(groups).where(eq(groups.ownerId, userId));
  const groupIds = Array.from(new Set([...memberships.map(member => member.groupId), ...ownedGroups.map(group => group.id)]));
  const result = [] as Array<{ id: string; name: string; inviteCode: string; ownerId: number; ownerLocation: typeof locations.$inferSelect | null; members: Array<{ userId: number; name: string; role: string; status: string; sharingStatus: string; deviceName: string | null; lastLocation: typeof locations.$inferSelect | null }> }>;
  for (const groupId of groupIds) {
    const group = (await db.select().from(groups).where(eq(groups.id, groupId)).limit(1))[0];
    if (!group) continue;
    const ownerDevices = await db.select().from(devices).where(eq(devices.userId, group.ownerId)).orderBy(desc(devices.lastActiveAt));
    const ownerDevice = ownerDevices.find(device => device.sharingStatus === "active") ?? ownerDevices[0];
    const ownerSession = ownerDevice ? (await db.select().from(locationSharingSessions).where(and(eq(locationSharingSessions.userId, group.ownerId), eq(locationSharingSessions.deviceId, ownerDevice.id), isNull(locationSharingSessions.endedAt))).orderBy(desc(locationSharingSessions.startedAt)).limit(1))[0] : null;
    const ownerLocation = ownerDevice ? ((await db.select().from(locations).where(ownerSession ? and(eq(locations.deviceId, ownerDevice.id), eq(locations.sessionId, ownerSession.id)) : eq(locations.deviceId, ownerDevice.id)).orderBy(desc(locations.recordedAt)).limit(1))[0] ?? null) : null;
    const members = await db.select().from(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.status, "active")));
    const memberRows = [];
    for (const member of members) {
      const memberUser = (await db.select().from(users).where(eq(users.id, member.userId)).limit(1))[0];
      if (!memberUser) continue;
      const memberDevices = await db.select().from(devices).where(eq(devices.userId, member.userId)).orderBy(desc(devices.lastActiveAt));
      const memberDevice = memberDevices.find(device => device.sharingStatus === "active") ?? memberDevices[0];
      const memberSession = memberDevice ? (await db.select().from(locationSharingSessions).where(and(eq(locationSharingSessions.userId, member.userId), eq(locationSharingSessions.deviceId, memberDevice.id), isNull(locationSharingSessions.endedAt))).orderBy(desc(locationSharingSessions.startedAt)).limit(1))[0] : null;
      const lastLocation = memberDevice ? ((await db.select().from(locations).where(memberSession ? and(eq(locations.deviceId, memberDevice.id), eq(locations.sessionId, memberSession.id)) : eq(locations.deviceId, memberDevice.id)).orderBy(desc(locations.recordedAt)).limit(1))[0] ?? null) : null;
      memberRows.push({ userId: member.userId, name: memberUser.name ?? "FamilyTrack member", role: member.role, status: member.status, sharingStatus: memberDevice?.sharingStatus ?? "stopped", deviceName: memberDevice?.name ?? null, lastLocation });
    }
    result.push({ id: group.id, name: group.name, inviteCode: group.inviteCode, ownerId: group.ownerId, ownerLocation, members: memberRows });
  }
  return result;
}

export async function createFamilyGroup(userId: number, name: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const group = { id: randomUUID(), ownerId: userId, name, inviteCode: makeInviteCode(), createdAt: new Date() };
  await db.insert(groups).values(group);
  await db.insert(groupMembers).values({ id: randomUUID(), groupId: group.id, userId, status: "active", role: "owner", joinedAt: new Date(), createdAt: new Date() });
  return group;
}

export async function createFamilyInvitation(userId: number, groupId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const group = (await db.select().from(groups).where(and(eq(groups.id, groupId), eq(groups.ownerId, userId))).limit(1))[0];
  if (!group) throw new Error("Only the group owner can invite members");
  const invitation = { id: randomUUID(), groupId, inviterId: userId, inviteCode: group.inviteCode, status: "pending" as const, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), createdAt: new Date() };
  await db.insert(invitations).values(invitation);
  return invitation;
}

export async function acceptFamilyInvitation(userId: number, code: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const invitation = (await db.select().from(invitations).where(and(eq(invitations.inviteCode, code), eq(invitations.status, "pending"))).orderBy(desc(invitations.createdAt)).limit(1))[0];
  if (!invitation || invitation.expiresAt.getTime() < Date.now()) throw new Error("This invitation is invalid or expired");
  const existing = (await db.select().from(groupMembers).where(and(eq(groupMembers.groupId, invitation.groupId), eq(groupMembers.userId, userId))).limit(1))[0];
  if (existing) {
    await db.update(groupMembers).set({ status: "active", joinedAt: new Date() }).where(eq(groupMembers.id, existing.id));
  } else {
    await db.insert(groupMembers).values({ id: randomUUID(), groupId: invitation.groupId, userId, status: "active", role: "member", joinedAt: new Date(), createdAt: new Date() });
  }
  await db.update(invitations).set({ status: "accepted" }).where(eq(invitations.id, invitation.id));
  return (await db.select().from(groups).where(eq(groups.id, invitation.groupId)).limit(1))[0];
}
