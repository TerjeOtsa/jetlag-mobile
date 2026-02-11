import { z } from "zod";
import { IdSchema, LatLngSchema, TimestampMsSchema } from "./common";
import { GameModeSchema, MatchLifecycleSchema, GeofenceSchema } from "./ruleset";
import { ChallengeValidationTypeSchema, CurseEffectTypeSchema, PowerUpTypeSchema } from "./content";
import { CoinLedgerStateSchema } from "./ledger";

export const PlayerRoleSchema = z.enum([
  "NONE",
  "RUNNER",
  "CHASER",
  "HIDER",
  "SEEKER",
  "TAGGER"
]);

export const PlayerStatusSchema = z.enum([
  "ACTIVE",
  "ELIMINATED",
  "PAUSED",
  "OFFLINE"
]);

export const MatchPlayerSchema = z.object({
  playerId: IdSchema,
  userId: IdSchema,
  displayName: z.string().min(1).max(80),
  teamId: IdSchema.optional(),
  role: PlayerRoleSchema,
  status: PlayerStatusSchema
});

export const MatchTimerTypeSchema = z.enum([
  "HEAD_START",
  "VETO_LOCKOUT",
  "HIDE_LEAD",
  "SEEK_PHASE",
  "QUESTION_RESPONSE",
  "QUESTION_CATEGORY_COOLDOWN",
  "CURSE",
  "SAFE_PERIOD",
  "FREEZE"
]);

export const MatchTimerSchema = z.object({
  id: z.string().min(3),
  type: MatchTimerTypeSchema,
  ownerPlayerId: IdSchema.optional(),
  endsAt: TimestampMsSchema,
  pausedAt: TimestampMsSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).default({})
});

export const PenaltyTypeSchema = z.enum([
  "VETO_LOCKOUT",
  "IMMOBILIZED",
  "NO_TRANSIT",
  "SLOW_MODE",
  "SAFE_PERIOD"
]);

export const PenaltySchema = z.object({
  id: z.string().min(3),
  playerId: IdSchema,
  type: PenaltyTypeSchema,
  startsAt: TimestampMsSchema,
  endsAt: TimestampMsSchema,
  parameters: z.record(z.string(), z.unknown()).default({})
});

export const LocationSnapshotSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  accuracy: z.number().min(0),
  timestamp: TimestampMsSchema,
  source: z.enum(["gps", "network", "manual", "fused"]).default("gps"),
  trustScore: z.number().min(0).max(1),
  flaggedReason: z.string().optional()
});

export const ActiveChallengeSchema = z.object({
  cardId: z.string().min(2),
  prompt: z.string().min(3),
  rewardCoins: z.number().int(),
  validationType: ChallengeValidationTypeSchema,
  drawnAt: TimestampMsSchema,
  status: z.enum(["ACTIVE", "VETOED", "COMPLETED", "PENDING_APPROVAL"])
});

export const TagClaimSchema = z.object({
  claimId: z.string().min(3),
  chaserId: IdSchema,
  runnerId: IdSchema,
  claimedAt: TimestampMsSchema,
  status: z.enum(["PENDING", "CONFIRMED", "REJECTED"]),
  confidence: z.number().min(0).max(1).default(0.5)
});

export const TagModeStateSchema = z.object({
  kind: z.literal("tag_across_transit"),
  currentRunnerId: IdSchema,
  chaserIds: z.array(IdSchema),
  legStartAt: TimestampMsSchema,
  runnerDestinationGeofence: GeofenceSchema.nullable(),
  runnerHeadStartEndsAt: TimestampMsSchema.nullable(),
  runnerLockoutEndsAt: TimestampMsSchema.nullable(),
  activeChallenge: ActiveChallengeSchema.nullable(),
  powerupPending: z
    .object({
      type: PowerUpTypeSchema,
      purchasedAt: TimestampMsSchema,
      appliesToNext: z.enum(["REWARD", "VETO"])
    })
    .nullable(),
  challengeDeck: z.array(z.string().min(2)),
  drawCount: z.number().int().nonnegative(),
  tagClaims: z.array(TagClaimSchema)
});

export const PendingQuestionSchema = z.object({
  questionId: z.string().min(2),
  categoryId: z.string().min(2),
  seekerId: IdSchema,
  askedAt: TimestampMsSchema,
  answerBy: TimestampMsSchema
});

export const FoundClaimSchema = z.object({
  claimId: z.string().min(3),
  seekerId: IdSchema,
  hiderId: IdSchema,
  claimedAt: TimestampMsSchema,
  status: z.enum(["PENDING", "CONFIRMED", "REJECTED"]),
  confidence: z.number().min(0).max(1).default(0.5)
});

