import { ObjectId } from "mongodb";

import {
  checkLogsCollection,
  servicesCollection,
  sessionsCollection,
  usersCollection,
  visitorSessionsCollection,
} from "../config/collections.js";
import type {
  CheckLogDocument,
  ServiceDocument,
  UserDocument,
  UserRole,
} from "../types/database.js";

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
}

export interface AdminService {
  id: string;
  userId: string;
  ownerName: string;
  ownerEmail: string;
  name: string;
  provider: ServiceDocument["provider"];
  url: string;
  enabled: boolean;
  status: ServiceDocument["status"];
  lastCheckedAt: Date | null;
  createdAt: Date;
}

export interface AdminPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface AdminOverview {
  totalUsers: number;
  activeUsers: number;
  adminUsers: number;
  totalServices: number;
  enabledServices: number;
  disabledServices: number;
  onlineServices: number;
  offlineServices: number;
}

export interface AdminDailyCheckPoint {
  date: string;
  total: number;
  success: number;
  failed: number;
  avgResponseTime: number | null;
}

export interface AdminProviderMetric {
  provider: ServiceDocument["provider"];
  total: number;
  online: number;
  offline: number;
}

export interface AdminMonitoringAnalytics {
  days: number;
  totalChecks: number;
  checks24h: number;
  successfulChecks24h: number;
  failedChecks24h: number;
  uptime24h: number;
  averageResponseTime24h: number | null;
  statusBreakdown: {
    success: number;
    failed: number;
    timeout: number;
    error: number;
  };
  dailyChecks: AdminDailyCheckPoint[];
  providerBreakdown: AdminProviderMetric[];
}

function toAdminUser(user: UserDocument): AdminUser {
  if (!user._id) {
    throw new Error("User document is missing an ID");
  }

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const [totalUsers, activeUsers, adminUsers, serviceCounts] =
    await Promise.all([
      usersCollection().countDocuments(),
      usersCollection().countDocuments({ isActive: true }),
      usersCollection().countDocuments({ role: "admin", isActive: true }),
      servicesCollection()
        .aggregate<{
          _id: ServiceDocument["status"];
          count: number;
          enabledCount: number;
        }>([
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
              enabledCount: {
                $sum: { $cond: ["$enabled", 1, 0] },
              },
            },
          },
        ])
        .toArray(),
    ]);

  const statusCounts = new Map(
    serviceCounts.map((entry) => [entry._id, entry]),
  );
  const totalServices = serviceCounts.reduce(
    (total, entry) => total + entry.count,
    0,
  );
  const enabledServices = serviceCounts.reduce(
    (total, entry) => total + entry.enabledCount,
    0,
  );
  const disabledServices = totalServices - enabledServices;

  return {
    totalUsers,
    activeUsers,
    adminUsers,
    totalServices,
    enabledServices,
    disabledServices,
    onlineServices: statusCounts.get("online")?.count ?? 0,
    offlineServices: statusCounts.get("offline")?.count ?? 0,
  };
}

export async function listAdminUsers(
  search: string,
  page: number,
  pageSize: number,
): Promise<AdminPage<AdminUser>> {
  const query = search.trim();
  const filter = query
    ? {
        $or: [
          { name: { $regex: escapeRegex(query), $options: "i" } },
          { email: { $regex: escapeRegex(query), $options: "i" } },
        ],
      }
    : {};

  const [users, total] = await Promise.all([
    usersCollection()
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    usersCollection().countDocuments(filter),
  ]);

  return {
    items: users.map(toAdminUser),
    page,
    pageSize,
    total,
  };
}

export async function updateAdminUser(
  actorId: string,
  targetId: string,
  changes: { role?: UserRole; isActive?: boolean },
): Promise<AdminUser | "not-found" | "self" | "last-admin"> {
  if (!ObjectId.isValid(actorId) || !ObjectId.isValid(targetId)) {
    return "not-found";
  }

  if (new ObjectId(actorId).equals(new ObjectId(targetId))) {
    return "self";
  }

  const users = usersCollection();
  const targetObjectId = new ObjectId(targetId);
  const target = await users.findOne({ _id: targetObjectId });

  if (!target) {
    return "not-found";
  }

  const willLoseAdminAccess =
    target.role === "admin" &&
    target.isActive &&
    (changes.role === "user" || changes.isActive === false);

  if (
    willLoseAdminAccess &&
    (await users.countDocuments({ role: "admin", isActive: true })) <= 1
  ) {
    return "last-admin";
  }

  await users.updateOne(
    { _id: targetObjectId },
    { $set: { ...changes, updatedAt: new Date() } },
  );

  const updatedUser = await users.findOne({ _id: targetObjectId });

  return updatedUser ? toAdminUser(updatedUser) : "not-found";
}

