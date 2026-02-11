import "fastify";
import "@fastify/jwt";
import type { PrismaClient } from "@prisma/client";
import type Redis from "ioredis";
import type { Server as SocketIOServer } from "socket.io";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
    redis: Redis;
    io: SocketIOServer;
    jwt: {
      sign(payload: { userId: string; email: string }): string;
    };
  }

  interface FastifyRequest {
    user?: { userId: string; email: string };
    jwtVerify(): Promise<{ userId: string; email: string }>;
  }
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { userId: string; email: string };
    user: { userId: string; email: string };
  }
}
