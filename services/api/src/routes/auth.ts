import { FastifyInstance } from "fastify";
import "@fastify/jwt";
import { z } from "zod";
import { nanoid } from "nanoid";
import { config } from "../config";
import { requireAuth } from "../services/auth";

const requestSchema = z.object({
  email: z.string().email()
});

const verifySchema = z.object({
  token: z.string().min(8)
});

export const authRoutes = async (app: FastifyInstance) => {
  app.post("/request-link", async (request) => {
    const body = requestSchema.parse(request.body);
    const token = nanoid(32);
    const key = `magic:${token}`;
    await app.redis.set(key, body.email, "EX", config.MAGIC_LINK_TTL_MINUTES * 60);

    const magicLink = `${config.PUBLIC_APP_URL}/auth?token=${token}`;
    return { status: "sent", magicLink };
  });

  app.post("/verify", async (request, reply) => {
    const body = verifySchema.parse(request.body);
    const key = `magic:${body.token}`;
    const email = await app.redis.get(key);
    if (!email) {
      return reply.code(401).send({ error: "Invalid or expired token" });
    }
    await app.redis.del(key);

    const user = await app.prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        displayName: email.split("@")[0]
      }
    });

    const token = app.jwt.sign({ userId: user.id, email: user.email });
    return { token, user };
  });

  app.get("/me", { preHandler: requireAuth }, async (request, reply) => {
    const authUser = request.user as { userId?: string } | undefined;
    const userId = authUser?.userId;
    if (!userId) {
      return reply.code(401).send({ error: "Unauthorized" });
    }

    const user = await app.prisma.user.findUnique({
      where: { id: userId }
    });
    if (!user) {
      return reply.code(404).send({ error: "User not found" });
    }

    return user;
  });
};
