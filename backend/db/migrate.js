import pg from "pg";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { Pool } = pg;
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(currentDir, "migrations");

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5000
});

const client = await pool.connect();

try {
  await client.query("SELECT pg_advisory_lock(73120411)");

  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(200) PRIMARY KEY,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const files = (await readdir(migrationsDir))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/i.test(name))
    .sort();

  if (files.length === 0) {
    throw new Error("No migration files found.");
  }

  console.log(`Found ${files.length} migration file(s).`);

  for (const file of files) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");

    const existing = await client.query(
      "SELECT checksum FROM schema_migrations WHERE version = $1",
      [file]
    );

    if (existing.rowCount > 0) {
      if (existing.rows[0].checksum.trim() !== checksum) {
        throw new Error(`Applied migration was modified: ${file}`);
      }

      console.log(`SKIP  ${file} — already applied.`);
      continue;
    }

    console.log(`APPLY ${file}`);

    await client.query("BEGIN");

    try {
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
        [file, checksum]
      );
      await client.query("COMMIT");
      console.log(`DONE  ${file}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }

  const result = await client.query(`
    SELECT version, applied_at
    FROM schema_migrations
    ORDER BY version
  `);

  console.log("\nMigration history:");
  for (const row of result.rows) {
    console.log(`${row.version} | ${row.applied_at.toISOString()}`);
  }

  console.log("\nMigration execution completed.");
} catch (error) {
  console.error("\nMigration failed:", error.message);
  process.exitCode = 1;
} finally {
  try {
    await client.query("SELECT pg_advisory_unlock(73120411)");
  } catch {
    // The connection may already have been lost.
  }

  client.release();
  await pool.end();
}