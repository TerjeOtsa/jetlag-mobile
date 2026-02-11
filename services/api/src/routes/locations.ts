import { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  appendAdminEvent,
  hydrateMatchState,
  resolveMatchResources,
  submitMatchAction
} from "../services/gameService";
import { requireAuth } from "../services/auth";
import {
  DEFAULT_THRESHOLDS,
  evaluatePing,
  getPairKey,
  haversineKm
} from "../services/locationService";

const bodySchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  accuracy: z.number().min(0),
  timestamp: z.number().int().positive(),
  source: z.enum(["gps", "network", "manual", "fused"]).default("gps"),
  os: z.string().max(32).optional()
});

const getRoom = (matchId: string) => `match:${matchId}`;

const dwellKey = (matchId: string, kind: "tag" | "found", a: string, b: string) =>
  `dwell:${matchId}:${kind}:${getPairKey(a, b)}`;

const runAutoProximityActions = async (
  app: FastifyInstance,
  params: { matchId: string; actorId: string; now: number }
) => {
  const resources = await resolveMatchResources(app, params.matchId);
  const state = await hydrateMatchState(app, {
    matchId: params.matchId,
    ruleset: resources.ruleset,
    content: resources.content,
    seed: resources.match.seed
  }).catch(() => null);
  if (!state || !state.location.lastKnown) {
    return;
  }

  if (state.modeState.kind === "tag_across_transit") {
    const runnerId = state.modeState.currentRunnerId;
    const runnerLoc = state.location.lastKnown[runnerId];
    if (!runnerLoc) {
      return;
    }
    const dwellSeconds = resources.ruleset.tagAcrossTransit?.tagDwellSeconds ?? 10;
    const radiusMeters = resources.ruleset.tagAcrossTransit?.tagRadiusMeters ?? 50;

    for (const chaserId of state.modeState.chaserIds) {
      const chaserLoc = state.location.lastKnown[chaserId];
      const key = dwellKey(params.matchId, "tag", chaserId, runnerId);
      if (!chaserLoc) {
        await app.redis.del(key);
        continue;
      }
      const distanceMeters = haversineKm(
        { lat: chaserLoc.lat, lon: chaserLoc.lon },
        { lat: runnerLoc.lat, lon: runnerLoc.lon }
      ) * 1000;

      if (distanceMeters <= radiusMeters) {
        const startedRaw = await app.redis.get(key);
        if (!startedRaw) {
          await app.redis.set(key, `${params.now}`, "EX", dwellSeconds * 3);
          continue;
        }
        const startedAt = Number(startedRaw);
        if (params.now - startedAt >= dwellSeconds * 1000) {
          await app.redis.del(key);
          const claimAction = {
            id: `auto_claim_tag_${params.now}_${chaserId}`,
            type: "CLAIM_TAG" as const,
            matchId: params.matchId,
            actorId: chaserId,
            idempotencyKey: `auto_claim_tag_${params.matchId}_${chaserId}_${runnerId}_${startedAt}`,
            timestamp: params.now,
            payload: { runnerId, confidence: 0.9 }
          };
          const claimOutput = await submitMatchAction(app, {
            action: claimAction,
            ruleset: resources.ruleset,
            content: resources.content,
            seed: resources.match.seed
          }).catch(() => null);
          const claimEvent = claimOutput?.events.find((event) => event.type === "TAG_CLAIMED");
          const claimId = (claimEvent?.payload as { claimId?: string } | undefined)?.claimId;
          if (claimId) {
            await submitMatchAction(app, {
              action: {
                id: `auto_confirm_tag_${params.now}_${runnerId}`,
                type: "CONFIRM_TAG",
                matchId: params.matchId,
                actorId: runnerId,
                idempotencyKey: `auto_confirm_tag_${params.matchId}_${claimId}`,
                timestamp: params.now + 1,
                payload: { claimId, approved: true }
              },
              ruleset: resources.ruleset,
              content: resources.content,
              seed: resources.match.seed
            }).catch(() => undefined);
          }
        }
      } else {
        await app.redis.del(key);
      }
    }
  }

  if (state.modeState.kind === "hide_seek") {
    const hiderId = state.modeState.currentHiderId;
    const hiderLoc = state.location.lastKnown[hiderId];
    if (!hiderLoc) {
      return;
    }
    const dwellSeconds = resources.ruleset.hideSeek?.dwellSeconds ?? 8;
    const radiusMeters = resources.ruleset.hideSeek?.foundRadiusMeters ?? 45;
    for (const seekerId of state.modeState.seekerIds) {
      const seekerLoc = state.location.lastKnown[seekerId];
      const key = dwellKey(params.matchId, "found", seekerId, hiderId);
      if (!seekerLoc) {
        await app.redis.del(key);
        continue;
      }
      const distanceMeters = haversineKm(
        { lat: seekerLoc.lat, lon: seekerLoc.lon },
        { lat: hiderLoc.lat, lon: hiderLoc.lon }
      ) * 1000;
      if (distanceMeters <= radiusMeters) {
        const startedRaw = await app.redis.get(key);
        if (!startedRaw) {
          await app.redis.set(key, `${params.now}`, "EX", dwellSeconds * 3);
          continue;
        }
        const startedAt = Number(startedRaw);
        if (params.now - startedAt >= dwellSeconds * 1000) {
          await app.redis.del(key);
          const claimOutput = await submitMatchAction(app, {
            action: {
              id: `auto_claim_found_${params.now}_${seekerId}`,
              type: "CLAIM_FOUND",
              matchId: params.matchId,
              actorId: seekerId,
              idempotencyKey: `auto_claim_found_${params.matchId}_${seekerId}_${hiderId}_${startedAt}`,
              timestamp: params.now,
              payload: { hiderId, confidence: 0.9 }
            },
            ruleset: resources.ruleset,
            content: resources.content,
            seed: resources.match.seed
          }).catch(() => null);
          const claimEvent = claimOutput?.events.find((event) => event.type === "FOUND_CLAIMED");
          const claimId = (claimEvent?.payload as { claimId?: string } | undefined)?.claimId;
          if (claimId) {
            await submitMatchAction(app, {
              action: {
                id: `auto_confirm_found_${params.now}_${hiderId}`,
                type: "CONFIRM_FOUND",
                matchId: params.matchId,
                actorId: hiderId,
                idempotencyKey: `auto_confirm_found_${params.matchId}_${claimId}`,
                timestamp: params.now + 1,
                payload: { claimId, approved: true }
              },
              ruleset: resources.ruleset,
              content: resources.content,
              seed: resources.match.seed
            }).catch(() => undefined);
          }
        }
      } else {
        await app.redis.del(key);
      }
    }
  }
};

