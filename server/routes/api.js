import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import {
  auth,
  admin,
  staff,
  allow,
  id,
  list,
  ok,
} from "../middleware/access.js";
import * as a from "../controllers/auth.js";
import * as r from "../controllers/resources.js";
import * as i from "../controllers/issues.js";
import { stats, overview } from "../controllers/analytics.js";
import { User, Lab, Computer, Notice, settings } from "../models/index.js";
const api = Router();
api.param("id", (req, res, next, v) => {
  id.parse(v);
  next();
});
const limit = rateLimit({
  windowMs: 900000,
  limit: 12,
  skipSuccessfulRequests: true,
  message: { error: "Too many attempts. Try again in 15 minutes." },
});
const signupLimit = rateLimit({
  windowMs: 900000,
  limit: 10,
  message: { error: "Please try again later." },
});
api.get("/stats", stats);
api.post("/auth/login", limit, a.login);
api.post("/auth/register", signupLimit, a.register);
api.post("/auth/forgot", signupLimit, a.forgot);
api.post("/auth/reset", limit, a.reset);
api.use(auth);
api.get("/auth/me", (req, res) => ok(res, req.user));
api.post("/auth/logout", a.logout);
api.put("/auth/me", a.profile);
api.get("/settings", async (req, res) => ok(res, await settings()));
api.put("/settings", admin, r.updateSettings);
api.get("/users", admin, r.users);
api.post("/users", admin, r.addUser);
api.get("/users/:id", admin, async (req, res) =>
  ok(res, r.found(await User.findById(req.params.id))),
);
api.put("/users/:id", admin, r.editUser);
api.patch("/users/:id/active", admin, r.editUser);
api.get("/labs", r.labs);
api.post("/labs", admin, r.save(Lab));
api.put("/labs/:id", admin, r.save(Lab));
api.delete("/labs/:id", admin, r.removeLab);
api.get("/computers", r.computers);
api.post("/computers", admin, r.save(Computer));
api.put("/computers/:id", admin, r.save(Computer));
api.get("/computers/qr/:identifier", r.lookup);
api.get("/computers/:id/qr", admin, r.qr);
api.get("/computers/:id/history", staff, r.maintenance);
api.get("/maintenance", staff, r.maintenance);
api.get("/issues", i.issues);
api.post(
  "/issues",
  allow("student"),
  rateLimit({
    windowMs: 60000,
    limit: 10,
    keyGenerator: (req) => req.user.id,
    message: { error: "Wait a minute before submitting another issue." },
  }),
  multer({
    limits: {
      fileSize: 5 * 1024 * 1024,
      files: 1,
      fields: 10,
      fieldSize: 16000,
    },
  }).single("photo"),
  i.report,
);
api.get("/issues/export", admin, i.issues);
api.get("/issues/:id", i.detail);
api.get("/issues/:id/photo", i.detail);
api.patch("/issues/:id/status", allow("technician"), i.mutate("status"));
api.patch("/issues/:id/assign", admin, i.mutate("assign"));
api.post("/issues/:id/remarks", allow("technician"), i.mutate("remarks"));
api.post("/issues/:id/reopen", allow("student"), i.mutate("reopen"));
api.get("/analytics/overview", overview);
api.get("/analytics/issues-by-category", overview);
api.get("/analytics/issues-by-status", overview);
api.get("/analytics/computer-performance", staff, overview);
api.get("/analytics/technician-performance", admin, overview);
api.get("/notifications", async (req, res) =>
  list(req, res, Notice.find(await r.noticeFilter(req.user))),
);
api.get("/notifications/unread", async (req, res) =>
  ok(
    res,
    await Notice.countDocuments({
      ...(await r.noticeFilter(req.user)),
      isRead: false,
    }),
  ),
);
api.patch("/notifications/read-all", r.read);
api.patch("/notifications/:id/read", r.read);
export default api;
