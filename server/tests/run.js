// Runs the API test suite against a separate, throw-away database.
//   1. Reads TEST_DATABASE_URL from server/.env (its database name must contain "test")
//   2. Deletes and re-creates that database, then applies every migration to it
//   3. Creates a test admin and runs tests/*.test.js against the real API
// Your normal DATABASE_URL database is never touched.
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import bcrypt from "bcryptjs";
import { TEST_ADMIN } from "./helpers.js";

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) {
  console.error('Add TEST_DATABASE_URL to server/.env, for example:\n  TEST_DATABASE_URL="mysql://root:YOUR_PASSWORD@localhost:3306/mealflow_test"');
  process.exit(1);
}
const dbName = decodeURIComponent(new URL(testUrl).pathname.replace(/^\//, ""));
if (!/test/i.test(dbName) || !/^[A-Za-z0-9_]+$/.test(dbName)) {
  console.error(`TEST_DATABASE_URL must point to a database whose name contains "test" (got "${dbName}"). It is deleted on every run.`);
  process.exit(1);
}
if (process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).pathname === new URL(testUrl).pathname
    && new URL(process.env.DATABASE_URL).host === new URL(testUrl).host) {
  console.error("TEST_DATABASE_URL must be a different database from DATABASE_URL.");
  process.exit(1);
}

// Loaded only now: src/lib/prisma.js connects using DATABASE_URL as soon as it is imported
process.env.DATABASE_URL = testUrl;
const { createPrismaClient } = await import("../src/lib/prisma.js");

const env = { ...process.env, DATABASE_URL: testUrl, NODE_ENV: "test" };
const run = (args) => {
  const r = spawnSync(process.execPath, args, { cwd: serverDir, env, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

// 1. Fresh database
const serverUrl = new URL(testUrl);
serverUrl.pathname = "/";
const admin = createPrismaClient(serverUrl.toString());
await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS \`${dbName}\``);
await admin.$executeRawUnsafe(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
await admin.$disconnect();
console.log(`Test database ${dbName} re-created.`);

// 2. Migrations, using the Prisma CLI from node_modules (works the same on Windows and Linux)
run([path.join(serverDir, "node_modules/prisma/build/index.js"), "migrate", "deploy"]);

// 3. Test admin
const db = createPrismaClient(testUrl);
await db.admin.create({
  data: { name: "Test Admin", email: TEST_ADMIN.email, passwordHash: await bcrypt.hash(TEST_ADMIN.password, 4) },
});
await db.$disconnect();

// 4. Tests, one file at a time so their data doesn't interleave
const files = readdirSync(path.join(serverDir, "tests"))
  .filter((f) => f.endsWith(".test.js"))
  .sort()
  .map((f) => path.join("tests", f));
run(["--test", "--test-concurrency=1", ...process.argv.slice(2), ...files]);
