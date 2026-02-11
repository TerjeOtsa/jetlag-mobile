import { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../services/auth";

const bodySchema = z.object({
  matchId: z.string().optional(),
  kind: z.enum(["photo", "video", "qr", "proof"]),
  url: z.string().url(),
  mime: z.enum([
    "image/jpeg",
    "image/png",
    "image/webp",
    "video/mp4",
    "video/quicktime",
    "application/json"
  ])
});

export const uploadRoutes = async (app: FastifyInstance) => {
  app.post("/", { preHandler: requireAuth }, async (request, reply) => {
    const body = bodySchema.parse(request.body);
    const user = request.user as { userId?: string } | undefined;
    const userId = user?.userId;
    if (!userId) {
      return reply.code(401).send({ error: "Unauthorized" });
    }
    const upload = await app.prisma.upload.create({
      data: {
        matchId: body.matchId,
        userId,
        kind: body.kind,
        url: body.url,
        mime: body.mime
      }
    });
    return upload;
  });
};
