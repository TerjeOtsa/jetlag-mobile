import { FastifyInstance } from "fastify";
import { z } from "zod";
import { ActionSchema } from "@transit/shared";
import { requireAuth } from "../services/auth";
import { resolveMatchResources, submitMatchAction } from "../services/gameService";

const bodySchema = z.object({
  action: ActionSchema
});

export const actionRoutes = async (app: FastifyInstance) => {
  // Backward-compatible alias for older mobile builds.
  app.post("/", { preHandler: requireAuth }, async (request, reply) => {
    try {
      const body = bodySchema.parse(request.body);
      const actorId = (request.user as { userId?: string } | undefined)?.userId;
      if (!actorId) {
        return reply.code(401).send({ error: "Unauthorized" });
      }
      if (body.action.actorId !== actorId) {
        return reply.code(403).send({ error: "Action actor mismatch" });
      }
      const resources = await resolveMatchResources(app, body.action.matchId);
      const output = await submitMatchAction(app, {
        action: body.action,
        ruleset: resources.ruleset,
        content: resources.content,
        seed: resources.match.seed
      });
      return output;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message ?? "Invalid action" });
    }
  });
};
