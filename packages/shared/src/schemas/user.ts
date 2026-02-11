import { z } from "zod";
import { IdSchema, TimestampMsSchema } from "./common";

export const UserSchema = z.object({
  id: IdSchema,
  email: z.string().email(),
  displayName: z.string().min(2).max(60),
  createdAt: TimestampMsSchema
});

export const PlayerProfileSchema = z.object({
  id: IdSchema,
  userId: IdSchema,
  handle: z.string().min(2).max(40),
  avatarUrl: z.string().url().optional(),
  timezone: z.string().min(2).max(60).default("UTC")
});

export type User = z.infer<typeof UserSchema>;
export type PlayerProfile = z.infer<typeof PlayerProfileSchema>;