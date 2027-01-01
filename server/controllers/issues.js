import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  Issue,
  Computer,
  Lab,
  priorities,
  settings,
  transitions,
} from "../models/index.js";
import { ok, fail, id, str, list, search } from "../middleware/access.js";
import {
  change,
  openKey,
  notify,
  transaction,
  scope,
} from "../services/workflow.js";
import { upload, remove, photo } from "../services/photos.js";
import { found } from "./resources.js";
async function duplicate(error, key) {
  if (error.code === 11000 && key) {
    const existing = await Issue.findOne({ openKey: key });
    if (existing)
      fail(409, "Already reported under " + existing.ticketId, {
        ticketId: existing.ticketId,
      });
  }
  throw error;
}
export async function report(req, res) {
  const b = z
    .strictObject({
      labId: id,
      computerId: id,
      category: str(),
      priority: z.enum(priorities),
      title: str(140, 3),
      description: str(3000, 10),
      justification: str(600, 0).optional(),
    })
    .parse(req.body);
  if (
    b.priority === "Critical" &&
    (!b.justification || b.justification.length < 20)
  )
    fail(
      400,
      "Describe the impact on multiple systems in at least 20 characters.",
    );
  const key = openKey(b);
  const file = await upload(req.file);
  try {
    const result = await transaction(async () => {
      if (!(await settings()).categories.includes(b.category))
        fail(400, "Choose a listed category.");
      if (
        !(await Lab.exists({ _id: b.labId, isActive: true })) ||
        !(await Computer.exists({
          _id: b.computerId,
          labId: b.labId,
          currentStatus: { $ne: "Retired" },
        }))
      )
        fail(400, "Choose an active computer in this laboratory.");
      const ticketId =
        "LAB-" +
        new Date().getUTCFullYear() +
        "-" +
        randomBytes(5).toString("hex").toUpperCase();
      const i = await Issue.create({
        ...b,
        ticketId,
        reportedBy: req.user.id,
        attachments: file ? [file] : [],
        openKey: key,
        statusHistory: [
          {
            previousStatus: null,
            newStatus: "Reported",
            updatedBy: req.user.id,
            remarks: "Issue submitted",
          },
        ],
      });
      await notify(i, "New issue reported: " + b.title, true);
      return { ticketId, id: i.id };
    });
    ok(res, result, 201);
  } catch (e) {
    if (file) await remove(file).catch(() => {});
    await duplicate(e, key);
  }
}
export const mutate = (action) => async (req, res) => {
  try {
    ok(
      res,
      await transaction(() =>
        change(req.user, req.params.id, action, req.body),
      ),
    );
  } catch (e) {
    await duplicate(e, e.keyValue?.openKey);
  }
};
export function dates(q) {
  const d = {};
  if (q.from) d.$gte = new Date(z.iso.date().parse(q.from));
  if (q.to) d.$lt = new Date(Date.parse(z.iso.date().parse(q.to)) + 86400000);
  if (d.$gte >= d.$lt) fail(400, "Check the date range.");
  return Object.keys(d).length ? { createdAt: d } : {};
}
async function filter(req) {
  const q = req.query,
    f = dates(q);
  for (const [k, s] of Object.entries({
    labId: id,
    computerId: id,
    category: str(),
    priority: z.enum(priorities),
    status: z.enum(Object.keys(transitions)),
  }))
    if (q[k]) f[k] = s.parse(q[k]);
  if (q.mine) f.assignedTechnician = req.user._id;
  if (q.unassigned) f.assignedTechnician = null;
  return {
    $and: [
      scope(req.user, await settings()),
      f,
      search(q.q, ["title", "ticketId", "description"]),
    ],
  };
}
const populate = (q) =>
  q
    .populate("computerId", "computerCode")
    .populate("labId", "labName")
    .populate("assignedTechnician", "name")
    .populate("reportedBy", "name rollNumber");
export async function issues(req, res) {
  const query = populate(
    Issue.find(await filter(req)).select(
      "-attachments -openKey -statusHistory",
    ),
  );
  if (req.path === "/issues/export") {
    res.attachment("issues.csv").type("text/csv");
    res.write(
      "Ticket,Created,Title,Lab,Computer,Category,Priority,Status,Technician\r\n",
    );
    for await (const i of query.sort({ createdAt: -1 }).cursor()) {
      const row = [
        i.ticketId,
        i.createdAt.toISOString(),
        i.title,
        i.labId.labName,
        i.computerId.computerCode,
        i.category,
        i.priority,
        i.status,
        i.assignedTechnician?.name,
      ];
      res.write(
        row
          .map(
            (v) =>
              '"' +
              String(v ?? "")
                .replace(/^[\s=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(",") + "\r\n",
      );
    }
    return res.end();
  }
  await list(req, res, query, {
    createdAt: req.query.sort === "oldest" ? 1 : -1,
  });
}
export async function detail(req, res) {
  const i = found(
    await populate(
      Issue.findOne({
        _id: req.params.id,
        ...scope(req.user, await settings()),
      }),
    )
      .populate("statusHistory.updatedBy", "name")
      .lean(),
  );
  if (req.path.endsWith("/photo")) return photo(i.attachments[0], res);
  i.hasPhoto = !!i.attachments.length;
  delete i.attachments;
  delete i.openKey;
  ok(res, i);
}
