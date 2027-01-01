import { Issue, Computer, settings } from "../models/index.js";
import { scope } from "../services/workflow.js";
import { dates } from "./issues.js";
import { ok } from "../middleware/access.js";
const count = (field) => [{ $sortByCount: "$" + field }];
const join = (key, collection, label) => [
  ...count(key),
  { $limit: 10 },
  {
    $lookup: {
      from: collection,
      localField: "_id",
      foreignField: "_id",
      as: "target",
    },
  },
  { $project: { _id: { $first: "$target." + label }, count: 1 } },
];
export async function overview(req, res) {
  const admin = req.user.role === "admin";
  const facets = {
    category: count("category"),
    status: count("status"),
    priority: count("priority"),
    timeline: [
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ],
  };
  if (req.user.role !== "student")
    facets.computers = join("computerId", "computers", "computerCode");
  if (admin) {
    facets.labs = join("labId", "labs", "labName").filter((s) => !s.$limit);
    facets.technicians = [
      { $match: { resolvedAt: { $type: "date" } } },
      ...join("assignedTechnician", "users", "name").filter((s) => !s.$limit),
    ];
  }
  const [result] = await Issue.aggregate([
    { $match: { ...scope(req.user, await settings()), ...dates(req.query) } },
    { $facet: facets },
  ]);
  const totals = Object.fromEntries(result.status.map((s) => [s._id, s.count]));
  const total = result.status.reduce((a, b) => a + b.count, 0),
    resolved = (totals.Resolved || 0) + (totals.Closed || 0),
    progress = totals["In Progress"] || 0;
  result.cards = {
    "Total issues": total,
    Pending: total - resolved - progress,
    "In progress": progress,
    Resolved: resolved,
  };
  if (admin) {
    result.cards["Total computers"] = await Computer.countDocuments();
    result.cards["Under maintenance"] = await Computer.countDocuments({
      currentStatus: "Under Maintenance",
    });
  }
  const field = {
    "issues-by-category": "category",
    "issues-by-status": "status",
    "computer-performance": "computers",
    "technician-performance": "technicians",
  }[req.path.split("/").pop()];
  ok(res, field ? result[field] : result);
}
export async function stats(req, res) {
  ok(res, {
    reported: await Issue.countDocuments(),
    resolved: await Issue.countDocuments({
      status: { $in: ["Resolved", "Closed"] },
    }),
    computers: await Computer.countDocuments({
      currentStatus: { $ne: "Retired" },
    }),
  });
}