export async function listAdminServices(
  search: string,
  page: number,
  pageSize: number,
): Promise<AdminPage<AdminService>> {
  const query = search.trim();
  const regex = query ? new RegExp(escapeRegex(query), "i") : null;
  const filter = regex
    ? {
        $or: [
          { name: { $regex: regex } },
          { provider: { $regex: regex } },
          { url: { $regex: regex } },
        ],
      }
    : {};

  const [services, total] = await Promise.all([
    servicesCollection()
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    servicesCollection().countDocuments(filter),
  ]);
  const serviceOwnerIds = [...new Set(services.map((service) => service.userId))];
  const owners = await usersCollection()
    .find({ _id: { $in: serviceOwnerIds } })
    .toArray();
  const ownersById = new Map(
    owners.flatMap((owner) =>
      owner._id
        ? [[owner._id.toString(), owner] as const]
        : [],
    ),
  );

  return {
    items: services.flatMap((service) => {
      if (!service._id) {
        return [];
      }

      const owner = ownersById.get(service.userId.toString());

      return [{
        id: service._id.toString(),
        userId: service.userId.toString(),
        ownerName: owner?.name ?? "Deleted account",
        ownerEmail: owner?.email ?? "",
        name: service.name,
        provider: service.provider,
        url: service.url,
        enabled: service.enabled,
        status: service.status,
        lastCheckedAt: service.lastCheckedAt,
        createdAt: service.createdAt,
      }];
    }),
    page,
    pageSize,
    total,
  };
}

export async function updateAdminService(
  serviceId: string,
  enabled: boolean,
): Promise<AdminService | "not-found"> {
  if (!ObjectId.isValid(serviceId)) {
    return "not-found";
  }

  const id = new ObjectId(serviceId);
  await servicesCollection().updateOne(
    { _id: id },
    {
      $set: {
        enabled,
        status: enabled ? "unknown" : "disabled",
        nextCheckAt: enabled ? new Date() : null,
        updatedAt: new Date(),
      },
    },
  );

  const service = await servicesCollection().findOne({ _id: id });
  if (!service?._id) {
    return "not-found";
  }

  const owner = await usersCollection().findOne({ _id: service.userId });

  return {
    id: service._id.toString(),
    userId: service.userId.toString(),
    ownerName: owner?.name ?? "Deleted account",
    ownerEmail: owner?.email ?? "",
    name: service.name,
    provider: service.provider,
    url: service.url,
    enabled: service.enabled,
    status: service.status,
    lastCheckedAt: service.lastCheckedAt,
    createdAt: service.createdAt,
  };
}

export async function deleteAdminService(
  serviceId: string,
): Promise<boolean> {
  if (!ObjectId.isValid(serviceId)) {
    return false;
  }

  const id = new ObjectId(serviceId);
  const deleted = await servicesCollection().deleteOne({ _id: id });

  if (deleted.deletedCount === 0) {
    return false;
  }

  await checkLogsCollection().deleteMany({ serviceId: id });
  return true;
}

