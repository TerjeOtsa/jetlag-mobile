import { FastifyInstance } from "fastify";

export const metricsRoutes = async (app: FastifyInstance) => {
  app.get("/", async () => {
    const [matchCount, eventCount, pingCount] = await Promise.all([
      app.prisma.match.count(),
      app.prisma.eventLog.count(),
      app.prisma.locationPing.count()
    ]);
    return {
      matchCount,
      eventCount,
      pingCount,
      timestamp: new Date().toISOString()
    };
  });
};