import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { loginSchema } from "./auth.schema.js";
import { login, me, logout } from "./auth.controller.js";

const router = Router();

// 10 failed tries per 15 minutes for each IP address and email; a successful login clears it
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => `${req.ip}|${String(req.body?.email ?? "").trim().toLowerCase()}`,
  skipSuccessful: true,
  message: "Too many login attempts. Wait 15 minutes and try again.",
});

router.post("/login", loginLimit, validate({ body: loginSchema }), login);
router.get("/me", requireAuth, me);
router.post("/logout", requireAuth, logout);

export default router;
