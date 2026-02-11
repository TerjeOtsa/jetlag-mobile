import { FastifyInstance } from "fastify";
import { ContentPackSchema } from "@transit/shared";
import { requireAuth } from "../services/auth";

export const contentPackRoutes = async (app: FastifyInstance) => {
  app.get("/", { preHandler: requireAuth }, async () => {
    return app.prisma.contentPack.findMany({ orderBy: { createdAt: "desc" } });
  });

  app.post("/", { preHandler: requireAuth }, async (request) => {
    const body = ContentPackSchema.parse(request.body);
    const pack = await app.prisma.contentPack.create({
      data: {
        name: body.name,
        data: body
      }
    });
    return pack;
  });
};