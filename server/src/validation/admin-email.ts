import { z } from "zod";

export const adminEmailSettingsSchema = z
  .object({
    senderName: z.string().trim().min(2).max(80),
    senderEmail: z.string().trim().email().max(254),
  })
  .strict();

export const adminAlertSettingsSchema = z
  .object({
    inAppNotificationsEnabled: z.boolean().optional(),
    emailAlertsEnabled: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.inAppNotificationsEnabled !== undefined ||
      value.emailAlertsEnabled !== undefined,
    { message: "At least one alert setting must be provided" },
  );
