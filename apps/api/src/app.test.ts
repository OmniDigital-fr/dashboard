import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { createApp } from "./app.js";
import { createDb } from "./db.js";
import { hashPassword, verifyPassword } from "./password.js";
test("mot de passe salé et vérification constante", async () => {
  const a = await hashPassword("Une phrase de passe très longue");
  const b = await hashPassword("Une phrase de passe très longue");
  assert.notEqual(a, b);
  assert.equal(
    await verifyPassword("Une phrase de passe très longue", a),
    true,
  );
  assert.equal(await verifyPassword("incorrect", a), false);
});
test("authentification, sessions, CSRF et isolation réelle PostgreSQL", async (t) => {
  const db = createDb();
  const app = await createApp(db);
  const suffix = randomUUID();
  const origin = process.env.APP_ORIGIN || "http://localhost:5173";
  const password = randomUUID();
  let uid = "";
  let bid = "";
  let other = "";
  try {
    const u = await db.user.create({
      data: {
        email: `test-${suffix}@example.test`,
        name: "Test",
        passwordHash: await hashPassword(password),
      },
    });
    uid = u.id;
    const b = await db.brand.create({
      data: {
        name: `Test ${suffix}`,
        memberships: { create: { userId: uid, role: "MEMBER" } },
      },
    });
    bid = b.id;
    const foreign = await db.brand.create({
      data: { name: `Autre ${suffix}`, tasks: { create: { title: "Privée" } } },
      include: { tasks: true },
    });
    other = foreign.id;
    const login = async (p: string = password) =>
      app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: { origin },
        payload: { email: u.email, password: p },
      });
    await t.test("anonyme refusé", async () => {
      assert.equal((await app.inject("/api/brands")).statusCode, 401);
    });
    await t.test("mauvais mot de passe refusé", async () => {
      assert.equal((await login("incorrect")).statusCode, 401);
    });
    const res = await login();
    assert.equal(res.statusCode, 200);
    const cookie = res.cookies[0];
    assert.ok(res.headers["set-cookie"]?.toString().includes("HttpOnly"));
    assert.ok(
      res.headers["set-cookie"]?.toString().includes("SameSite=Strict"),
    );
    const headers = { origin, cookie: `${cookie.name}=${cookie.value}` };
    await t.test("token stocké sous forme de condensat", async () => {
      assert.ok(
        await db.session.findUnique({
          where: {
            id: createHash("sha256").update(cookie.value).digest("hex"),
          },
        }),
      );
      assert.equal(
        await db.session.findUnique({ where: { id: cookie.value } }),
        null,
      );
    });
    await t.test("liste limitée aux espaces autorisés", async () => {
      assert.deepEqual(
        (await app.inject({ url: "/api/brands", headers })).json(),
        [{ id: bid, name: b.name }],
      );
    });
    await t.test("lecture étrangère et création refusées", async () => {
      assert.equal(
        (await app.inject({ url: `/api/brands/${other}/dashboard`, headers }))
          .statusCode,
        403,
      );
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: `/api/brands/${other}/tasks`,
            headers,
            payload: { title: "Interdit" },
          })
        ).statusCode,
        403,
      );
    });
    await t.test("protection CSRF", async () => {
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: `/api/brands/${bid}/tasks`,
            headers: { ...headers, origin: "https://attacker.test" },
            payload: { title: "Interdit" },
          })
        ).statusCode,
        403,
      );
    });
    await t.test("validation et permissions", async () => {
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: `/api/brands/${bid}/tasks`,
            headers,
            payload: { title: " " },
          })
        ).statusCode,
        400,
      );
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: "/api/brands",
            headers,
            payload: { name: "Non autorisée" },
          })
        ).statusCode,
        403,
      );
    });
    await t.test(
      "création, persistance, modification et historique",
      async () => {
        const task = await app.inject({
          method: "POST",
          url: `/api/brands/${bid}/tasks`,
          headers,
          payload: { title: "Préparer le brief" },
        });
        assert.equal(task.statusCode, 201);
        assert.equal(
          (
            await app.inject({
              method: "PATCH",
              url: `/api/brands/${bid}/tasks/${task.json().id}`,
              headers,
              payload: { done: true },
            })
          ).statusCode,
          200,
        );
        const persisted = await db.task.findUniqueOrThrow({
          where: { id: task.json().id },
        });
        assert.equal(persisted.done, true);
        const dashboard = (
          await app.inject({ url: `/api/brands/${bid}/dashboard`, headers })
        ).json();
        assert.equal(dashboard.activities.length, 2);
      },
    );
    await t.test("identifiant de tâche étrangère refusé", async () => {
      assert.equal(
        (
          await app.inject({
            method: "PATCH",
            url: `/api/brands/${bid}/tasks/${foreign.tasks[0].id}`,
            headers,
            payload: { done: true },
          })
        ).statusCode,
        404,
      );
      assert.equal(
        (
          await db.task.findUniqueOrThrow({
            where: { id: foreign.tasks[0].id },
          })
        ).done,
        false,
      );
    });
    await t.test("session expirée refusée", async () => {
      await db.session.updateMany({
        where: { userId: uid },
        data: { expiresAt: new Date(0) },
      });
      assert.equal(
        (await app.inject({ url: "/api/me", headers })).statusCode,
        401,
      );
      await db.session.updateMany({
        where: { userId: uid },
        data: { expiresAt: new Date(Date.now() + 60000) },
      });
    });
    await t.test("déconnexion révoque le token", async () => {
      assert.equal(
        (await app.inject({ method: "POST", url: "/api/auth/logout", headers }))
          .statusCode,
        200,
      );
      assert.equal(
        (await app.inject({ url: "/api/me", headers })).statusCode,
        401,
      );
    });
    await t.test("limitation des connexions", async () => {
      for (let i = 0; i < 4; i++) await login("incorrect");
      assert.equal((await login("incorrect")).statusCode, 429);
    });
  } finally {
    if (uid) await db.user.delete({ where: { id: uid } });
    await db.brand.deleteMany({
      where: { id: { in: [bid, other].filter(Boolean) } },
    });
    await app.close();
  }
});
