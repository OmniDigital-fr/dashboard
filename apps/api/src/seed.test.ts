import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import pg from "pg";
import "dotenv/config";
const exec = promisify(execFile);
test("initialisation admin : quatre marques et refus de réinitialisation", async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const name = "seed_" + randomUUID().replaceAll("-", "");
  await db.query(`CREATE DATABASE "${name}"`);
  try {
    const url = new URL(process.env.DATABASE_URL!);
    url.pathname = `/${name}`;
    const vars = {
      ...process.env,
      DATABASE_URL: url.toString(),
      ADMIN_EMAIL: `seed-${randomUUID()}@example.test`,
      ADMIN_PASSWORD: randomUUID(),
    };
    await exec(process.execPath, ["--import", "tsx", "scripts/migrate.ts"], {
      env: vars,
    });
    await exec(process.execPath, ["--import", "tsx", "prisma/seed.ts"], {
      env: vars,
    });
    const isolated = new pg.Client({ connectionString: url.toString() });
    await isolated.connect();
    try {
      assert.equal(
        (await isolated.query('SELECT count(*)::int AS count FROM "Brand"'))
          .rows[0].count,
        4,
      );
      assert.equal(
        (
          await isolated.query(
            `SELECT count(*)::int AS count FROM "Membership" WHERE role='ADMIN'`,
          )
        ).rows[0].count,
        4,
      );
    } finally {
      await isolated.end();
    }
    await assert.rejects(
      exec(process.execPath, ["--import", "tsx", "prisma/seed.ts"], {
        env: vars,
      }),
      /Initialisation refusée/,
    );
  } finally {
    await db.query(`DROP DATABASE "${name}"`);
    await db.end();
  }
});