export async function getAdminMonitoringAnalytics(
  days = 14,
): Promise<AdminMonitoringAnalytics> {
  const safeDays = Math.min(Math.max(Math.floor(days), 1), 30);
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const startUtc = new Date(todayUtc);
  startUtc.setUTCDate(startUtc.getUTCDate() - safeDays + 1);
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [totalChecks, checkStats24h, windowCheckAggregation, providerStats] =
    await Promise.all([
      checkLogsCollection().countDocuments(),
      checkLogsCollection()
        .aggregate<{
          total: number;
          success: number;
          avgResponseTime: number | null;
        }>([
          { $match: { checkedAt: { $gte: since24h } } },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              success: {
                $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] },
              },
              avgResponseTime: {
                $avg: {
                  $cond: [
                    { $ne: ["$responseTime", null] },
                    "$responseTime",
                    null,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      checkLogsCollection()
        .aggregate<{
          daily: Array<{
            date: string;
            total: number;
            success: number;
            failed: number;
            avgResponseTime: number | null;
          }>;
          statuses: Array<{
            _id: "success" | "failed" | "timeout" | "error";
            count: number;
          }>;
        }>([
          { $match: { checkedAt: { $gte: startUtc } } },
          {
            $facet: {
              daily: [
                {
                  $group: {
                    _id: {
                      $dateToString: {
                        format: "%Y-%m-%d",
                        date: "$checkedAt",
                        timezone: "UTC",
                      },
                    },
                    total: { $sum: 1 },
                    success: {
                      $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] },
                    },
                    failed: {
                      $sum: { $cond: [{ $ne: ["$status", "success"] }, 1, 0] },
                    },
                    avgResponseTime: {
                      $avg: {
                        $cond: [
                          { $ne: ["$responseTime", null] },
                          "$responseTime",
                          null,
                        ],
                      },
                    },
                  },
                },
                {
                  $project: {
                    _id: 0,
                    date: "$_id",
                    total: 1,
                    success: 1,
                    failed: 1,
                    avgResponseTime: 1,
                  },
                },
                { $sort: { date: 1 } },
              ],
              statuses: [
                {
                  $group: {
                    _id: "$status",
                    count: { $sum: 1 },
                  },
                },
              ],
            },
          },
        ])
        .toArray(),
      servicesCollection()
        .aggregate<{
          _id: ServiceDocument["provider"];
          total: number;
          online: number;
          offline: number;
        }>([
          {
            $group: {
              _id: "$provider",
              total: { $sum: 1 },
              online: {
                $sum: { $cond: [{ $eq: ["$status", "online"] }, 1, 0] },
              },
              offline: {
                $sum: { $cond: [{ $eq: ["$status", "offline"] }, 1, 0] },
              },
            },
          },
          { $sort: { total: -1, _id: 1 } },
        ])
        .toArray(),
    ]);

  const stats24h = checkStats24h[0];
  const checks24h = stats24h?.total ?? 0;
  const successfulChecks24h = stats24h?.success ?? 0;
  const failedChecks24h = checks24h - successfulChecks24h;
  const uptime24h =
    checks24h > 0
      ? Number(((successfulChecks24h / checks24h) * 100).toFixed(2))
      : 0;

  const facetResult = windowCheckAggregation[0];
  const dailyMap = new Map(
    (facetResult?.daily ?? []).map((entry) => [
      entry.date,
      {
        date: entry.date,
        total: entry.total,
        success: entry.success,
        failed: entry.failed,
        avgResponseTime:
          entry.avgResponseTime !== null
            ? Math.round(entry.avgResponseTime)
            : null,
      },
    ]),
  );

  const dailyChecks: AdminDailyCheckPoint[] = [];
  for (let offset = 0; offset < safeDays; offset += 1) {
    const cursorDate = new Date(startUtc);
    cursorDate.setUTCDate(startUtc.getUTCDate() + offset);
    const key = cursorDate.toISOString().slice(0, 10);
    dailyChecks.push(
      dailyMap.get(key) ?? {
        date: key,
        total: 0,
        success: 0,
        failed: 0,
        avgResponseTime: null,
      },
    );
  }

  const statusBreakdown = {
    success: 0,
    failed: 0,
    timeout: 0,
    error: 0,
  };
  for (const item of facetResult?.statuses ?? []) {
    if (item._id in statusBreakdown) {
      statusBreakdown[item._id] = item.count;
    }
  }

  return {
    days: safeDays,
    totalChecks,
    checks24h,
    successfulChecks24h,
    failedChecks24h,
    uptime24h,
    averageResponseTime24h:
      stats24h?.avgResponseTime !== null &&
      stats24h?.avgResponseTime !== undefined
        ? Math.round(stats24h.avgResponseTime)
        : null,
    statusBreakdown,
    dailyChecks,
    providerBreakdown: providerStats.map((entry) => ({
      provider: entry._id,
      total: entry.total,
      online: entry.online,
      offline: entry.offline,
    })),
  };
}

export interface AdminLiveVisitor {
  visitorId: string;
  isOnline: boolean;
  isRecentlyActive: boolean;
  isAuthenticated: boolean;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  userRole: UserRole | null;
  currentPath: string;
  pathsVisited: string[];
  pageViewsCount: number;
  deviceType: "desktop" | "mobile" | "tablet" | "bot" | "unknown";
  browser: string;
  os: string;
  referrer: string | null;
  timezone: string | null;
  language: string | null;
  screen: string | null;
  ipAddress: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

export interface AdminLiveAuthSession {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  isCurrentSession: boolean;
  isOnlineNow: boolean;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
}

export interface AdminLiveCheckItem {
  id: string;
  serviceId: string;
  serviceName: string;
  ownerName: string;
  status: CheckLogDocument["status"];
  statusCode: number | null;
  responseTime: number | null;
  error: string | null;
  checkedAt: Date;
}

export interface AdminLiveBreakdownItem {
  label: string;
  count: number;
}

export interface AdminLiveSnapshot {
  generatedAt: Date;
  onlineCount: number;
  onlineSignedInCount: number;
  onlineGuestCount: number;
  activeLast15mCount: number;
  activeAuthSessionsCount: number;
  activePages: AdminLiveBreakdownItem[];
  deviceBreakdown: AdminLiveBreakdownItem[];
  browserBreakdown: AdminLiveBreakdownItem[];
  osBreakdown: AdminLiveBreakdownItem[];
  referrerBreakdown: AdminLiveBreakdownItem[];
  visitors: AdminLiveVisitor[];
  authSessions: AdminLiveAuthSession[];
  monitoringPulse: {
    checksLast1m: number;
    checksLast5m: number;
    checksLast1h: number;
    failedLast5m: number;
    recentChecks: AdminLiveCheckItem[];
  };
}

function toBreakdown(
  counts: Map<string, number>,
  limit = 6,
): AdminLiveBreakdownItem[] {
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

export async function getAdminLiveSnapshot(
  currentTokenId?: string,
): Promise<AdminLiveSnapshot> {
  const now = new Date();
  const twoMinutesAgo = new Date(now.getTime() - 2 * 60 * 1000);
  const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);
  const oneMinuteAgo = new Date(now.getTime() - 60 * 1000);
  const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [
    recentVisitors,
    recent24hSessions,
    activeSessions,
    checksLast1m,
    checksLast5m,
    checksLast1h,
    failedLast5m,
    recentCheckLogs,
  ] = await Promise.all([
    visitorSessionsCollection()
      .find({})
      .sort({ lastSeenAt: -1 })
      .limit(60)
      .toArray(),
    visitorSessionsCollection()
      .find({ lastSeenAt: { $gte: twentyFourHoursAgo } })
      .limit(500)
      .toArray(),
    sessionsCollection()
      .find({ expiresAt: { $gt: now } })
      .sort({ lastUsedAt: -1 })
      .limit(50)
      .toArray(),
    checkLogsCollection().countDocuments({ checkedAt: { $gte: oneMinuteAgo } }),
    checkLogsCollection().countDocuments({ checkedAt: { $gte: fiveMinutesAgo } }),
    checkLogsCollection().countDocuments({ checkedAt: { $gte: oneHourAgo } }),
    checkLogsCollection().countDocuments({
      checkedAt: { $gte: fiveMinutesAgo },
      status: { $ne: "success" },
    }),
    checkLogsCollection()
      .find({})
      .sort({ checkedAt: -1 })
      .limit(12)
      .toArray(),
  ]);

  const userIds = new Map<string, ObjectId>();
  for (const visitor of recentVisitors) {
    if (visitor.userId) {
      userIds.set(visitor.userId.toString(), visitor.userId);
    }
  }
  for (const session of activeSessions) {
    userIds.set(session.userId.toString(), session.userId);
  }
  for (const check of recentCheckLogs) {
    userIds.set(check.userId.toString(), check.userId);
  }

  const serviceIds = Array.from(
    new Map(
      recentCheckLogs.map((check) => [
        check.serviceId.toString(),
        check.serviceId,
      ]),
    ).values(),
  );

  const [usersList, servicesList] = await Promise.all([
    userIds.size > 0
      ? usersCollection()
          .find({ _id: { $in: Array.from(userIds.values()) } })
          .toArray()
      : Promise.resolve([]),
    serviceIds.length > 0
      ? servicesCollection()
          .find({ _id: { $in: serviceIds } })
          .toArray()
      : Promise.resolve([]),
  ]);

  const userById = new Map(
    usersList
      .filter((u): u is UserDocument & { _id: ObjectId } => Boolean(u._id))
      .map((u) => [u._id.toString(), u]),
  );
  const serviceById = new Map(
    servicesList
      .filter((s): s is ServiceDocument & { _id: ObjectId } => Boolean(s._id))
      .map((s) => [s._id.toString(), s]),
  );

  let onlineCount = 0;
  let onlineSignedInCount = 0;
  let onlineGuestCount = 0;
  let activeLast15mCount = 0;
  const activePageCounts = new Map<string, number>();

  const visitors: AdminLiveVisitor[] = recentVisitors.map((visitor) => {
    const isOnline = visitor.lastSeenAt >= twoMinutesAgo;
    const isRecentlyActive = visitor.lastSeenAt >= fifteenMinutesAgo;
    const owner = visitor.userId
      ? userById.get(visitor.userId.toString()) ?? null
      : null;

    if (isOnline) {
      onlineCount += 1;
      if (owner) {
        onlineSignedInCount += 1;
      } else {
        onlineGuestCount += 1;
      }
      activePageCounts.set(
        visitor.currentPath,
        (activePageCounts.get(visitor.currentPath) ?? 0) + 1,
      );
    }

    if (isRecentlyActive) {
      activeLast15mCount += 1;
    }

    return {
      visitorId: visitor.visitorId,
      isOnline,
      isRecentlyActive,
      isAuthenticated: Boolean(owner),
      userId: owner?._id?.toString() ?? null,
      userName: owner?.name ?? null,
      userEmail: owner?.email ?? null,
      userRole: owner?.role ?? null,
      currentPath: visitor.currentPath,
      pathsVisited: visitor.pathsVisited,
      pageViewsCount: visitor.pageViewsCount,
      deviceType: visitor.deviceType,
      browser: visitor.browser,
      os: visitor.os,
      referrer: visitor.referrer,
      timezone: visitor.timezone,
      language: visitor.language,
      screen: visitor.screen,
      ipAddress: visitor.ipAddress,
      firstSeenAt: visitor.firstSeenAt,
      lastSeenAt: visitor.lastSeenAt,
    };
  });

  const deviceCounts = new Map<string, number>();
  const browserCounts = new Map<string, number>();
  const osCounts = new Map<string, number>();
  const referrerCounts = new Map<string, number>();

  for (const session of recent24hSessions) {
    deviceCounts.set(
      session.deviceType,
      (deviceCounts.get(session.deviceType) ?? 0) + 1,
    );
    browserCounts.set(
      session.browser,
      (browserCounts.get(session.browser) ?? 0) + 1,
    );
    osCounts.set(session.os, (osCounts.get(session.os) ?? 0) + 1);
    const refLabel = session.referrer || "Direct";
    referrerCounts.set(refLabel, (referrerCounts.get(refLabel) ?? 0) + 1);
  }

  const authSessions: AdminLiveAuthSession[] = activeSessions
    .map((session) => {
      const owner = userById.get(session.userId.toString());
      if (!session._id || !owner) {
        return null;
      }
      return {
        id: session._id.toString(),
        userId: session.userId.toString(),
        userName: owner.name,
        userEmail: owner.email,
        userRole: owner.role,
        isCurrentSession: Boolean(
          currentTokenId && session.tokenId === currentTokenId,
        ),
        isOnlineNow: session.lastUsedAt >= twoMinutesAgo,
        createdAt: session.createdAt,
        lastUsedAt: session.lastUsedAt,
        expiresAt: session.expiresAt,
      };
    })
    .filter((item): item is AdminLiveAuthSession => item !== null);

  const recentChecks: AdminLiveCheckItem[] = recentCheckLogs
    .filter((check): check is CheckLogDocument & { _id: ObjectId } =>
      Boolean(check._id),
    )
    .map((check) => {
      const service = serviceById.get(check.serviceId.toString());
      const owner = userById.get(check.userId.toString());
      return {
        id: check._id.toString(),
        serviceId: check.serviceId.toString(),
        serviceName: service?.name ?? "Deleted service",
        ownerName: owner?.name ?? "Unknown user",
        status: check.status,
        statusCode: check.statusCode,
        responseTime: check.responseTime,
        error: check.error,
        checkedAt: check.checkedAt,
      };
    });

  return {
    generatedAt: now,
    onlineCount,
    onlineSignedInCount,
    onlineGuestCount,
    activeLast15mCount,
    activeAuthSessionsCount: authSessions.length,
    activePages: toBreakdown(activePageCounts, 8),
    deviceBreakdown: toBreakdown(deviceCounts, 6),
    browserBreakdown: toBreakdown(browserCounts, 6),
    osBreakdown: toBreakdown(osCounts, 6),
    referrerBreakdown: toBreakdown(referrerCounts, 6),
    visitors,
    authSessions,
    monitoringPulse: {
      checksLast1m,
      checksLast5m,
      checksLast1h,
      failedLast5m,
      recentChecks,
    },
  };
}

export async function revokeAdminSession(
  currentTokenId: string | undefined,
  sessionId: string,
): Promise<"revoked" | "not-found" | "self"> {
  if (!ObjectId.isValid(sessionId)) {
    return "not-found";
  }

  const id = new ObjectId(sessionId);
  const target = await sessionsCollection().findOne({ _id: id });
  if (!target) {
    return "not-found";
  }

  if (currentTokenId && target.tokenId === currentTokenId) {
    return "self";
  }

  const deleted = await sessionsCollection().deleteOne({ _id: id });
  return deleted.deletedCount > 0 ? "revoked" : "not-found";
}
