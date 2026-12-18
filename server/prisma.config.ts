import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.js",
  },
  datasource: {
    // Read directly (not env()) so `npm install` / `prisma generate` work before .env exists
    url: process.env.DATABASE_URL ?? "",
  },
});
