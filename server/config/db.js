import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config({ quiet: true });
export const env = process.env;
export const origin = new URL(
  env.APP_URL || env.RENDER_EXTERNAL_URL || "http://localhost:3000",
).origin;
export async function connect(uri = env.MONGODB_URI) {
  if (!uri) throw Error("Set MONGODB_URI");
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 7000,
    bufferCommands: false,
    autoIndex: false,
  });
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.createIndexes()),
  );
}
