import { Router } from "express";

import {
  postHeartbeat,
  postPageView,
} from "../controllers/analytics.controller.js";
import rateLimit from "express-rate-limit";

const router = Router();

const pageViewRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many page views. Please try again later.",
  },
});

const heartbeatRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many heartbeat updates. Please slow down.",
  },
});

router.post("/page-view", pageViewRateLimiter, postPageView);
router.post("/heartbeat", heartbeatRateLimiter, postHeartbeat);

export default router;
