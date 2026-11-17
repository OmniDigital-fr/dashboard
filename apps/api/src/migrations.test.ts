import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import pg from "pg";
import "dotenv/config";
const exec = promisify(execFile);
test("migrations sur schéma isolé : installation, répétition et intégrité", async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const schema = "test_" + randomUUID().replaceAll("-", "");
  try {
    await db.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(process.env.DATABASE_URL!);
    url.searchParams.set("options", `-c search_path=${schema}`);
    const run = () =>
      exec(process.execPath, ["--import", "tsx", "scripts/migrate.ts"], {
        env: { ...process.env, DATABASE_URL: url.toString() },
      });
    await run();
    assert.equal(
      (
        await db.query(
          `SELECT count(*)::int AS count FROM "${schema}".omni_migrations`,
        )
      ).rows[0].count,
      1,
    );
    await run();
    assert.equal(
      (
        await db.query(
          `SELECT count(*)::int AS count FROM "${schema}".omni_migrations`,
        )
      ).rows[0].count,
      1,
    );
    await db.query(`UPDATE "${schema}".omni_migrations SET checksum='altered'`);
    await assert.rejects(run, /Migration modifiée après application/);
  } finally {
    await db.query(`DROP SCHEMA "${schema}" CASCADE`);
    await db.end();
  }
});
