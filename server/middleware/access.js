import { z } from "zod";
import jwt from "jsonwebtoken";
import { User } from "../models/index.js";
import { env } from "../config/db.js";
export const fail = (status, message, extra) => {
  throw Object.assign(Error(message), { status, public: true, extra });
};
export const ok = (res, data, status = 200) =>
  res.status(status).json({ data });
export const id = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid identifier");
export const str = (max = 100, min = 1) => z.string().trim().min(min).max(max);
export const password = z
  .string()
  .min(12)
  .refine((v) => Buffer.byteLength(v) <= 72, "Maximum 72 bytes");
export const email = z.email().max(254).toLowerCase();
export const page = (q) =>
  z
    .object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(12),
    })
    .parse(q);
export function search(q, fields) {
  if (!q) return {};
  const regex = new RegExp(
    str(80)
      .parse(q)
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    "i",
  );
  return { $or: fields.map((k) => ({ [k]: regex })) };
}
export async function list(req, res, query, sort = { createdAt: -1 }) {
  const { page: p, limit } = page(req.query);
  const [total, items] = await Promise.all([
    query.model.countDocuments(query.getFilter()),
    query
      .sort({ ...sort, _id: -1 })
      .skip((p - 1) * limit)
      .limit(limit)
      .lean(),
  ]);
  ok(res, { items, total, page: p });
}
export async function auth(req, res, next) {
  let token;
  try {
    token = jwt.verify(req.cookies.session, env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch {
    fail(401, "Please sign in again.");
  }
  req.user = await User.findOne({
    _id: token.sub,
    version: token.v,
    isActive: true,
  });
  if (!req.user) fail(401, "Session expired.");
  next();
}
export const allow =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user.role) ? next() : fail(403, "Access denied.");
export const admin = allow("admin"),
  staff = allow("admin", "technician");
