import {
  ActionSchema,
  ContentPack,
  ContentPackSchema,
  EventLogEntry,
  EventLogSchema,
  GameAction,
  MatchPlayer,
  MatchState,
  Ruleset,
  RulesetSchema,
  applyAction,
  applyEvent,
  initializeMatchState
} from "@transit/shared";
import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";

const SYSTEM_ACTOR_ID = "system0";
const stateKey = (matchId: string) => `match_state:${matchId}`;
const idemResponseKey = (matchId: string, idempotencyKey: string) =>
  `idem:response:${matchId}:${idempotencyKey}`;
const lockKey = (matchId: string) => `lock:match:${matchId}`;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const mapLifecycleToDbState = (state: MatchState["state"]) => {
  if (state === "ACTIVE") {
    return "running";
  }
  if (state === "PAUSED") {
    return "paused";
  }
  if (state === "ENDED") {
    return "completed";
  }
  return "planned";
};

const toRuleset = (record: {
  id: string;
  name: string;
  version: number;
  mode: string;
  createdAt: Date;
  updatedAt: Date;
  data: unknown;
}) =>
  RulesetSchema.parse({
    id: record.id,
    name: record.name,
    version: record.version,
    mode: record.mode as Ruleset["mode"],
    createdAt: record.createdAt.getTime(),
    updatedAt: record.updatedAt.getTime(),
    ...(record.data as Record<string, unknown>)
  });

const parseEventRecord = (
  record: {
    id: string;
    matchId: string;
    type: string;
    timestamp: Date;
    actorId: string | null;
    payload: unknown;
  },
  fallbackSeq: number
): EventLogEntry => {
  const payloadCandidate = record.payload as unknown;
  const parsed = EventLogSchema.safeParse(payloadCandidate);
  if (parsed.success) {
    return parsed.data;
  }

  return {
    id: record.id,
    matchId: record.matchId,
    seq: fallbackSeq,
    type: record.type as EventLogEntry["type"],
    serverTimestamp: record.timestamp.getTime(),
    actorPlayerId: record.actorId ?? SYSTEM_ACTOR_ID,
    idempotencyKey: `legacy:${record.id}`,
    payload: (record.payload ?? {}) as Record<string, unknown>
  };
};

const buildPlayers = async (app: FastifyInstance, matchId: string): Promise<MatchPlayer[]> => {
  const match = await app.prisma.match.findUnique({
    where: { id: matchId },
    include: {
      lobby: {
        include: {
          members: {
            include: { user: true }
          }
        }
      }
    }
  });
  if (!match) {
    throw new Error("Match not found");
  }

  const lobbyMembers = (match.lobby?.members ?? []) as Array<{
    userId: string;
    role: string;
    teamId: string | null;
    user: { displayName: string } | null;
  }>;
  const players = lobbyMembers
    .filter((member) => member.role !== "spectator")
    .map<MatchPlayer>((member) => ({
      playerId: member.userId,
      userId: member.userId,
      displayName: member.user?.displayName ?? member.userId,
      teamId: member.teamId ?? undefined,
      role: "NONE",
      status: "ACTIVE"
    }));

  if (players.length > 0) {
    return players;
  }

  // Fallback for matches without lobbies.
  const actions = await app.prisma.action.findMany({
    where: { matchId },
    distinct: ["actorId"],
    select: { actorId: true }
  });
  if (actions.length === 0) {
    return [
      {
        playerId: SYSTEM_ACTOR_ID,
        userId: SYSTEM_ACTOR_ID,
        displayName: "System",
        role: "TAGGER",
        status: "ACTIVE"
      }
    ];
  }
  return actions.map((action: { actorId: string }) => ({
    playerId: action.actorId,
    userId: action.actorId,
    displayName: action.actorId,
    role: "NONE",
    status: "ACTIVE"
  }));
};

export const resolveMatchResources = async (app: FastifyInstance, matchId: string) => {
  const match = await app.prisma.match.findUnique({
    where: { id: matchId },
    include: { ruleset: true }
  });
  if (!match || !match.ruleset) {
    throw new Error("Match or ruleset not found");
  }

  const ruleset = toRuleset(match.ruleset);
  const contentRecord = await app.prisma.contentPack.findFirst({
    orderBy: { createdAt: "desc" }
  });
  if (!contentRecord) {
    throw new Error("No content pack available");
  }
  const content = ContentPackSchema.parse(contentRecord.data as Record<string, unknown>);
  return { match, ruleset, content };
};

