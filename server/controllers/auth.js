import { z } from "zod";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { createHash, randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { User, settings, roles } from "../models/index.js";
import { env, origin } from "../config/db.js";
import { str, email, password, ok, fail } from "../middleware/access.js";
const cookie = {
  httpOnly: true,
  sameSite: "lax",
  secure: origin.startsWith("https:"),
  path: "/",
};
export const personal = { name: str(), department: str().optional() };
export const code = str(40)
  .regex(/^[a-zA-Z0-9_-]+$/)
  .toUpperCase();
export async function createUser(body, privileged = false) {
  const role = privileged ? z.enum(roles).parse(body?.role) : "student";
  const fields =
    role === "student" ? { rollNumber: code } : { employeeId: code };
  const { password: pw, ...values } = z
    .strictObject({
      ...personal,
      email,
      password,
      ...fields,
      ...(privileged ? { role: z.enum(roles) } : {}),
    })
    .parse(body);
  return User.create({
    ...values,
    role,
    passwordHash: await bcrypt.hash(pw, 12),
  });
}
export async function register(req, res) {
  if (!(await settings()).registration)
    fail(403, "Registration is currently closed.");
  const u = await createUser(req.body);
  ok(res, { id: u.id }, 201);
}
const dummy = bcrypt.hashSync(randomBytes(24).toString("hex"), 12);
export async function login(req, res) {
  const b = z
    .strictObject({
      email,
      password: z.string().min(1).max(100),
      role: z.enum(roles).optional(),
    })
    .parse(req.body);
  const u = await User.findOne({ email: b.email }).select("+passwordHash");
  if (
    Buffer.byteLength(b.password) > 72 ||
    !(await bcrypt.compare(b.password, u?.passwordHash || dummy)) ||
    !u?.isActive
  )
    fail(401, "Invalid credentials or inactive account.");
  if (b.role && b.role !== u.role)
    fail(
      401,
      "This account uses a different role. Check your selection and try again.",
    );
  const token = jwt.sign({ v: u.version }, env.JWT_SECRET, {
    subject: u.id,
    expiresIn: "8h",
  });
  res.cookie("session", token, { ...cookie, maxAge: 28800000 });
  ok(res, { role: u.role });
}
export async function logout(req, res) {
  res.clearCookie("session", cookie);
  await User.updateOne({ _id: req.user.id }, { $inc: { version: 1 } });
  ok(res, true);
}
const digest = (s) => createHash("sha256").update(s).digest("hex");
export async function forgot(req, res) {
  const address = email.parse(req.body?.email);
  if (!env.SMTP_URL || !env.MAIL_FROM)
    fail(
      503,
      "Email recovery is unavailable. Contact your lab administrator for a password reset.",
    );
  const token = randomBytes(32).toString("hex");
  const u = await User.findOneAndUpdate(
    { email: address, isActive: true },
    { resetHash: digest(token), resetExpires: new Date(Date.now() + 900000) },
  );
  if (u)
    nodemailer
      .createTransport(env.SMTP_URL)
      .sendMail({
        to: address,
        from: env.MAIL_FROM,
        subject: "LabIssue Tracker password reset",
        text:
          "Open this link within 15 minutes: " + origin + "/#reset/" + token,
      })
      .catch(() => console.warn("Recovery message delivery failed"));
  ok(res, true);
}
export async function reset(req, res) {
  const b = z.strictObject({ password, token: str(64, 64) }).parse(req.body);
  const u = await User.findOneAndUpdate(
    {
      resetHash: digest(b.token),
      resetExpires: { $gt: new Date() },
      isActive: true,
    },
    {
      $set: { passwordHash: await bcrypt.hash(b.password, 12) },
      $inc: { version: 1 },
      $unset: { resetHash: 1, resetExpires: 1 },
    },
  );
  if (!u) fail(400, "Invalid or expired link.");
  ok(res, true);
}
export async function profile(req, res) {
  const b = z
    .strictObject({
      ...personal,
      currentPassword: z.string().optional(),
      password: password.optional(),
    })
    .parse(req.body);
  const u = await User.findById(req.user.id).select("+passwordHash");
  if (b.password) {
    if (!(await bcrypt.compare(b.currentPassword || "", u.passwordHash)))
      fail(400, "Incorrect current password.");
    u.passwordHash = await bcrypt.hash(b.password, 12);
    u.version++;
    u.resetHash = undefined;
    u.resetExpires = undefined;
  }
  u.name = b.name;
  u.department = b.department;
  await u.save();
  ok(res, true);
}
