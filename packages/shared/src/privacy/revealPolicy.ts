import { z } from "zod";
import { DurationSecondsSchema, IdSchema, TimestampMsSchema } from "../schemas/common";

export const RevealLevelSchema = z.enum([
  "exact",
  "fuzzy",
  "delayed",
  "hidden"
]);

export const RevealPolicyWindowSchema = z.object({
  id: z.string().min(3),
  start: TimestampMsSchema,
  end: TimestampMsSchema,
  level: RevealLevelSchema,
  delaySeconds: DurationSecondsSchema.default(0),
  fuzzMeters: z.number().min(0).max(20_000).default(0),
  playerIds: z.array(IdSchema).default([]),
  teamIds: z.array(IdSchema).default([])
});

export const RevealPolicySchema = z.object({
  opponents: RevealLevelSchema.default("fuzzy"),
  delaySeconds: DurationSecondsSchema.default(120),
  fuzzMeters: z.number().min(0).max(20_000).default(250),
  windows: z.array(RevealPolicyWindowSchema).default([]),
  perPlayer: z.record(z.string(), RevealLevelSchema).default({}),
  perTeam: z.record(z.string(), RevealLevelSchema).default({})
});

export type RevealLevel = z.infer<typeof RevealLevelSchema>;
export type RevealPolicyWindow = z.infer<typeof RevealPolicyWindowSchema>;
export type RevealPolicy = z.infer<typeof RevealPolicySchema>;

const toRad = (value: number) => (value * Math.PI) / 180;
const metersToLat = (meters: number) => meters / 111_320;
const metersToLon = (meters: number, lat: number) => meters / (111_320 * Math.cos(toRad(lat)));

const deterministicHash = (input: string) => {
  let hash = 2_166_136_261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
};

const hashUnit = (input: string) => deterministicHash(input) / 4_294_967_295;

const resolveWindow = (
  policy: RevealPolicy,
  timestamp: number,
  viewerPlayerId?: string | null,
  viewerTeamId?: string | null
) =>
  policy.windows.find((window) => {
    if (timestamp < window.start || timestamp > window.end) {
      return false;
    }
    if (viewerPlayerId && window.playerIds.length > 0 && !window.playerIds.includes(viewerPlayerId)) {
      return false;
    }
    if (viewerTeamId && window.teamIds.length > 0 && !window.teamIds.includes(viewerTeamId)) {
      return false;
    }
    return true;
  });

export const resolveRevealLevel = (params: {
  policy: RevealPolicy;
  viewerPlayerId?: string | null;
  viewerTeamId?: string | null;
  timestamp: number;
}) => {
  const { policy, viewerPlayerId, viewerTeamId, timestamp } = params;
  const window = resolveWindow(policy, timestamp, viewerPlayerId, viewerTeamId);
  if (window) {
    return {
      level: window.level,
      delaySeconds: window.delaySeconds,
      fuzzMeters: window.fuzzMeters
    };
  }

  if (viewerPlayerId && policy.perPlayer[viewerPlayerId]) {
    return {
      level: policy.perPlayer[viewerPlayerId],
      delaySeconds: policy.delaySeconds,
      fuzzMeters: policy.fuzzMeters
    };
  }

  if (viewerTeamId && policy.perTeam[viewerTeamId]) {
    return {
      level: policy.perTeam[viewerTeamId],
      delaySeconds: policy.delaySeconds,
      fuzzMeters: policy.fuzzMeters
    };
  }

  return {
    level: policy.opponents,
    delaySeconds: policy.delaySeconds,
    fuzzMeters: policy.fuzzMeters
  };
};

export const applyRevealPolicyToLocation = (params: {
  policy: RevealPolicy;
  lat: number;
  lon: number;
  timestamp: number;
  viewerPlayerId?: string | null;
  viewerTeamId?: string | null;
  revealSeed?: string;
}): { lat: number; lon: number; timestamp: number; level: RevealLevel } | null => {
  const {
    policy,
    lat,
    lon,
    timestamp,
    viewerPlayerId = null,
    viewerTeamId = null,
    revealSeed = "reveal"
  } = params;
  const resolved = resolveRevealLevel({
    policy,
    viewerPlayerId,
    viewerTeamId,
    timestamp
  });

  if (resolved.level === "hidden") {
    return null;
  }

  let nextLat = lat;
  let nextLon = lon;
  let nextTimestamp = timestamp;

  if (resolved.level === "fuzzy" && resolved.fuzzMeters > 0) {
    const seedBase = `${revealSeed}:${lat.toFixed(6)}:${lon.toFixed(6)}:${Math.floor(timestamp / 1000)}`;
    const angle = hashUnit(`${seedBase}:angle`) * Math.PI * 2;
    const distance = hashUnit(`${seedBase}:distance`) * resolved.fuzzMeters;
    nextLat = lat + metersToLat(distance) * Math.cos(angle);
    nextLon = lon + metersToLon(distance, lat) * Math.sin(angle);
  }

  if ((resolved.level === "delayed" || resolved.level === "fuzzy") && resolved.delaySeconds > 0) {
    nextTimestamp = timestamp + resolved.delaySeconds * 1000;
  }

  return {
    lat: nextLat,
    lon: nextLon,
    timestamp: nextTimestamp,
    level: resolved.level
  };
};
