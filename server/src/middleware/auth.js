import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

// Requires "Authorization: Bearer <token>" and puts the admin id on req.admin.
export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return next(new AppError(401, "Not logged in"));
  }
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    req.admin = { id: Number(payload.sub) };
    next();
  } catch {
    next(new AppError(401, "Session expired, please log in again"));
  }
}
