import { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import { z } from "zod";
import { requireAuth } from "../services/auth";

const joinSchema = z.object({
  role: z.enum(["player", "spectator"]).default("player")
});

export const lobbyRoutes = async (app: FastifyInstance) => {
  app.post("/", { preHandler: requireAuth }, async (request, reply) => {
    const user = request.user as { userId?: string } | undefined;
    const userId = user?.userId;
    if (!userId) {
      return reply.code(401).send({ error: "Unauthorized" });
    }
    const code = nanoid(6).toUpperCase();
    const lobby = await app.prisma.lobby.create({
      data: {
        code,
        createdBy: userId,
        members: {
          create: {
            userId,
            role: "gm"
          }
        }
      },
      include: { members: true }
    });
    return lobby;
  });

  app.post("/:code/join", { preHandler: requireAuth }, async (request, reply) => {
    const user = request.user as { userId?: string } | undefined;
    const userId = user?.userId;
    if (!userId) {
      return reply.code(401).send({ error: "Unauthorized" });
    }
    const params = request.params as { code: string };
    const body = joinSchema.parse(request.body ?? {});

    const lobby = await app.prisma.lobby.findUnique({
      where: { code: params.code },
      include: { members: true }
    });

    if (!lobby) {
      return reply.code(404).send({ error: "Lobby not found" });
    }

    const exists = lobby.members.find((member: { userId: string }) => member.userId === userId);
    if (!exists) {
      await app.prisma.lobbyMember.create({
        data: {
          lobbyId: lobby.id,
          userId,
          role: body.role
        }
      });
    }

    const updated = await app.prisma.lobby.findUnique({
      where: { id: lobby.id },
      include: { members: true }
    });

    return updated;
  });

  app.get("/:code", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { code: string };
    const lobby = await app.prisma.lobby.findUnique({
      where: { code: params.code },
      include: { members: true }
    });
    if (!lobby) {
      return reply.code(404).send({ error: "Lobby not found" });
    }
    return lobby;
  });
};
