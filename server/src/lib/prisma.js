import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

// Prisma 7 talks to MySQL through a JavaScript driver (the "mariadb" package, which also supports MySQL 8).
export function createPrismaClient(databaseUrl = process.env.DATABASE_URL) {
  const url = new URL(databaseUrl);
  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    connectionLimit: 5,
    // Needed for MySQL 8's default caching_sha2_password login over a non-SSL local connection
    allowPublicKeyRetrieval: true,
  });
  return new PrismaClient({ adapter });
}

export const prisma = createPrismaClient();
