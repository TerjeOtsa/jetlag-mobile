import { z } from "zod";

export const IdSchema = z.string().min(6);
export const TimestampMsSchema = z.number().int().nonnegative();
export const DurationSecondsSchema = z.number().int().nonnegative();
export const CoinsSchema = z.number().int();

export const LatLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180)
});

export const AccuracySchema = z.number().min(0).max(5000);

export type LatLng = z.infer<typeof LatLngSchema>;

export const WindowSchema = z.object({
  start: TimestampMsSchema,
  end: TimestampMsSchema
}).refine((data) => data.end > data.start, "Window end must be after start");

export type Window = z.infer<typeof WindowSchema>;