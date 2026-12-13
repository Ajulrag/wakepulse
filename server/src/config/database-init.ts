import {
  usersCollection,
  sessionsCollection,
  servicesCollection,
  checkLogsCollection,
  passwordResetsCollection,
  pageViewsCollection,
  notificationsCollection,
  visitorSessionsCollection,
} from "./collections.js";

export async function initializeDatabase(): Promise<void> {
  await usersCollection().createIndex(
    { email: 1 },
    { unique: true },
  );

  await sessionsCollection().createIndex(
    { tokenId: 1 },
    { unique: true },
  );

  await sessionsCollection().createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 },
  );

  await passwordResetsCollection().createIndex(
    { tokenHash: 1 },
    { unique: true },
  );

  await passwordResetsCollection().createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 },
  );

  await servicesCollection().createIndex({
    userId: 1,
    createdAt: -1,
  });

  await servicesCollection().createIndex({
    enabled: 1,
    nextCheckAt: 1,
  });

  await checkLogsCollection().createIndex({
    serviceId: 1,
    checkedAt: -1,
  });

  await checkLogsCollection().createIndex({
    userId: 1,
    checkedAt: -1,
  });

  await checkLogsCollection().createIndex({
    userId: 1,
    checkedAt: -1,
    _id: -1,
  });

  await checkLogsCollection().createIndex({
    serviceId: 1,
    userId: 1,
    checkedAt: -1,
  });

  await pageViewsCollection().createIndex(
    { createdAt: 1 },
    { expireAfterSeconds: 60 * 60 * 24 * 90 },
  );

  await pageViewsCollection().createIndex({
    date: 1,
    visitorId: 1,
  });

  await notificationsCollection().createIndex({
    userId: 1,
    createdAt: -1,
  });

  await notificationsCollection().createIndex({
    userId: 1,
    readAt: 1,
    createdAt: -1,
  });

  await visitorSessionsCollection().createIndex(
    { visitorId: 1 },
    { unique: true },
  );

  await visitorSessionsCollection().createIndex(
    { lastSeenAt: 1 },
    { expireAfterSeconds: 60 * 60 * 24 * 90 },
  );

  console.log("WakePulse database indexes initialized");
}