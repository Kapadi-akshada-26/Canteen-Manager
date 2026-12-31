import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

// Turns DATABASE_URL into options for the "mariadb" driver that Prisma 7 uses to reach MySQL.
// The same URL also works for the Prisma CLI (migrate), so SSL is read from Prisma's own
// URL parameter: ?sslaccept=strict (hosted databases such as TiDB Cloud need it).
export function connectionOptions(databaseUrl = process.env.DATABASE_URL) {
  const url = new URL(databaseUrl);
  const sslaccept = url.searchParams.get("sslaccept");

  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    connectionLimit: Number(process.env.DATABASE_POOL_SIZE || 5),
    // Hosted databases close idle connections (TiDB Cloud after 30 minutes), so drop them sooner
    idleTimeout: 300,
    ...(sslaccept
      ? { ssl: { rejectUnauthorized: sslaccept !== "accept_invalid_certs" } }
      : {
          // Needed for MySQL 8's default caching_sha2_password login over a non-SSL local connection
          allowPublicKeyRetrieval: true,
        }),
  };
}

export function createPrismaClient(databaseUrl = process.env.DATABASE_URL) {
  return new PrismaClient({ adapter: new PrismaMariaDb(connectionOptions(databaseUrl)) });
}

export const prisma = createPrismaClient();

// For transactions that lock a row and then read it or related rows. TiDB (the hosted database) otherwise
// reads what was there when the transaction began, so it would miss a change it had just waited for.
export const READ_LATEST = { isolationLevel: "ReadCommitted" };
