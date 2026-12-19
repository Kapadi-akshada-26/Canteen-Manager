import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import apiRoutes from "./routes/index.js";
import { notFound, errorHandler } from "./middleware/error.js";

export const app = express();

// Render (and most hosts) put a proxy in front of the app: trust it so req.ip is the visitor's address
if (env.NODE_ENV === "production") app.set("trust proxy", 1);

// CLIENT_URL may list several sites separated by commas. A trailing "/" is ignored,
// because browsers send the origin without one.
const allowedOrigins = env.CLIENT_URL.split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(helmet());
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: "1mb" }));

app.use("/api", apiRoutes);

app.use(notFound);
app.use(errorHandler);
