import { ObjectId } from "mongodb";
import {
  pageViewsCollection,
  visitorSessionsCollection,
} from "../config/collections.js";
import type { DeviceType } from "../utils/user-agent.js";

export interface VisitorAnalytics {
  days: number;
  pageViews: number;
  uniqueVisitors: number;
  daily: Array<{ date: string; pageViews: number; visitors: number }>;
  topPages: Array<{ path: string; pageViews: number }>;
}

export interface VisitorPresenceInput {
  visitorId: string;
  userId: ObjectId | null;
  path: string;
  deviceType: DeviceType;
  browser: string;
  os: string;
  referrer: string | null;
  timezone: string | null;
  language: string | null;
  screen: string | null;
  ipAddress: string | null;
  incrementPageView: boolean;
}

export async function recordPageView(
  visitorId: string,
  path: string,
): Promise<void> {
  const now = new Date();
  await pageViewsCollection().insertOne({
    visitorId,
    path,
    date: now.toISOString().slice(0, 10),
    createdAt: now,
  });
}

export async function upsertVisitorPresence(
  input: VisitorPresenceInput,
): Promise<void> {
  const now = new Date();
  const existing = await visitorSessionsCollection().findOne({
    visitorId: input.visitorId,
  });

  if (!existing) {
    await visitorSessionsCollection().insertOne({
      visitorId: input.visitorId,
      userId: input.userId,
      currentPath: input.path,
      pathsVisited: [input.path],
      pageViewsCount: input.incrementPageView ? 1 : 0,
      deviceType: input.deviceType,
      browser: input.browser,
      os: input.os,
      referrer: input.referrer,
      timezone: input.timezone,
      language: input.language,
      screen: input.screen,
      ipAddress: input.ipAddress,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    return;
  }

  const nextPaths = existing.pathsVisited.includes(input.path)
    ? existing.pathsVisited
    : [...existing.pathsVisited.slice(-9), input.path];

  await visitorSessionsCollection().updateOne(
    { _id: existing._id },
    {
      $set: {
        userId: input.userId ?? existing.userId,
        currentPath: input.path,
        pathsVisited: nextPaths,
        deviceType: input.deviceType,
        browser: input.browser,
        os: input.os,
        referrer: existing.referrer ?? input.referrer,
        timezone: input.timezone ?? existing.timezone,
        language: input.language ?? existing.language,
        screen: input.screen ?? existing.screen,
        ipAddress: input.ipAddress ?? existing.ipAddress,
        lastSeenAt: now,
      },
      ...(input.incrementPageView ? { $inc: { pageViewsCount: 1 } } : {}),
    },
  );
}

export async function getVisitorAnalytics(
  days: number,
): Promise<VisitorAnalytics> {
  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - days + 1);

  const [result] = await pageViewsCollection()
    .aggregate<{
      summary: Array<{ uniqueVisitors: number }>;
      daily: Array<{
        date: string;
        pageViews: number;
        visitors: string[];
      }>;
      topPages: Array<{ path: string; pageViews: number }>;
      totals: Array<{ pageViews: number }>;
    }>([
      { $match: { createdAt: { $gte: start } } },
      {
        $facet: {
          summary: [
            { $group: { _id: "$visitorId" } },
            { $count: "uniqueVisitors" },
          ],
          daily: [
            {
              $group: {
                _id: "$date",
                pageViews: { $sum: 1 },
                visitors: { $addToSet: "$visitorId" },
              },
            },
            {
              $project: {
                _id: 0,
                date: "$_id",
                pageViews: 1,
                visitors: 1,
              },
            },
            { $sort: { date: 1 } },
          ],
          topPages: [
            { $group: { _id: "$path", pageViews: { $sum: 1 } } },
            { $sort: { pageViews: -1 } },
            { $limit: 5 },
            {
              $project: {
                _id: 0,
                path: "$_id",
                pageViews: 1,
              },
            },
          ],
          totals: [{ $count: "pageViews" }],
        },
      },
    ])
    .toArray();

  const dailyByDate = new Map(
    (result?.daily ?? []).map((entry) => [
      entry.date,
      {
        date: entry.date,
        pageViews: entry.pageViews,
        visitors: entry.visitors.length,
      },
    ]),
  );
  const daily: VisitorAnalytics["daily"] = [];

  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + offset);
    const dateKey = date.toISOString().slice(0, 10);
    daily.push(
      dailyByDate.get(dateKey) ?? {
        date: dateKey,
        pageViews: 0,
        visitors: 0,
      },
    );
  }

  return {
    days,
    pageViews: result?.totals[0]?.pageViews ?? 0,
    uniqueVisitors: result?.summary[0]?.uniqueVisitors ?? 0,
    daily,
    topPages: result?.topPages ?? [],
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidVisitorId(visitorId: unknown): visitorId is string {
  return typeof visitorId === "string" && UUID_REGEX.test(visitorId);
}

export function isValidHeartbeat(
  visitorId: unknown,
  path: unknown,
): visitorId is string {
  return (
    isValidVisitorId(visitorId) &&
    typeof path === "string" &&
    path.length <= 200 &&
    /^\/[a-zA-Z0-9/_:-]*$/.test(path) &&
    !path.startsWith("/api")
  );
}

export function isValidPageView(
  visitorId: unknown,
  path: unknown,
): visitorId is string {
  return (
    isValidVisitorId(visitorId) &&
    typeof path === "string" &&
    path.length <= 200 &&
    /^\/[a-zA-Z0-9/_:-]*$/.test(path) &&
    !path.startsWith("/admin") &&
    !path.startsWith("/api")
  );
}
