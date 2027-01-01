import { env, origin, connect } from "./config/db.js";
import app from "./app.js";
if (!env.JWT_SECRET || env.JWT_SECRET.length < 32)
  throw Error("Set JWT_SECRET to at least 32 random characters.");
if (env.NODE_ENV === "production" && !origin.startsWith("https://"))
  throw Error("Production requires HTTPS APP_URL");
if (!env.MONGODB_URI) throw Error("Set MONGODB_URI");
app.listen(
  env.PORT || 3000,
  env.HOST || (env.RENDER ? "0.0.0.0" : "127.0.0.1"),
  () => console.log("LabIssue Tracker", origin),
);
async function start() {
  try {
    await connect();
    console.log("MongoDB ready");
  } catch {
    console.warn(
      "Database unavailable. Check Atlas access and configuration. Retrying in 15 seconds.",
    );
    setTimeout(start, 15000);
  }
}
start();
