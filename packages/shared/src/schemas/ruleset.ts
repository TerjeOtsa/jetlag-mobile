import { z } from "zod";
import { CoinsSchema, DurationSecondsSchema, IdSchema, LatLngSchema, TimestampMsSchema } from "./common";
import { RevealPolicySchema } from "../privacy/revealPolicy";
import { CurseEffectTypeSchema, PowerUpTypeSchema } from "./content";

export const GameModeSchema = z.enum([
  "tag_across_transit",
  "hide_seek",
  "classic_tag"
]);

export const MatchLifecycleSchema = z.enum([
  "LOBBY",
  "COUNTDOWN",
  "ACTIVE",
  "PAUSED",
  "ENDED"
]);

export const GeofenceSchema = z.object({
  id: z.string().min(2),
  label: z.string().min(2).max(100),
  center: LatLngSchema,
  radiusMeters: z.number().min(10).max(50_000),
  dwellSeconds: DurationSecondsSchema.default(8),
  playerId: IdSchema.optional(),
  teamId: IdSchema.optional()
});

export const TransportCostModelSchema = z.enum([
  "NONE",
  "PER_MINUTE",
  "PER_BOARDING"
]);

export const RunnerRotationSchema = z.enum([
  "ROUND_ROBIN",
  "AFTER_TAG",
  "MANUAL"
]);

export const TagWinConditionSchema = z.enum([
  "REACH_DESTINATION",
  "CLOSEST_AT_TIME"
]);

export const TagAcrossTransitRulesSchema = z
  .object({
    headStartSeconds: DurationSecondsSchema.default(2700),
    runnerHeadStartSeconds: DurationSecondsSchema.optional(),
    vetoLockoutSeconds: DurationSecondsSchema.default(1800),
    vetoPenaltySeconds: DurationSecondsSchema.optional(),
    powerupCostCoins: CoinsSchema.default(250),
    powerUpCostCoins: CoinsSchema.optional(),
    powerupTypes: z.array(PowerUpTypeSchema).default(["DOUBLE_NEXT_REWARD", "DOUBLE_NEXT_VETO"]),
    tagRadiusMeters: z.number().min(5).max(2_000).default(45),
    tagDwellSeconds: DurationSecondsSchema.default(10),
    tagDurationSeconds: DurationSecondsSchema.optional(),
    revealPolicy: RevealPolicySchema.default({
      opponents: "fuzzy",
      delaySeconds: 120,
      fuzzMeters: 250,
      windows: [],
      perPlayer: {},
      perTeam: {}
    }),
    transportCostModel: TransportCostModelSchema.default("NONE"),
    transportCostPerMinuteCoins: CoinsSchema.default(0),
    transportCostPerBoardingCoins: CoinsSchema.default(0),
    runnerRotation: RunnerRotationSchema.default("AFTER_TAG"),
    winLocations: z.array(GeofenceSchema).default([]),
    winCondition: TagWinConditionSchema.default("REACH_DESTINATION"),
    roundTimeLimitSeconds: DurationSecondsSchema.default(14_400),
    allowPowerupStacking: z.boolean().default(false),
    allowNegativeCoins: z.boolean().default(false)
  })
  .transform((value) => ({
    headStartSeconds: value.headStartSeconds ?? value.runnerHeadStartSeconds ?? 2700,
    vetoLockoutSeconds: value.vetoLockoutSeconds ?? value.vetoPenaltySeconds ?? 1800,
    powerupCostCoins: value.powerupCostCoins ?? value.powerUpCostCoins ?? 250,
    powerupTypes: value.powerupTypes,
    tagRadiusMeters: value.tagRadiusMeters,
    tagDwellSeconds: value.tagDwellSeconds ?? value.tagDurationSeconds ?? 10,
    revealPolicy: value.revealPolicy,
    transportCostModel: value.transportCostModel,
    transportCostPerMinuteCoins: value.transportCostPerMinuteCoins,
    transportCostPerBoardingCoins: value.transportCostPerBoardingCoins,
    runnerRotation: value.runnerRotation,
    winLocations: value.winLocations,
    winCondition: value.winCondition,
    roundTimeLimitSeconds: value.roundTimeLimitSeconds,
    allowPowerupStacking: value.allowPowerupStacking,
    allowNegativeCoins: value.allowNegativeCoins
  }));

export const HideSeekTransportConstraintSchema = z.enum([
  "RAIL_ONLY",
  "ANY_TRANSIT",
  "CUSTOM"
]);

export const HideSeekQuestionCategorySchema = z.object({
  id: z.string().min(2).max(60),
  coinReward: CoinsSchema.default(40),
  cooldownSeconds: DurationSecondsSchema.default(1800)
});

export const CurseDefinitionSchema = z.object({
  id: z.string().min(2),
  effectType: CurseEffectTypeSchema,
  baseDurationSeconds: DurationSecondsSchema.default(90),
  baseCostCoins: CoinsSchema.default(120),
  severityMultiplierPerPip: z.number().min(0.1).max(3).default(0.25)
});