export const loadCachedState = async (
  app: FastifyInstance,
  matchId: string
): Promise<MatchState | null> => {
  const cached = await app.redis.get(stateKey(matchId));
  if (!cached) {
    return null;
  }
  return JSON.parse(cached) as MatchState;
};

export const persistState = async (app: FastifyInstance, state: MatchState) => {
  await app.redis.set(stateKey(state.matchId), JSON.stringify(state), "EX", 60 * 60 * 6);
};

export const rebuildStateFromEventLog = async (
  app: FastifyInstance,
  params: { matchId: string; ruleset: Ruleset; content: ContentPack; seed: string; players: MatchPlayer[] }
) => {
  const { matchId, ruleset, content, seed, players } = params;
  let state = initializeMatchState(matchId, ruleset.mode, seed, players, ruleset, content);
  const eventsRaw = await app.prisma.eventLog.findMany({
    where: { matchId },
    orderBy: [{ timestamp: "asc" }, { id: "asc" }]
  });
  eventsRaw.forEach((record: {
    id: string;
    matchId: string;
    type: string;
    timestamp: Date;
    actorId: string | null;
    payload: unknown;
  }, index: number) => {
    state = applyEvent(state, parseEventRecord(record, index + 1));
  });
  return state;
};

export const hydrateMatchState = async (
  app: FastifyInstance,
  params: { matchId: string; ruleset: Ruleset; content: ContentPack; seed: string }
) => {
  const { matchId, ruleset, content, seed } = params;
  const cached = await loadCachedState(app, matchId);
  if (cached) {
    return cached;
  }
  const players = await buildPlayers(app, matchId);
  const rebuilt = await rebuildStateFromEventLog(app, { matchId, ruleset, content, seed, players });
  await persistState(app, rebuilt);
  return rebuilt;
};

const withMatchLock = async <T>(
  app: FastifyInstance,
  matchId: string,
  fn: () => Promise<T>
): Promise<T> => {
  const key = lockKey(matchId);
  const token = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  let acquired = false;

  for (let attempt = 0; attempt < 15; attempt += 1) {
    const ok = await app.redis.set(key, token, "PX", 8000, "NX");
    if (ok === "OK") {
      acquired = true;
      break;
    }
    await sleep(35);
  }
  if (!acquired) {
    throw new Error("Match is busy, retry");
  }

  try {
    return await fn();
  } finally {
    await app.redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      1,
      key,
      token
    );
  }
};

export const submitMatchAction = async (
  app: FastifyInstance,
  params: {
    action: GameAction;
    ruleset: Ruleset;
    content: ContentPack;
    seed: string;
  }
) =>
  withMatchLock(app, params.action.matchId, async () => {
    const validatedAction = ActionSchema.parse(params.action);
    const cachedResponse = await app.redis.get(
      idemResponseKey(validatedAction.matchId, validatedAction.idempotencyKey)
    );
    if (cachedResponse) {
      return JSON.parse(cachedResponse) as {
        state: MatchState;
        events: EventLogEntry[];
        noop?: boolean;
      };
    }

    const existingAction = await app.prisma.action.findUnique({
      where: {
        matchId_idempotencyKey: {
          matchId: validatedAction.matchId,
          idempotencyKey: validatedAction.idempotencyKey
        }
      }
    });
    if (existingAction) {
      const state = await hydrateMatchState(app, {
        matchId: validatedAction.matchId,
        ruleset: params.ruleset,
        content: params.content,
        seed: params.seed
      });
      return { state, events: [], noop: true };
    }

    const state = await hydrateMatchState(app, {
      matchId: validatedAction.matchId,
      ruleset: params.ruleset,
      content: params.content,
      seed: params.seed
    });

    const output = applyAction(state, validatedAction, { ruleset: params.ruleset, content: params.content }, Date.now());

    if (!output.noop && output.events.length > 0) {
      await app.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        await tx.action.create({
          data: {
            matchId: validatedAction.matchId,
            actorId: validatedAction.actorId,
            type: validatedAction.type,
            idempotencyKey: validatedAction.idempotencyKey,
            timestamp: new Date(validatedAction.timestamp),
            payload: validatedAction.payload as unknown as object
          }
        });

        for (const event of output.events) {
          await tx.eventLog.create({
            data: {
              matchId: event.matchId,
              type: event.type,
              timestamp: new Date(event.serverTimestamp),
              actorId: event.actorPlayerId,
              payload: event as unknown as object
            }
          });

          if (event.type === "COIN_TX_POSTED") {
            const payload = event.payload as {
              playerId: string;
              amount: number;
              reason: string;
              timestamp: number;
            };
            await tx.coinLedger.create({
              data: {
                matchId: event.matchId,
                playerId: payload.playerId,
                amount: payload.amount,
                reason: payload.reason,
                timestamp: new Date(payload.timestamp),
                relatedEventId: event.id
              }
            });
          }
        }

        await tx.match.update({
          where: { id: validatedAction.matchId },
          data: {
            state: mapLifecycleToDbState(output.state.state),
            startAt:
              output.state.state === "ACTIVE"
                ? new Date()
                : undefined,
            endAt:
              output.state.state === "ENDED"
                ? new Date()
                : undefined
          }
        });
      });
    }

    await persistState(app, output.state);

    output.events.forEach((event) => {
      app.io.to(validatedAction.matchId).emit(`match:${validatedAction.matchId}:event`, event);
      app.io.to(validatedAction.matchId).emit("match_event", event);
    });
    app.io.to(validatedAction.matchId).emit(`match:${validatedAction.matchId}:state`, output.state);
    app.io.to(validatedAction.matchId).emit("match_state", output.state);

    const response = {
      state: output.state,
      events: output.events,
      noop: output.noop ?? false
    };
    await app.redis.set(
      idemResponseKey(validatedAction.matchId, validatedAction.idempotencyKey),
      JSON.stringify(response),
      "EX",
      60 * 60
    );
    return response;
  });