export const ActiveCurseSchema = z.object({
  id: z.string().min(2),
  curseId: z.string().min(2),
  effectType: CurseEffectTypeSchema,
  targetPlayerIds: z.array(IdSchema),
  startsAt: TimestampMsSchema,
  endsAt: TimestampMsSchema,
  severityRoll: z.number().int().min(1).max(6),
  parameters: z.record(z.string(), z.unknown()).default({})
});

export const HideSeekModeStateSchema = z.object({
  kind: z.literal("hide_seek"),
  round: z.number().int().min(1),
  currentHiderId: IdSchema,
  seekerIds: z.array(IdSchema),
  phase: z.enum(["HIDE", "SEEK"]),
  phaseEndsAt: TimestampMsSchema.nullable(),
  hideStartedAt: TimestampMsSchema.nullable(),
  seekStartedAt: TimestampMsSchema.nullable(),
  hiderStartPoint: LatLngSchema.nullable(),
  roam: z.object({
    allowed: z.boolean(),
    center: LatLngSchema.nullable(),
    radiusMeters: z.number().min(0),
    localityLocked: z.boolean(),
    localityDetectedAt: TimestampMsSchema.nullable()
  }),
  questionCategoryCooldowns: z.record(z.string(), TimestampMsSchema),
  askedQuestionIds: z.array(z.string().min(2)),
  pendingQuestion: PendingQuestionSchema.nullable(),
  activeCurses: z.array(ActiveCurseSchema),
  foundClaims: z.array(FoundClaimSchema),
  hideDurationsMs: z.array(z.number().int().nonnegative()),
  curseInventory: z.array(z.string().min(2))
});

export const ClassicTagModeStateSchema = z.object({
  kind: z.literal("classic_tag"),
  currentTaggerId: IdSchema,
  tagClaims: z.array(TagClaimSchema),
  freezeUntilByPlayer: z.record(z.string(), TimestampMsSchema),
  safeUntilByPlayer: z.record(z.string(), TimestampMsSchema)
});

export const GameplayModeStateSchema = z.discriminatedUnion("kind", [
  TagModeStateSchema,
  HideSeekModeStateSchema,
  ClassicTagModeStateSchema
]);

export const GameplayMatchStateSchema = z.object({
  matchId: IdSchema,
  mode: GameModeSchema,
  rulesetVersion: z.number().int().min(1),
  state: MatchLifecycleSchema,
  seed: z.string().min(6),
  players: z.array(MatchPlayerSchema).min(1),
  coins: CoinLedgerStateSchema,
  timers: z.record(z.string(), MatchTimerSchema),
  penalties: z.array(PenaltySchema),
  cooldowns: z.object({
    category: z.record(z.string(), TimestampMsSchema),
    action: z.record(z.string(), z.record(z.string(), TimestampMsSchema))
  }),
  location: z.object({
    lastKnown: z.record(z.string(), LocationSnapshotSchema),
    trail: z.record(z.string(), z.array(LocationSnapshotSchema)),
    trustFlags: z.array(
      z.object({
        playerId: IdSchema,
        reason: z.string().min(2),
        timestamp: TimestampMsSchema
      })
    )
  }),
  modeState: GameplayModeStateSchema,
  audit: z.object({
    lastEventSeq: z.number().int().nonnegative(),
    createdAt: TimestampMsSchema,
    processedIdempotencyKeys: z.record(z.string(), z.number().int().min(1))
  })
});

export const MatchRecordStateSchema = z.enum([
  "planned",
  "running",
  "paused",
  "completed"
]);

export const MatchSchema = z.object({
  id: IdSchema,
  lobbyId: IdSchema.optional().nullable(),
  mode: GameModeSchema,
  timezone: z.string().min(2).max(60),
  startAt: TimestampMsSchema.optional(),
  endAt: TimestampMsSchema.optional(),
  state: MatchRecordStateSchema,
  rulesetId: IdSchema,
  rulesetVersion: z.number().int().min(1),
  seed: z.string().min(6)
});

export type PlayerRole = z.infer<typeof PlayerRoleSchema>;
export type PlayerStatus = z.infer<typeof PlayerStatusSchema>;
export type MatchPlayer = z.infer<typeof MatchPlayerSchema>;
export type MatchTimerType = z.infer<typeof MatchTimerTypeSchema>;
export type MatchTimer = z.infer<typeof MatchTimerSchema>;
export type Penalty = z.infer<typeof PenaltySchema>;
export type LocationSnapshot = z.infer<typeof LocationSnapshotSchema>;
export type ActiveChallenge = z.infer<typeof ActiveChallengeSchema>;
export type TagModeState = z.infer<typeof TagModeStateSchema>;
export type HideSeekModeState = z.infer<typeof HideSeekModeStateSchema>;
export type ClassicTagModeState = z.infer<typeof ClassicTagModeStateSchema>;
export type GameplayMatchState = z.infer<typeof GameplayMatchStateSchema>;
export type Match = z.infer<typeof MatchSchema>;
