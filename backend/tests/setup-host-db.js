const raw = process.env.DATABASE_URL;

if (!raw) {
  throw new Error("DATABASE_URL was not loaded from the root environment file.");
}

const databaseUrl = new URL(raw);

// Docker service names resolve inside Docker, not from Windows host processes.
if (databaseUrl.hostname === "postgres") {
  databaseUrl.hostname = "127.0.0.1";
  databaseUrl.port = process.env.TRIPSPHERE_TEST_DB_PORT || "55435";
}

process.env.DATABASE_URL = databaseUrl.toString();
