import fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import jwt from "@fastify/jwt";
import { Server as SocketIOServer } from "socket.io";
import { PrismaClient } from "@prisma/client";
import Redis from "ioredis";
import { config } from "./config";
import { logger } from "./utils/logger";
import { authRoutes } from "./routes/auth";
import { lobbyRoutes } from "./routes/lobbies";
import { matchRoutes } from "./routes/matches";
import { actionRoutes } from "./routes/actions";
import { exportRoutes } from "./routes/export";
import { uploadRoutes } from "./routes/uploads";
import { locationRoutes } from "./routes/locations";
import { metricsRoutes } from "./routes/metrics";
import { rulesetRoutes } from "./routes/rulesets";
import { contentPackRoutes } from "./routes/contentPacks";

const prisma = new PrismaClient();
const redis = new Redis(config.REDIS_URL);

const app = fastify({ logger });

const io = new SocketIOServer(app.server, {
  cors: {
    origin: "*"
  }
});

app.decorate("prisma", prisma);
app.decorate("redis", redis);
app.decorate("io", io);

app.register(cors, { origin: true, credentials: true });
app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
app.register(jwt, { secret: config.JWT_SECRET });


app.addHook("onClose", (_instance, done) => {
  io.close();
  done();
});

app.get("/health", async () => ({ status: "ok" }));

app.register(authRoutes, { prefix: "/auth" });
app.register(lobbyRoutes, { prefix: "/lobbies" });
app.register(matchRoutes, { prefix: "/matches" });
app.register(actionRoutes, { prefix: "/actions" });
app.register(exportRoutes, { prefix: "/export" });
app.register(uploadRoutes, { prefix: "/uploads" });
app.register(locationRoutes);
app.register(metricsRoutes, { prefix: "/metrics" });
app.register(rulesetRoutes, { prefix: "/rulesets" });
app.register(contentPackRoutes, { prefix: "/content-packs" });

app.ready().then(() => {
  io.on("connection", (socket) => {
    logger.info({ id: socket.id }, "socket connected");
    socket.on("join_match", async (matchId: string) => {
      socket.join(matchId);
      socket.join(`match:${matchId}`);
      const cached = await app.redis.get(`match_state:${matchId}`);
      if (cached) {
        socket.emit(`match:${matchId}:state`, JSON.parse(cached));
        socket.emit("match_state", JSON.parse(cached));
      }
      io.to(`match:${matchId}`).emit(`match:${matchId}:presence`, {
        socketId: socket.id,
        status: "online"
      });
    });
    socket.on("leave_match", (matchId: string) => {
      socket.leave(matchId);
      socket.leave(`match:${matchId}`);
    });
    socket.on("disconnect", () => {
      logger.info({ id: socket.id }, "socket disconnected");
    });
  });
});

const start = async () => {
  try {
    await app.listen({ port: config.PORT, host: "0.0.0.0" });
    logger.info(`API listening on ${config.PORT}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

start();
