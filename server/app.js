import { origin, env } from "./config/db.js";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { ZodError } from "zod";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import api from "./routes/api.js";
import { fail } from "./middleware/access.js";
const app = express();
app.get("/healthz", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2500 });
      return res.json({ status: "ready" });
    }
  } catch {
    // Connection errors must not expose database details.
  }
  res.status(503).json({ status: "unavailable" });
});
const secure = origin.startsWith("https:");
if (env.TRUST_PROXY_HOPS) app.set("trust proxy", Number(env.TRUST_PROXY_HOPS));
app.use(
  helmet({
    strictTransportSecurity: secure,
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": secure ? [] : null,
        "script-src": ["'self'"],
        "object-src": ["'none'"],
        "frame-ancestors": ["'none'"],
      },
    },
  }),
);
app.use(
  "/api",
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      !secure &&
      req.headers.host !== new URL(origin).host &&
      env.NODE_ENV !== "test"
    )
      fail(403, "Invalid host.");
    if (req.headers.origin && req.headers.origin !== origin)
      fail(403, "Cross-origin access denied.");
    if (req.method !== "GET" && req.headers["x-labissue"] !== "1")
      fail(403, "Missing request header.");
    if (mongoose.connection.readyState !== 1)
      fail(503, "Database temporarily unavailable. Please retry shortly.");
    next();
  },
  rateLimit({
    windowMs: 60000,
    limit: 240,
    message: { error: "Too many requests. Try again in a minute." },
  }),
  cookieParser(),
  express.json({ limit: "64kb" }),
  api,
  () => fail(404, "Unknown endpoint."),
);
for (const [name, path] of Object.entries({
  bootstrap: "bootstrap/dist",
  icons: "bootstrap-icons/font",
  chart: "chart.js/dist",
  fonts: "@fontsource-variable/manrope/files",
}))
  app.use("/vendor/" + name, express.static("node_modules/" + path));
app.use(express.static("client"));
app.use((e, req, res, next) => {
  if (res.headersSent) return res.destroy();
  let status = 500,
    error = "Service error. Please try again.";
  if (e.public) {
    status = e.status;
    error = e.message;
  } else if (e instanceof ZodError) {
    status = 400;
    error = e.issues.map((x) => x.path.join(".") + " " + x.message).join(", ");
  } else if (e.code === 11000 || e.name === "VersionError") {
    status = 409;
    error =
      "Duplicate record or concurrent change. Check the details and refresh.";
  } else if (e.name === "MulterError" || e.status === 413) {
    status = 413;
    error = "Choose one image up to 5 MB.";
  } else if (e.status === 400 || e.name === "CastError") {
    status = 400;
    error = "Invalid request.";
  } else if (e.name?.includes("Mongo") || e.name === "MongooseError") {
    status = 503;
    error = "Database unavailable. Try again shortly.";
  }
  if (status >= 500) console.warn("Request failed", e.name, status);
  res.status(status).json({ error, ...e.extra });
});
export default app;