export const HideSeekRulesSchema = z
  .object({
    hideLeadSeconds: DurationSecondsSchema.default(9000),
    hidePhaseSeconds: DurationSecondsSchema.optional(),
    roamRadiusMeters: z.number().min(0).max(10_000).default(805),
    foundRadiusMeters: z.number().min(5).max(2_000).default(45),
    dwellSeconds: DurationSecondsSchema.default(8),
    foundDurationSeconds: DurationSecondsSchema.optional(),
    questionCategories: z.array(HideSeekQuestionCategorySchema).default([]),
    categoryCooldownSeconds: DurationSecondsSchema.default(1800),
    questionCooldownSeconds: DurationSecondsSchema.optional(),
    precisionCategoryCooldownSeconds: DurationSecondsSchema.optional(),
    transportConstraints: HideSeekTransportConstraintSchema.default("RAIL_ONLY"),
    transportMode: z.enum(["rail_only", "any_public"]).optional(),
    curseCatalog: z.array(CurseDefinitionSchema).default([]),
    responseTimeoutSeconds: DurationSecondsSchema.default(120),
    truthResponseSeconds: DurationSecondsSchema.optional(),
    localityThresholdMeters: z.number().min(50).max(10_000).default(1000),
    allowNegativeCoins: z.boolean().default(false)
  })
  .transform((value) => ({
    hideLeadSeconds: value.hideLeadSeconds ?? value.hidePhaseSeconds ?? 9000,
    roamRadiusMeters: value.roamRadiusMeters,
    foundRadiusMeters: value.foundRadiusMeters,
    dwellSeconds: value.dwellSeconds ?? value.foundDurationSeconds ?? 8,
    questionCategories: value.questionCategories,
    categoryCooldownSeconds: value.categoryCooldownSeconds ?? value.questionCooldownSeconds ?? 1800,
    precisionCategoryCooldownSeconds: value.precisionCategoryCooldownSeconds,
    transportConstraints:
      value.transportConstraints ??
      (value.transportMode === "any_public" ? "ANY_TRANSIT" : "RAIL_ONLY"),
    curseCatalog: value.curseCatalog,
    responseTimeoutSeconds: value.responseTimeoutSeconds ?? value.truthResponseSeconds ?? 120,
    localityThresholdMeters: value.localityThresholdMeters,
    allowNegativeCoins: value.allowNegativeCoins
  }));

export const SafeZoneSchema = GeofenceSchema.extend({
  safeTimeSeconds: DurationSecondsSchema.default(5)
});

export const ClassicTagRulesSchema = z
  .object({
    tagRadiusMeters: z.number().min(5).max(2_000).default(30),
    dwellSeconds: DurationSecondsSchema.default(5),
    tagDurationSeconds: DurationSecondsSchema.optional(),
    safeZones: z.array(SafeZoneSchema).default([]),
    safeTimeSeconds: DurationSecondsSchema.default(0),
    freezeTimeSeconds: DurationSecondsSchema.default(0),
    freezeSecondsOnTag: DurationSecondsSchema.optional(),
    allowCoinMiniChallenges: z.boolean().default(true),
    allowNegativeCoins: z.boolean().default(false)
  })
  .transform((value) => ({
    tagRadiusMeters: value.tagRadiusMeters,
    dwellSeconds: value.dwellSeconds ?? value.tagDurationSeconds ?? 5,
    safeZones: value.safeZones,
    safeTimeSeconds: value.safeTimeSeconds,
    freezeTimeSeconds: value.freezeTimeSeconds ?? value.freezeSecondsOnTag ?? 0,
    allowCoinMiniChallenges: value.allowCoinMiniChallenges,
    allowNegativeCoins: value.allowNegativeCoins
  }));

export const BaseRulesetSchema = z.object({
  id: IdSchema,
  name: z.string().min(3).max(120),
  version: z.number().int().min(1),
  mode: GameModeSchema,
  createdAt: TimestampMsSchema,
  updatedAt: TimestampMsSchema,
  tagAcrossTransit: TagAcrossTransitRulesSchema.optional(),
  hideSeek: HideSeekRulesSchema.optional(),
  classicTag: ClassicTagRulesSchema.optional()
});

export const RulesetSchema = BaseRulesetSchema.superRefine((data, ctx) => {
  if (data.mode === "tag_across_transit" && !data.tagAcrossTransit) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "tagAcrossTransit rules required" });
  }
  if (data.mode === "hide_seek" && !data.hideSeek) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "hideSeek rules required" });
  }
  if (data.mode === "classic_tag" && !data.classicTag) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "classicTag rules required" });
  }
});

export type GameMode = z.infer<typeof GameModeSchema>;
export type MatchLifecycle = z.infer<typeof MatchLifecycleSchema>;
export type Geofence = z.infer<typeof GeofenceSchema>;
export type TagAcrossTransitRules = z.infer<typeof TagAcrossTransitRulesSchema>;
export type HideSeekRules = z.infer<typeof HideSeekRulesSchema>;
export type ClassicTagRules = z.infer<typeof ClassicTagRulesSchema>;
export type Ruleset = z.infer<typeof RulesetSchema>;
