import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { loginSchema } from "./auth.schema.js";
import { login, me, logout } from "./auth.controller.js";

const router = Router();

router.post("/login", validate({ body: loginSchema }), login);
router.get("/me", requireAuth, me);
router.post("/logout", requireAuth, logout);

export default router;
