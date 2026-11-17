import "dotenv/config";
import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("BEGIN");
  await db.query("SELECT pg_advisory_xact_lock(174821790)");
  await db.query(
    "CREATE TABLE IF NOT EXISTS omni_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const root = new URL("../prisma/migrations/", import.meta.url);
  const entries = (await readdir(root, { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const name of entries) {
    const sql = await readFile(new URL(`${name}/migration.sql`, root), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    const previous = await db.query(
      "SELECT checksum FROM omni_migrations WHERE name=$1",
      [name],
    );
    if (previous.rowCount) {
      if (previous.rows[0].checksum !== checksum)
        throw new Error(`Migration modifiée après application : ${name}`);
      continue;
    }
    await db.query(sql);
    await db.query(
      "INSERT INTO omni_migrations(name,checksum) VALUES ($1,$2)",
      [name, checksum],
    );
    console.log(`Migration appliquée : ${name}`);
  }
  await db.query("COMMIT");
  console.log("Base de données à jour.");
} catch (e) {
  await db.query("ROLLBACK");
  throw e;
} finally {
  await db.end();
}
