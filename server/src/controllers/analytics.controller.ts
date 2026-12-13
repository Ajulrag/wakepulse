import type { Request, Response } from "express";
import { ObjectId } from "mongodb";

import { AUTH_COOKIE_NAME } from "../config/auth.js";
import { sessionsCollection } from "../config/collections.js";
import {
  isValidHeartbeat,
  isValidPageView,
  recordPageView,
  upsertVisitorPresence,
} from "../services/analytics.service.js";
import { notifyLiveSubscribers } from "../services/live-events.service.js";
import { verifyAccessToken } from "../utils/jwt.js";
import {
  extractClientMeta,
  sanitizeReferrer,
  sanitizeShortMeta,
} from "../utils/user-agent.js";

async function resolveOptionalUserId(req: Request): Promise<ObjectId | null> {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token || typeof token !== "string") {
    return null;
  }

  try {
    const payload = verifyAccessToken(token);
    const session = await sessionsCollection().findOne({
      tokenId: payload.jti,
    });
    if (!session || session.expiresAt <= new Date()) {
      return null;
    }

    await sessionsCollection().updateOne(
      { _id: session._id },
      { $set: { lastUsedAt: new Date() } },
    );

    return session.userId;
  } catch {
    return null;
  }
}

export async function postPageView(
  req: Request,
  res: Response,
): Promise<void> {
  if (!isValidPageView(req.body?.visitorId, req.body?.path)) {
    res.status(400).json({
      success: false,
      message: "Invalid page view",
    });
    return;
  }

  try {
    const [userId] = await Promise.all([
      resolveOptionalUserId(req),
      recordPageView(req.body.visitorId, req.body.path),
    ]);

    const clientMeta = extractClientMeta(req);
    await upsertVisitorPresence({
      visitorId: req.body.visitorId,
      userId,
      path: req.body.path,
      deviceType: clientMeta.deviceType,
      browser: clientMeta.browser,
      os: clientMeta.os,
      referrer: sanitizeReferrer(req.body?.referrer),
      timezone: sanitizeShortMeta(req.body?.timezone, 64),
      language: sanitizeShortMeta(req.body?.language, 24),
      screen: sanitizeShortMeta(req.body?.screen, 24),
      ipAddress: clientMeta.ipAddress,
      incrementPageView: true,
    });

    notifyLiveSubscribers();
    res.status(202).json({ success: true });
  } catch (error) {
    console.error("Record page view error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to record page view",
    });
  }
}

export async function postHeartbeat(
  req: Request,
  res: Response,
): Promise<void> {
  if (!isValidHeartbeat(req.body?.visitorId, req.body?.path)) {
    res.status(400).json({
      success: false,
      message: "Invalid heartbeat",
    });
    return;
  }

  try {
    const userId = await resolveOptionalUserId(req);
    const clientMeta = extractClientMeta(req);

    await upsertVisitorPresence({
      visitorId: req.body.visitorId,
      userId,
      path: req.body.path,
      deviceType: clientMeta.deviceType,
      browser: clientMeta.browser,
      os: clientMeta.os,
      referrer: sanitizeReferrer(req.body?.referrer),
      timezone: sanitizeShortMeta(req.body?.timezone, 64),
      language: sanitizeShortMeta(req.body?.language, 24),
      screen: sanitizeShortMeta(req.body?.screen, 24),
      ipAddress: clientMeta.ipAddress,
      incrementPageView: false,
    });

    notifyLiveSubscribers();
    res.status(202).json({ success: true });
  } catch (error) {
    console.error("Record visitor heartbeat error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to record heartbeat",
    });
  }
}
