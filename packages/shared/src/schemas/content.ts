import { z } from "zod";
import { CoinsSchema, DurationSecondsSchema, IdSchema } from "./common";

export const ChallengeValidationTypeSchema = z.enum([
  "manual_approve",
  "self_certify",
  "photo_upload",
  "video_upload",
  "qr_scan"
]);

export const ChallengeCardSchema = z.object({
  id: IdSchema,
  prompt: z.string().min(8).max(400),
  rewardCoins: CoinsSchema.default(100),
  timeBonusSeconds: DurationSecondsSchema.default(0),
  tags: z.array(z.string().min(2).max(40)).default([]),
  validationType: ChallengeValidationTypeSchema,
  requirements: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({})
});

export const PowerUpTypeSchema = z.enum([
  "DOUBLE_NEXT_REWARD",
  "DOUBLE_NEXT_VETO",
  "TRACKER_OFF_X_MIN"
]);

export const PowerUpSchema = z.object({
  id: IdSchema,
  name: z.string().min(3).max(80),
  type: PowerUpTypeSchema,
  costCoins: CoinsSchema.default(250),
  parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({})
});

export const CurseEffectTypeSchema = z.enum([
  "SEEKER_IMMOBILE_SECONDS",
  "SEEKER_NO_TRANSIT_X_MIN",
  "SEEKER_SLOW_MODE"
]);

export const CurseCardSchema = z.object({
  id: IdSchema,
  name: z.string().min(3).max(80),
  effectType: CurseEffectTypeSchema,
  costCoins: CoinsSchema.default(120),
  baseDurationSeconds: DurationSecondsSchema.default(90),
  parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({})
});

export const QuestionAnswerTypeSchema = z.enum([
  "yes_no",
  "number",
  "text",
  "choice"
]);

export const QuestionSchema = z.object({
  id: IdSchema,
  category: z.string().min(2).max(60),
  template: z.string().min(5).max(280),
  answerType: QuestionAnswerTypeSchema.default("yes_no"),
  cooldownSeconds: DurationSecondsSchema.default(1800),
  noRepeatPerRound: z.boolean().default(true)
});

export const QuestionCategorySchema = z.object({
  id: z.string().min(2).max(60),
  name: z.string().min(2).max(80),
  coinReward: CoinsSchema.default(40),
  cooldownSeconds: DurationSecondsSchema.default(1800)
});

export const ContentPackSchema = z.object({
  id: IdSchema,
  name: z.string().min(3).max(100),
  version: z.number().int().min(1).default(1),
  challenges: z.array(ChallengeCardSchema).min(1),
  questions: z.array(QuestionSchema).min(1),
  questionCategories: z.array(QuestionCategorySchema).default([]),
  powerUps: z.array(PowerUpSchema).default([]),
  curses: z.array(CurseCardSchema).default([])
});

export type ChallengeValidationType = z.infer<typeof ChallengeValidationTypeSchema>;
export type ChallengeCard = z.infer<typeof ChallengeCardSchema>;
export type PowerUpType = z.infer<typeof PowerUpTypeSchema>;
export type PowerUp = z.infer<typeof PowerUpSchema>;
export type CurseEffectType = z.infer<typeof CurseEffectTypeSchema>;
export type CurseCard = z.infer<typeof CurseCardSchema>;
export type QuestionAnswerType = z.infer<typeof QuestionAnswerTypeSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type QuestionCategory = z.infer<typeof QuestionCategorySchema>;
export type ContentPack = z.infer<typeof ContentPackSchema>;
