import type { UserDocument } from "../types/database.js";
import { usersCollection } from "../config/collections.js";
import { comparePassword, hashPassword } from "../utils/password.js";
import type {
  RegisterInput,
  LoginInput,
  UpdateAlertPreferencesInput,
} from "../validation/auth.js";
import { ObjectId } from "mongodb";

export interface AlertPreferences {
  inAppNotifications: boolean;
  emailAlerts: boolean;
}

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserDocument["role"];
  isActive: boolean;
  alertPreferences: AlertPreferences;
  createdAt: Date;
}

export function toSafeUser(user: UserDocument): SafeUser {
  if (!user._id) {
    throw new Error("INVALID_USER_ID");
  }

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    alertPreferences: {
      inAppNotifications: user.inAppNotifications !== false,
      emailAlerts: user.emailAlerts !== false,
    },
    createdAt: user.createdAt,
  };
}

export async function registerUser(
  input: RegisterInput,
): Promise<SafeUser> {
  const users = usersCollection();

  const existingUser = await users.findOne({
    email: input.email,
  });

  if (existingUser) {
    throw new Error("EMAIL_ALREADY_EXISTS");
  }

  const now = new Date();

  const passwordHash = await hashPassword(input.password);

  const user: UserDocument = {
    name: input.name,
    email: input.email,
    passwordHash,
    role: "user",
    isActive: true,
    inAppNotifications: true,
    emailAlerts: true,
    createdAt: now,
    updatedAt: now,
  };

  const result = await users.insertOne(user);

  return toSafeUser({ ...user, _id: result.insertedId });
}

export async function authenticateUser(
  input: LoginInput,
): Promise<SafeUser> {
  const users = usersCollection();

  const user = await users.findOne({
    email: input.email,
  });

  if (!user) {
    throw new Error("INVALID_CREDENTIALS");
  }

  if (!user.isActive) {
    throw new Error("ACCOUNT_DISABLED");
  }

  const passwordMatches = await comparePassword(
    input.password,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new Error("INVALID_CREDENTIALS");
  }

  return toSafeUser(user);
}

export async function updateUserAlertPreferences(
  userId: string,
  input: UpdateAlertPreferencesInput,
): Promise<SafeUser | null> {
  if (!ObjectId.isValid(userId)) {
    throw new Error("INVALID_USER_ID");
  }

  const updates: Partial<UserDocument> = {
    updatedAt: new Date(),
  };

  if (input.inAppNotifications !== undefined) {
    updates.inAppNotifications = input.inAppNotifications;
  }
  if (input.emailAlerts !== undefined) {
    updates.emailAlerts = input.emailAlerts;
  }

  const updated = await usersCollection().findOneAndUpdate(
    { _id: new ObjectId(userId) },
    { $set: updates },
    { returnDocument: "after" },
  );

  if (!updated) {
    return null;
  }

  return toSafeUser(updated);
}