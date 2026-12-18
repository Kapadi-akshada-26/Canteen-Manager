import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import apiRoutes from "./routes/index.js";
import { notFound, errorHandler } from "./middleware/error.js";

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL.split(",").map((s) => s.trim()) }));
app.use(express.json({ limit: "1mb" }));

app.use("/api", apiRoutes);

app.use(notFound);
app.use(errorHandler);
