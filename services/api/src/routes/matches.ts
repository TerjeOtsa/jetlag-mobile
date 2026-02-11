import { FastifyInstance } from "fastify";
import { z } from "zod";
import { nanoid } from "nanoid";
import { ActionSchema, RulesetSchema } from "@transit/shared";
import { requireAuth } from "../services/auth";
import {
  appendAdminEvent,
  hydrateMatchState,
  listEventsAfterSeq,
  resolveMatchResources,
  submitMatchAction
} from "../services/gameService";

const createSchema = z.object({
  lobbyId: z.string().optional(),
  rulesetId: z.string(),
  mode: z.enum(["tag_across_transit", "hide_seek", "classic_tag"]),
  timezone: z.string().default("UTC")
});

const listQuerySchema = z.object({
  lobbyId: z.string().optional(),
  mode: z.enum(["tag_across_transit", "hide_seek", "classic_tag"]).optional(),
  state: z.enum(["planned", "running", "paused", "completed"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const actionBodySchema = z.object({
  action: ActionSchema
});

const eventQuerySchema = z.object({
  afterSeq: z.coerce.number().int().min(0).default(0)
});

const challengeDecisionSchema = z.object({
  playerId: z.string(),
  approved: z.boolean(),
  rewardCoins: z.number().int().optional(),
  reason: z.string().max(200).optional()
});

const disputeSchema = z.object({
  claimId: z.string(),
  approved: z.boolean()
});

const getActorId = (request: { user?: { userId?: string } }, fallback = "system0") =>
  request.user?.userId ?? fallback;

export const matchRoutes = async (app: FastifyInstance) => {
  app.get("/", { preHandler: requireAuth }, async (request) => {
    const query = listQuerySchema.parse(request.query ?? {});
    const where: { lobbyId?: string; mode?: string; state?: "planned" | "running" | "paused" | "completed" } = {};
    if (query.lobbyId) {
      where.lobbyId = query.lobbyId;
    }
    if (query.mode) {
      where.mode = query.mode;
    }
    if (query.state) {
      where.state = query.state;
    }
    return app.prisma.match.findMany({
      where,
      orderBy: { id: "desc" },
      take: query.limit
    });
  });

  app.post("/", { preHandler: requireAuth }, async (request) => {
    const body = createSchema.parse(request.body);
    const ruleset = await app.prisma.ruleset.findUnique({ where: { id: body.rulesetId } });
    if (!ruleset) {
      throw new Error("Ruleset not found");
    }

    RulesetSchema.parse({
      id: ruleset.id,
      name: ruleset.name,
      version: ruleset.version,
      mode: ruleset.mode as "tag_across_transit" | "hide_seek" | "classic_tag",
      createdAt: ruleset.createdAt.getTime(),
      updatedAt: ruleset.updatedAt.getTime(),
      ...(ruleset.data as Record<string, unknown>)
    });

    const revealPolicy =
      (ruleset.data as Record<string, any>)?.tagAcrossTransit?.revealPolicy ??
      {
        opponents: "fuzzy",
        delaySeconds: 120,
        fuzzMeters: 250,
        windows: [],
        perPlayer: {},
        perTeam: {}
      };

    return app.prisma.match.create({
      data: {
        lobbyId: body.lobbyId,
        mode: body.mode,
        timezone: body.timezone,
        state: "planned",
        rulesetId: ruleset.id,
        rulesetVersion: ruleset.version,
        seed: `seed_${nanoid(10)}`,
        revealPolicy
      }
    });
  });

  app.get("/:id", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { id: string };
    const match = await app.prisma.match.findUnique({ where: { id: params.id } });
    if (!match) {
      return reply.code(404).send({ error: "Match not found" });
    }
    return match;
  });

  app.get("/:id/state", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { id: string };
    try {
      const resources = await resolveMatchResources(app, params.id);
      const state = await hydrateMatchState(app, {
        matchId: params.id,
        ruleset: resources.ruleset,
        content: resources.content,
        seed: resources.match.seed
      });
      const events = await listEventsAfterSeq(app, { matchId: params.id, afterSeq: 0 });
      return {
        match: resources.match,
        state,
        events: events.slice(-200)
      };
    } catch (error: any) {
      return reply.code(404).send({ error: error.message ?? "Match not found" });
    }
  });

  app.get("/:id/events", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { id: string };
    const query = eventQuerySchema.parse(request.query ?? {});
    try {
      const events = await listEventsAfterSeq(app, { matchId: params.id, afterSeq: query.afterSeq });
      return { events };
    } catch (error: any) {
      return reply.code(400).send({ error: error.message ?? "Unable to load events" });
    }
  });

  app.post("/:id/actions", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { id: string };
    const actorId = getActorId(request as { user?: { userId?: string } }, "");
    if (!actorId) {
      return reply.code(401).send({ error: "Unauthorized" });
    }

    try {
      const body = actionBodySchema.parse(request.body);
      if (body.action.matchId !== params.id) {
        return reply.code(400).send({ error: "Action matchId mismatch" });
      }
      if (body.action.actorId !== actorId) {
        return reply.code(403).send({ error: "Action actor mismatch" });
      }
      const resources = await resolveMatchResources(app, params.id);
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

  app.post("/:id/admin/challenge-decision", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { id: string };
    const actorId = getActorId(request as { user?: { userId?: string } }, "system0");
    try {
      const body = challengeDecisionSchema.parse(request.body);
      const idemKey = `admin_challenge_${params.id}_${body.playerId}_${Date.now()}`;
      const type = body.approved ? "CHALLENGE_APPROVED" : "CHALLENGE_REJECTED";
      const eventResult = await appendAdminEvent(app, {
        matchId: params.id,
        actorPlayerId: actorId,
        idempotencyKey: idemKey,
        type,
        payload: {
          playerId: body.playerId,
          rewardCoins: body.rewardCoins ?? 0,
          reason: body.reason ?? null
        }
      });
      if (body.approved && body.rewardCoins && body.rewardCoins !== 0) {
        await appendAdminEvent(app, {
          matchId: params.id,
          actorPlayerId: actorId,
          idempotencyKey: `${idemKey}_coin`,
          type: "COIN_TX_POSTED",
          payload: {
            txId: `tx_admin_${nanoid(8)}`,
            playerId: body.playerId,
            amount: body.rewardCoins,
            reason: "admin_challenge_decision",
            timestamp: Date.now()
          }
        });
      }
      return eventResult;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message ?? "Invalid decision" });
    }
  });

  app.post("/:id/admin/tag-dispute", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { id: string };
    const actorId = getActorId(request as { user?: { userId?: string } }, "system0");
    try {
      const body = disputeSchema.parse(request.body);
      const eventResult = await appendAdminEvent(app, {
        matchId: params.id,
        actorPlayerId: actorId,
        idempotencyKey: `admin_tag_${params.id}_${body.claimId}_${Date.now()}`,
        type: body.approved ? "TAG_CONFIRMED" : "TAG_REJECTED",
        payload: {
          claimId: body.claimId
        }
      });
      return eventResult;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message ?? "Invalid tag dispute payload" });
    }
  });

  app.post("/:id/admin/found-dispute", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { id: string };
    const actorId = getActorId(request as { user?: { userId?: string } }, "system0");
    try {
      const body = disputeSchema.parse(request.body);
      const eventResult = await appendAdminEvent(app, {
        matchId: params.id,
        actorPlayerId: actorId,
        idempotencyKey: `admin_found_${params.id}_${body.claimId}_${Date.now()}`,
        type: body.approved ? "FOUND_CONFIRMED" : "FOUND_REJECTED",
        payload: {
          claimId: body.claimId,
          hideDurationMs: 0
        }
      });
      return eventResult;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message ?? "Invalid found dispute payload" });
    }
  });
};
