import { FastifyInstance } from "fastify";
import { z } from "zod";
import { RulesetSchema } from "@transit/shared";
import { requireAuth } from "../services/auth";

const createSchema = z.object({
  name: z.string().min(3),
  version: z.number().int().min(1).default(1),
  mode: z.enum(["tag_across_transit", "hide_seek", "classic_tag"]),
  tagAcrossTransit: z.unknown().optional(),
  hideSeek: z.unknown().optional(),
  classicTag: z.unknown().optional()
}).superRefine((value, ctx) => {
  const validation = RulesetSchema.safeParse({
    id: "draft",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...value
  });
  if (!validation.success) {
    for (const issue of validation.error.issues) {
      ctx.addIssue(issue);
    }
  }
});

export const rulesetRoutes = async (app: FastifyInstance) => {
  app.get("/", { preHandler: requireAuth }, async () => {
    return app.prisma.ruleset.findMany({ orderBy: { updatedAt: "desc" } });
  });

  app.post("/", { preHandler: requireAuth }, async (request) => {
    const body = createSchema.parse(request.body);
    const ruleset = await app.prisma.ruleset.create({
      data: {
        name: body.name,
        version: body.version,
        mode: body.mode,
        data: body
      }
    });
    return ruleset;
  });
};
