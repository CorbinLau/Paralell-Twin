import { Pool } from "pg";

const poolStore = globalThis as typeof globalThis & { __parallelTwinPool?: Pool };

export function getDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error("Persistent database is not configured.");
  }

  if (!poolStore.__parallelTwinPool) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
    pool.on("error", () => console.error("Database connection pool error."));
    poolStore.__parallelTwinPool = pool;
  }

  return poolStore.__parallelTwinPool;
}