export const listEventsAfterSeq = async (
  app: FastifyInstance,
  params: { matchId: string; afterSeq: number }
) => {
  const rows = await app.prisma.eventLog.findMany({
    where: { matchId: params.matchId },
    orderBy: [{ timestamp: "asc" }, { id: "asc" }]
  });
  return rows
    .map((row: {
      id: string;
      matchId: string;
      type: string;
      timestamp: Date;
      actorId: string | null;
      payload: unknown;
    }, index: number) => parseEventRecord(row, index + 1))
    .filter((event: EventLogEntry) => event.seq > params.afterSeq);
};

export const appendAdminEvent = async (
  app: FastifyInstance,
  params: {
    matchId: string;
    actorPlayerId: string;
    idempotencyKey: string;
    type: EventLogEntry["type"];
    payload: Record<string, unknown>;
  }
) =>
  withMatchLock(app, params.matchId, async () => {
    const resources = await resolveMatchResources(app, params.matchId);
    const state = await hydrateMatchState(app, {
      matchId: params.matchId,
      ruleset: resources.ruleset,
      content: resources.content,
      seed: resources.match.seed
    });

    const event: EventLogEntry = {
      id: `evt_${params.matchId}_${state.audit.lastEventSeq + 1}`,
      matchId: params.matchId,
      seq: state.audit.lastEventSeq + 1,
      type: params.type,
      serverTimestamp: Date.now(),
      actorPlayerId: params.actorPlayerId,
      idempotencyKey: params.idempotencyKey,
      payload: params.payload
    };
    const nextState = applyEvent(state, event);

    await app.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.eventLog.create({
        data: {
          matchId: event.matchId,
          type: event.type,
          timestamp: new Date(event.serverTimestamp),
          actorId: event.actorPlayerId,
          payload: event as unknown as object
        }
      });
      if (event.type === "COIN_TX_POSTED") {
        const payload = event.payload as {
          playerId: string;
          amount: number;
          reason: string;
          timestamp: number;
        };
        await tx.coinLedger.create({
          data: {
            matchId: event.matchId,
            playerId: payload.playerId,
            amount: payload.amount,
            reason: payload.reason,
            timestamp: new Date(payload.timestamp),
            relatedEventId: event.id
          }
        });
      }
      await tx.match.update({
        where: { id: params.matchId },
        data: {
          state: mapLifecycleToDbState(nextState.state),
          endAt: nextState.state === "ENDED" ? new Date() : undefined
        }
      });
    });

    await persistState(app, nextState);
    app.io.to(params.matchId).emit(`match:${params.matchId}:event`, event);
    app.io.to(params.matchId).emit(`match:${params.matchId}:state`, nextState);
    return { state: nextState, event };
  });
