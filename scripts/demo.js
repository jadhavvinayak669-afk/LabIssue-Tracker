import { randomBytes } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import mongoose from "mongoose";
process.env.NODE_ENV = "test";
process.env.APP_URL = "http://127.0.0.1:3300";
process.env.SMTP_URL = "";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
const { connect, origin } = await import("../server/config/db.js");
const { sample } = await import("./sample.js");
const { default: app } = await import("../server/app.js");
const db = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ launchTimeout: 60000 }],
});
await connect(db.getUri("labissue_demo"));
const pw = randomBytes(14).toString("base64url");
await sample(pw);
const server = app.listen(3300, "127.0.0.1", () => {
  console.log("Temporary local demonstration only", origin);
  console.log(
    "Student isha@example.test | Technician rahul@example.test | Admin asha@example.test",
  );
  console.log("Temporary password for this run:", pw);
});
process.once("SIGINT", shutdown);
if (process.send) process.once("disconnect", shutdown);
async function shutdown() {
  server.close();
  await mongoose.disconnect();
  await db.stop();
}
