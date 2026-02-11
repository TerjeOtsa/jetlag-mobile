import { FastifyInstance } from "fastify";
import { requireAuth } from "../services/auth";

const toCsv = (rows: Record<string, unknown>[]) => {
  if (rows.length === 0) {
    return "";
  }
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((key) => JSON.stringify(row[key] ?? "")).join(","));
  }
  return lines.join("\n");
};

export const exportRoutes = async (app: FastifyInstance) => {
  app.get("/:matchId", { preHandler: requireAuth }, async (request, reply) => {
    const params = request.params as { matchId: string };
    const format = (request.query as { format?: string }).format ?? "json";

    const [match, eventsRaw, ledgerRaw, locationsRaw, actionsRaw] = await Promise.all([
      app.prisma.match.findUnique({ where: { id: params.matchId } }),
      app.prisma.eventLog.findMany({ where: { matchId: params.matchId } }),
      app.prisma.coinLedger.findMany({ where: { matchId: params.matchId } }),
      app.prisma.locationPing.findMany({ where: { matchId: params.matchId } }),
      app.prisma.action.findMany({ where: { matchId: params.matchId } })
    ]);
    const events = eventsRaw as Array<{ id: string; type: string; timestamp: Date; actorId: string | null; payload: unknown }>;
    const ledger = ledgerRaw as Array<{ id: string; playerId: string; amount: number; reason: string; timestamp: Date }>;
    const locations = locationsRaw as Array<{
      id: string;
      userId: string;
      lat: number;
      lon: number;
      accuracy: number;
      timestamp: Date;
      source: string;
      trustScore: number;
    }>;
    const actions = actionsRaw as Array<{
      id: string;
      actorId: string;
      type: string;
      idempotencyKey: string;
      timestamp: Date;
      payload: unknown;
    }>;

    if (format === "csv") {
      const csv = {
        events: toCsv(events.map((event) => ({
          id: event.id,
          type: event.type,
          timestamp: event.timestamp.toISOString(),
          actorId: event.actorId ?? "",
          payload: JSON.stringify(event.payload)
        }))),
        ledger: toCsv(ledger.map((entry) => ({
          id: entry.id,
          playerId: entry.playerId,
          amount: entry.amount,
          reason: entry.reason,
          timestamp: entry.timestamp.toISOString()
        }))),
        locations: toCsv(locations.map((ping) => ({
          id: ping.id,
          userId: ping.userId,
          lat: ping.lat,
          lon: ping.lon,
          accuracy: ping.accuracy,
          timestamp: ping.timestamp.toISOString(),
          source: ping.source,
          trustScore: ping.trustScore
        }))),
        actions: toCsv(actions.map((action) => ({
          id: action.id,
          actorId: action.actorId,
          type: action.type,
          idempotencyKey: action.idempotencyKey,
          timestamp: action.timestamp.toISOString(),
          payload: JSON.stringify(action.payload)
        })))
      };

      return reply
        .header("Content-Type", "application/json")
        .send(csv);
    }

    return {
      match,
      events,
      ledger,
      locations,
      actions
    };
  });
};
