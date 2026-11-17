import Fastify, { type FastifyRequest, type FastifyReply } from "fastify";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { createDb } from "./db.js";
import { taskService } from "./modules/tasks/service.js";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { hashPassword, verifyPassword } from "./password.js";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export async function createApp(db = createDb()) {
  const tasks = taskService(db);
  const app = Fastify({
    logger: {
      redact: [
        "req.headers.cookie",
        "req.headers.authorization",
        "body.password",
      ],
    },
    bodyLimit: 16384,
  });
  const origin = process.env.APP_ORIGIN || "http://localhost:5173";
  if (process.env.NODE_ENV === "production" && !origin.startsWith("https://"))
    throw new Error("APP_ORIGIN HTTPS requis");
  await app.register(cookie);
  await app.register(helmet);
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
  const dummy = await hashPassword(randomBytes(32).toString("hex"));
  app.addHook("onRequest", async (req, reply) => {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin !== origin
    )
      return reply.code(403).send({ message: "Origine non autorisée" });
  });
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof z.ZodError)
      return reply.code(400).send({ message: "Données invalides" });
    const status =
      typeof err === "object" && err && "statusCode" in err
        ? Number(err.statusCode)
        : 500;
    if (status >= 500) req.log.error(err);
    reply
      .code(status)
      .send({ message: status >= 500 ? "Erreur interne" : "Requête refusée" });
  });
  async function user(req: FastifyRequest, reply: FastifyReply) {
    const token = req.cookies.omni_session;
    if (!token) {
      reply.code(401).send({ message: "Connexion requise" });
      return null;
    }
    const session = await db.session.findUnique({
      where: { id: digest(token) },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    if (!session || session.expiresAt < new Date()) {
      reply.code(401).send({ message: "Session expirée" });
      return null;
    }
    return session.user;
  }
  async function access(req: FastifyRequest, reply: FastifyReply) {
    const u = await user(req, reply);
    if (!u) return null;
    const m = await db.membership.findUnique({
      where: {
        userId_brandId: {
          userId: u.id,
          brandId: (req.params as { brandId: string }).brandId,
        },
      },
    });
    if (!m) {
      reply.code(403).send({ message: "Accès à cette marque refusé" });
      return null;
    }
    return { u, m };
  }
  app.get("/api/health", async () => {
    await db.$queryRaw`SELECT 1`;
    return { status: "ok" };
  });
  app.post(
    "/api/auth/login",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const input = z
        .object({
          email: z.email().transform((v) => v.toLowerCase()),
          password: z.string().min(1).max(256),
        })
        .parse(req.body);
      const u = await db.user.findUnique({ where: { email: input.email } });
      const valid = await verifyPassword(
        input.password,
        u?.passwordHash || dummy,
      );
      if (!u || !valid)
        return reply.code(401).send({ message: "Identifiants incorrects" });
      const token = randomBytes(32).toString("hex");
      await db.$transaction(async (tx) => {
        if (req.cookies.omni_session)
          await tx.session.deleteMany({
            where: { id: digest(req.cookies.omni_session) },
          });
        await tx.session.deleteMany({
          where: { expiresAt: { lt: new Date() } },
        });
        await tx.session.create({
          data: {
            id: digest(token),
            userId: u.id,
            expiresAt: new Date(Date.now() + 8 * 3600000),
          },
        });
      });
      reply.setCookie("omni_session", token, {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 8 * 3600,
      });
      return { id: u.id, name: u.name, email: u.email };
    },
  );
  app.post("/api/auth/logout", async (req, reply) => {
    if (req.cookies.omni_session)
      await db.session.deleteMany({
        where: { id: digest(req.cookies.omni_session) },
      });
    reply.clearCookie("omni_session", { path: "/" });
    return { ok: true };
  });
  app.get("/api/me", async (req, reply) => {
    const u = await user(req, reply);
    if (u) return u;
  });
  app.get("/api/brands", async (req, reply) => {
    const u = await user(req, reply);
    if (u)
      return db.brand.findMany({
        where: { memberships: { some: { userId: u.id } } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });
  });
  app.post("/api/brands", async (req, reply) => {
    const u = await user(req, reply);
    if (!u) return;
    const admin = await db.membership.findFirst({
      where: { userId: u.id, role: "ADMIN" },
    });
    if (!admin)
      return reply.code(403).send({ message: "Administration requise" });
    const { name } = z
      .object({ name: z.string().trim().min(2).max(100) })
      .parse(req.body);
    if (await db.brand.findUnique({ where: { name } }))
      return reply.code(409).send({ message: "Cette marque existe déjà" });
    return reply.code(201).send(
      await db.brand.create({
        data: {
          name,
          memberships: { create: { userId: u.id, role: "ADMIN" } },
          activities: { create: { actorId: u.id, message: "Espace créé" } },
        },
        select: { id: true, name: true },
      }),
    );
  });
  app.get("/api/brands/:brandId/dashboard", async (req, reply) => {
    if (!(await access(req, reply))) return;
    const { brandId } = req.params as { brandId: string };
    return tasks.dashboard(brandId);
  });
  app.post("/api/brands/:brandId/tasks", async (req, reply) => {
    const a = await access(req, reply);
    if (!a) return;
    const { brandId } = req.params as { brandId: string };
    const { title } = z
      .object({ title: z.string().trim().min(1).max(200) })
      .parse(req.body);
    return reply.code(201).send(await tasks.create(brandId, a.u.id, title));
  });
  app.patch("/api/brands/:brandId/tasks/:id", async (req, reply) => {
    const a = await access(req, reply);
    if (!a) return;
    const { brandId, id } = req.params as { brandId: string; id: string };
    const { done } = z.object({ done: z.boolean() }).parse(req.body);
    const result = await tasks.setDone(brandId, a.u.id, id, done);
    if (!result.count)
      return reply.code(404).send({ message: "Tâche introuvable" });
    return { ok: true };
  });
  app.addHook("onClose", async () => db.$disconnect());
  return app;
}
