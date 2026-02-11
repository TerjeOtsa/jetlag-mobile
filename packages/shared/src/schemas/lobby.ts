import { z } from "zod";
import { IdSchema, TimestampMsSchema } from "./common";

export const LobbyRoleSchema = z.enum(["gm", "player", "spectator"]);

export const LobbyMemberSchema = z.object({
  userId: IdSchema,
  role: LobbyRoleSchema,
  teamId: IdSchema.optional()
});

export const LobbySchema = z.object({
  id: IdSchema,
  code: z.string().min(4).max(8),
  createdBy: IdSchema,
  createdAt: TimestampMsSchema,
  state: z.enum(["open", "closed"]),
  members: z.array(LobbyMemberSchema)
});

export type Lobby = z.infer<typeof LobbySchema>;
export type LobbyMember = z.infer<typeof LobbyMemberSchema>;