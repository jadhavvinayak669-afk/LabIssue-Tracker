import { env, connect } from "../server/config/db.js";
import mongoose from "mongoose";
import { sample } from "./sample.js";
try {
  if (
    env.NODE_ENV !== "development" ||
    !env.SEED_PASSWORD ||
    !new URL(env.MONGODB_URI).pathname.endsWith("_demo")
  )
    throw Error();
  await connect();
  await sample(env.SEED_PASSWORD);
  console.log("Created 30 computers and 32 demonstration tickets.");
} catch {
  console.error(
    "Use an empty development database ending in _demo and set SEED_PASSWORD (12–72 bytes).",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
