import { env } from "./config/env.js";
import { app } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { startScheduleRunner } from "./modules/schedules/schedules.service.js";

async function start() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log("Connected to MySQL");
  } catch (err) {
    console.error("Could not connect to the database. Check DATABASE_URL (server/.env on your PC, Environment on Render) and that the database is running.");
    console.error(err.message);
    process.exit(1);
  }

  const server = app.listen(env.PORT, () => {
    console.log(`MealFlow API running on http://localhost:${env.PORT}`);
  });

  const stopScheduleRunner = startScheduleRunner();

  const shutdown = async () => {
    stopScheduleRunner();
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start();
