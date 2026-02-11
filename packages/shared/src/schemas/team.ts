import { z } from "zod";
import { IdSchema } from "./common";

export const TeamSchema = z.object({
  id: IdSchema,
  name: z.string().min(2).max(40),
  color: z.string().min(3).max(20),
  memberIds: z.array(IdSchema)
});

export type Team = z.infer<typeof TeamSchema>;