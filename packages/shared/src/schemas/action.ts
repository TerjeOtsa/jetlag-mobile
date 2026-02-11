import { z } from "zod";
import { IdSchema, LatLngSchema, TimestampMsSchema } from "./common";
import { ChallengeValidationTypeSchema, PowerUpTypeSchema } from "./content";

export const ActionTypeSchema = z.enum([
  "JOIN_MATCH",
  "START_MATCH",
  "PAUSE_MATCH",
  "RESUME_MATCH",
  "END_MATCH",
  "SEND_LOCATION_PING",
  "DRAW_CHALLENGE",
  "VETO_CHALLENGE",
  "SUBMIT_CHALLENGE_COMPLETION",
  "BUY_POWERUP",
  "APPLY_POWERUP",
  "CLAIM_TAG",
  "CONFIRM_TAG",
  "START_HIDE_PHASE",
  "START_SEEK_PHASE",
  "ASK_QUESTION",
  "ANSWER_QUESTION",
  "BUY_CURSE",
  "PLAY_CURSE",
  "CLAIM_FOUND",
  "CONFIRM_FOUND",
  "OPTIONAL_DRAW_MICRO_CHALLENGE"
]);

const EmptyPayloadSchema = z.object({}).catchall(z.unknown()).default({});

const JoinMatchPayloadSchema = z.object({
  playerId: IdSchema,
  userId: IdSchema,
  displayName: z.string().min(1).max(80),
  teamId: IdSchema.optional()
});

const LocationPingPayloadSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(5_000),
  source: z.enum(["gps", "network", "manual", "fused"]).default("gps"),
  timestamp: TimestampMsSchema,
  os: z.string().min(2).max(32).optional(),
  trustScore: z.number().min(0).max(1).optional()
});

const ChallengeCompletionPayloadSchema = z.object({
  validationType: ChallengeValidationTypeSchema,
  elapsedSeconds: z.number().int().nonnegative().optional(),
  gpsWithinMeters: z.number().nonnegative().optional(),
  qrCode: z.string().min(2).optional(),
  mediaUploadId: z.string().min(2).optional(),
  notes: z.string().max(400).optional()
});

const BuyPowerupPayloadSchema = z.object({
  powerupType: PowerUpTypeSchema,
  appliesTo: z.enum(["REWARD", "VETO"]).default("REWARD")
});

const ClaimTagPayloadSchema = z.object({
  runnerId: IdSchema.optional(),
  confidence: z.number().min(0).max(1).default(0.5),
  location: LatLngSchema.optional()
});

const ConfirmTagPayloadSchema = z.object({
  claimId: z.string().min(3),
  approved: z.boolean().default(true)
});

const AskQuestionPayloadSchema = z.object({
  categoryId: z.string().min(2),
  questionId: z.string().min(2).optional(),
  questionTemplate: z.string().min(2).optional()
});

const AnswerQuestionPayloadSchema = z.object({
  questionId: z.string().min(2),
  answer: z.union([z.string(), z.number(), z.boolean()]),
  truthful: z.boolean().default(true)
});

const BuyCursePayloadSchema = z.object({
  curseId: z.string().min(2)
});

const PlayCursePayloadSchema = z.object({
  curseId: z.string().min(2),
  targetPlayerIds: z.array(IdSchema).default([])
});

const ClaimFoundPayloadSchema = z.object({
  hiderId: IdSchema.optional(),
  confidence: z.number().min(0).max(1).default(0.5)
});

const ConfirmFoundPayloadSchema = z.object({
  claimId: z.string().min(3),
  approved: z.boolean().default(true)
});

const MicroChallengePayloadSchema = z.object({
  cardId: z.string().min(2).optional()
});

const BaseActionSchema = z.object({
  id: z.string().min(3),
  matchId: IdSchema,
  actorId: IdSchema,
  idempotencyKey: z.string().min(6),
  timestamp: TimestampMsSchema
});

