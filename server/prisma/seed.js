// Creates the first admin account from ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD.
// Safe to run more than once: an existing admin with that email is left unchanged.
// On Render this runs on every deploy; once an admin exists you may remove the ADMIN_* variables.
import "dotenv/config";
import bcrypt from "bcryptjs";
import { createPrismaClient } from "../src/lib/prisma.js";

const prisma = createPrismaClient();

async function main() {
  const name = process.env.ADMIN_NAME || "Admin";
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";

  if (!email || password.length < 8) {
    const admins = await prisma.admin.count();
    if (admins > 0) {
      console.log("ADMIN_EMAIL / ADMIN_PASSWORD not set and an admin already exists. Nothing changed.");
      return;
    }
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 8 characters), then run again.");
  }

  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin ${email} already exists. Nothing changed.`);
    return;
  }

  await prisma.admin.create({
    data: { name, email, passwordHash: await bcrypt.hash(password, 12) },
  });
  console.log(`Admin ${email} created.`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