const createLocationPingHandler =
  (app: FastifyInstance) =>
  async (request: any, reply: any) => {
    const params = request.params as { id?: string; matchId?: string };
    const matchId = params.id ?? params.matchId;
    if (!matchId) {
      return reply.code(400).send({ error: "Missing match id" });
    }
    const body = bodySchema.parse(request.body);
    const actorId = (request.user as { userId?: string } | undefined)?.userId;
    if (!actorId) {
      return reply.code(401).send({ error: "Unauthorized" });
    }

    const resources = await resolveMatchResources(app, matchId);

    const previousPing = await app.prisma.locationPing.findFirst({
      where: { matchId, userId: actorId },
      orderBy: { timestamp: "desc" }
    });

    const evaluation = evaluatePing(
      previousPing
        ? {
            lat: previousPing.lat,
            lon: previousPing.lon,
            accuracy: previousPing.accuracy,
            timestamp: previousPing.timestamp.getTime()
          }
        : null,
      {
        lat: body.lat,
        lon: body.lon,
        accuracy: body.accuracy,
        timestamp: body.timestamp
      },
      DEFAULT_THRESHOLDS
    );

    if (evaluation.accepted) {
      await app.prisma.locationPing.create({
        data: {
          matchId,
          userId: actorId,
          lat: body.lat,
          lon: body.lon,
          accuracy: body.accuracy,
          timestamp: new Date(body.timestamp),
          source: body.source,
          trustScore: evaluation.trustScore
        }
      });
      const output = await submitMatchAction(app, {
        action: {
          id: `loc_${actorId}_${body.timestamp}`,
          type: "SEND_LOCATION_PING",
          matchId,
          actorId,
          idempotencyKey: `loc_ping_${matchId}_${actorId}_${body.timestamp}`,
          timestamp: body.timestamp,
          payload: {
            lat: body.lat,
            lon: body.lon,
            accuracy: body.accuracy,
            timestamp: body.timestamp,
            source: body.source,
            os: body.os,
            trustScore: evaluation.trustScore
          }
        },
        ruleset: resources.ruleset,
        content: resources.content,
        seed: resources.match.seed
      });

      app.io.to(getRoom(matchId)).emit(`match:${matchId}:presence`, {
        playerId: actorId,
        status: "online",
        lastPingAt: body.timestamp
      });
      app.io.to(matchId).emit("presence", {
        playerId: actorId,
        status: "online",
        lastPingAt: body.timestamp
      });

      if (evaluation.flagged && evaluation.reason) {
        await appendAdminEvent(app, {
          matchId,
          actorPlayerId: actorId,
          idempotencyKey: `trust_flag_${matchId}_${actorId}_${body.timestamp}`,
          type: "LOCATION_TRUST_FLAGGED",
          payload: {
            playerId: actorId,
            reason: evaluation.reason,
            timestamp: body.timestamp,
            speedKph: evaluation.speedKph ?? null,
            distanceKm: evaluation.distanceKm ?? null
          }
        }).catch(() => undefined);
      }

      await runAutoProximityActions(app, { matchId, actorId, now: body.timestamp }).catch(() => undefined);
      return reply.send({ evaluation, state: output.state, events: output.events });
    }

    await appendAdminEvent(app, {
      matchId,
      actorPlayerId: actorId,
      idempotencyKey: `rejected_ping_${matchId}_${actorId}_${body.timestamp}`,
      type: "LOCATION_PING_REJECTED",
      payload: {
        playerId: actorId,
        accuracy: body.accuracy,
        timestamp: body.timestamp,
        reason: evaluation.reason ?? "rejected"
      }
    }).catch(() => undefined);

    return reply.send({ evaluation, state: null, events: [] });
  };

export const locationRoutes = async (app: FastifyInstance) => {
  const handler = createLocationPingHandler(app);
  app.post("/matches/:id/location-pings", { preHandler: requireAuth }, handler);
  app.post("/locations/:matchId/ping", { preHandler: requireAuth }, handler);
};
