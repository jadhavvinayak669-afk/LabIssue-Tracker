import { connect, env } from "../server/config/db.js";
import { User } from "../server/models/index.js";
import { createUser } from "../server/controllers/auth.js";
import mongoose from "mongoose";
try {
  await connect();
  if (await User.exists({ role: "admin" })) throw Error();
  await createUser(
    {
      name: env.ADMIN_NAME,
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
      employeeId: env.ADMIN_ID,
      role: "admin",
    },
    true,
  );
  console.log("Administrator created.");
} catch {
  console.error(
    "Check connection, ADMIN_NAME, ADMIN_EMAIL, ADMIN_ID, ADMIN_PASSWORD and ensure no admin exists.",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
