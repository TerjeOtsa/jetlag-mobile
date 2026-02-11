import { z } from "zod";
import { AccuracySchema, IdSchema, TimestampMsSchema } from "./common";

export const LocationSourceSchema = z.enum(["gps", "network", "manual", "fused"]);

export const LocationPingSchema = z.object({
  id: z.string().min(3),
  userId: IdSchema,
  matchId: IdSchema,
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  accuracy: AccuracySchema,
  timestamp: TimestampMsSchema,
  source: LocationSourceSchema,
  trustScore: z.number().min(0).max(1)
});

export type LocationSource = z.infer<typeof LocationSourceSchema>;
export type LocationPing = z.infer<typeof LocationPingSchema>;
