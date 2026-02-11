import { z } from "zod";
import { IdSchema, TimestampMsSchema } from "./common";

export const EventTypeSchema = z.enum([
  "MATCH_CREATED",
  "MATCH_STARTED",
  "MATCH_PAUSED",
  "MATCH_RESUMED",
  "MATCH_ENDED",
  "PLAYER_JOINED",
  "PLAYER_ROLE_ASSIGNED",
  "PLAYER_STATUS_CHANGED",
  "LOCATION_PING_ACCEPTED",
  "LOCATION_PING_REJECTED",
  "LOCATION_TRUST_FLAGGED",
  "COIN_TX_POSTED",
  "CHALLENGE_DRAWN",
  "CHALLENGE_VETOED",
  "CHALLENGE_COMPLETED",
  "CHALLENGE_APPROVED",
  "CHALLENGE_REJECTED",
  "POWERUP_PURCHASED",
  "POWERUP_APPLIED",
  "QUESTION_ASKED",
  "QUESTION_ANSWERED",
  "QUESTION_CATEGORY_LOCKED",
  "QUESTION_CATEGORY_UNLOCKED",
  "CURSE_PURCHASED",
  "CURSE_APPLIED",
  "CURSE_EXPIRED",
  "TAG_CLAIMED",
  "TAG_CONFIRMED",
  "TAG_REJECTED",
  "RUNNER_ROTATED",
  "FOUND_CLAIMED",
  "FOUND_CONFIRMED",
  "FOUND_REJECTED",
  "HIDER_ROTATED",
  "TIMER_STARTED",
  "TIMER_PAUSED",
  "TIMER_RESUMED",
  "TIMER_EXPIRED"
]);

export const EventLogSchema = z.object({
  id: z.string().min(3),
  matchId: IdSchema,
  seq: z.number().int().min(1),
  type: EventTypeSchema,
  serverTimestamp: TimestampMsSchema,
  actorPlayerId: IdSchema,
  idempotencyKey: z.string().min(6),
  payload: z.record(z.string(), z.unknown()).default({})
});

export type EventType = z.infer<typeof EventTypeSchema>;
export type EventLogEntry = z.infer<typeof EventLogSchema>;