const actionWithPayload = <
  TType extends z.infer<typeof ActionTypeSchema>,
  TPayload extends z.ZodTypeAny
>(
  type: TType,
  payload: TPayload
) =>
  BaseActionSchema.extend({
    type: z.literal(type),
    payload
  });

export const JoinMatchActionSchema = actionWithPayload("JOIN_MATCH", JoinMatchPayloadSchema);
export const StartMatchActionSchema = actionWithPayload("START_MATCH", EmptyPayloadSchema);
export const PauseMatchActionSchema = actionWithPayload("PAUSE_MATCH", EmptyPayloadSchema);
export const ResumeMatchActionSchema = actionWithPayload("RESUME_MATCH", EmptyPayloadSchema);
export const EndMatchActionSchema = actionWithPayload("END_MATCH", EmptyPayloadSchema);
export const SendLocationPingActionSchema = actionWithPayload("SEND_LOCATION_PING", LocationPingPayloadSchema);
export const DrawChallengeActionSchema = actionWithPayload("DRAW_CHALLENGE", EmptyPayloadSchema);
export const VetoChallengeActionSchema = actionWithPayload("VETO_CHALLENGE", EmptyPayloadSchema);
export const SubmitChallengeCompletionActionSchema = actionWithPayload(
  "SUBMIT_CHALLENGE_COMPLETION",
  ChallengeCompletionPayloadSchema
);
export const BuyPowerupActionSchema = actionWithPayload("BUY_POWERUP", BuyPowerupPayloadSchema);
export const ApplyPowerupActionSchema = actionWithPayload("APPLY_POWERUP", EmptyPayloadSchema);
export const ClaimTagActionSchema = actionWithPayload("CLAIM_TAG", ClaimTagPayloadSchema);
export const ConfirmTagActionSchema = actionWithPayload("CONFIRM_TAG", ConfirmTagPayloadSchema);
export const StartHidePhaseActionSchema = actionWithPayload("START_HIDE_PHASE", EmptyPayloadSchema);
export const StartSeekPhaseActionSchema = actionWithPayload("START_SEEK_PHASE", EmptyPayloadSchema);
export const AskQuestionActionSchema = actionWithPayload("ASK_QUESTION", AskQuestionPayloadSchema);
export const AnswerQuestionActionSchema = actionWithPayload("ANSWER_QUESTION", AnswerQuestionPayloadSchema);
export const BuyCurseActionSchema = actionWithPayload("BUY_CURSE", BuyCursePayloadSchema);
export const PlayCurseActionSchema = actionWithPayload("PLAY_CURSE", PlayCursePayloadSchema);
export const ClaimFoundActionSchema = actionWithPayload("CLAIM_FOUND", ClaimFoundPayloadSchema);
export const ConfirmFoundActionSchema = actionWithPayload("CONFIRM_FOUND", ConfirmFoundPayloadSchema);
export const OptionalDrawMicroChallengeActionSchema = actionWithPayload(
  "OPTIONAL_DRAW_MICRO_CHALLENGE",
  MicroChallengePayloadSchema
);

export const ActionSchema = z.discriminatedUnion("type", [
  JoinMatchActionSchema,
  StartMatchActionSchema,
  PauseMatchActionSchema,
  ResumeMatchActionSchema,
  EndMatchActionSchema,
  SendLocationPingActionSchema,
  DrawChallengeActionSchema,
  VetoChallengeActionSchema,
  SubmitChallengeCompletionActionSchema,
  BuyPowerupActionSchema,
  ApplyPowerupActionSchema,
  ClaimTagActionSchema,
  ConfirmTagActionSchema,
  StartHidePhaseActionSchema,
  StartSeekPhaseActionSchema,
  AskQuestionActionSchema,
  AnswerQuestionActionSchema,
  BuyCurseActionSchema,
  PlayCurseActionSchema,
  ClaimFoundActionSchema,
  ConfirmFoundActionSchema,
  OptionalDrawMicroChallengeActionSchema
]);

export type GameAction = z.infer<typeof ActionSchema>;
