import { AppError } from "../utils/AppError.js";

// Small in-memory limiter for the login route, so passwords can't be guessed at speed.
// One server instance is enough for this app; counts reset when the server restarts.
// With skipSuccessful, a request that succeeds clears the count, so only failures add up.
export function rateLimit({ windowMs, max, key = (req) => req.ip, message, skipSuccessful = false }) {
  const hits = new Map();

  // Forget expired entries now and then so the map doesn't grow forever
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(k, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.set("Retry-After", String(retryAfter));
      return next(new AppError(429, message ?? `Too many attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s).`));
    }
    if (skipSuccessful) {
      res.on("finish", () => {
        if (res.statusCode < 400) hits.delete(k);
      });
    }
    next();
  };
}
