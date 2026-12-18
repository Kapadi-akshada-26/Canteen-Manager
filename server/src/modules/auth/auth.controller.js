import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";

// Used when the email is unknown, so a wrong email and a wrong password take the same time.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const publicAdmin = (a) => ({ id: a.id, name: a.name, email: a.email });

export async function login(req, res) {
  const { email, password } = req.valid.body;
  const admin = await prisma.admin.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !ok) {
    throw new AppError(401, "Invalid email or password");
  }
  const token = jwt.sign({ sub: String(admin.id) }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
  res.json({ token, admin: publicAdmin(admin) });
}

export async function me(req, res) {
  const admin = await prisma.admin.findUnique({ where: { id: req.admin.id } });
  if (!admin) throw new AppError(401, "Account no longer exists");
  res.json({ admin: publicAdmin(admin) });
}

// JWTs are stateless: the client deletes its token. This endpoint exists so the client has one place to call.
export async function logout(_req, res) {
  res.json({ message: "Logged out" });
}
