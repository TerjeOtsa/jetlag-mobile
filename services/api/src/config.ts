import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string(),
  REDIS_URL: z.string().default("redis://redis:6379"),
  JWT_SECRET: z.string().default("dev_secret_change_me"),
  MAGIC_LINK_TTL_MINUTES: z.coerce.number().default(15),
  PUBLIC_APP_URL: z.string().default("http://localhost:19006"),
  OBJECT_STORE_ENDPOINT: z.string().default("http://minio:9000"),
  OBJECT_STORE_ACCESS_KEY: z.string().default("minioadmin"),
  OBJECT_STORE_SECRET_KEY: z.string().default("minioadmin"),
  OBJECT_STORE_BUCKET: z.string().default("uploads")
});

export const config = envSchema.parse(process.env);