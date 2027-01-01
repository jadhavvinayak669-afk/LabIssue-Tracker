import mongoose from "mongoose";
import {
  User,
  Issue,
  Notice,
  Maintenance,
  settings,
  transitions,
} from "../models/index.js";
import { fail, id, str } from "../middleware/access.js";
mongoose.set("transactionAsyncLocalStorage", true);
export const transaction = (fn) => mongoose.connection.transaction(fn);
export const openKey = (i) =>
  i.computerId +
  "|" +
  i.category.toLowerCase() +
  (/: (other|general)/i.test(i.category)
    ? "|" + i.title.toLowerCase().replace(/\s+/g, " ")
    : "");
export function scope(user, config) {
  if (user.role === "student") return { reportedBy: user._id };
  if (user.role === "technician")
    return config.allowClaim
      ? {
          $or: [
            { assignedTechnician: user._id },
            {
              assignedTechnician: null,
              status: { $in: ["Reported", "Reopened"] },
            },
          ],
        }
      : { assignedTechnician: user._id };
  return {};
}
export async function notify(i, message, queue = false) {
  const recipients = [i.reportedBy];
  if (i.assignedTechnician) recipients.push(i.assignedTechnician);
  if (queue) {
    const cfg = await settings();
    recipients.push(
      ...(await User.find({
        isActive: true,
        role: { $in: cfg.allowClaim ? ["admin", "technician"] : ["admin"] },
      }).distinct("_id")),
    );
  }
  await Notice.insertMany(
    recipients.map((recipient) => ({
      recipient,
      issueId: i._id,
      title: i.ticketId,
      message,
      type: i.status,
    })),
  );
}
export async function change(user, issueId, action, b) {
  const cfg = await settings();
  const i = await Issue.findOne({ _id: issueId, ...scope(user, cfg) });
  if (!i) fail(404, "Ticket not found.");
  const previousStatus = i.status;
  let next = previousStatus,
    remarks = str(2000, 0).parse(b?.remarks ?? ""),
    message;
  if (action === "assign") {
    if (
      ![
        "Reported",
        "Reopened",
        "Unable to Resolve",
        "Assigned",
        "In Progress",
      ].includes(previousStatus)
    )
      fail(409, "This issue cannot be assigned.");
    const tech = await User.findOne({
      _id: user.role === "admin" ? id.parse(b?.technicianId) : user.id,
      role: "technician",
      isActive: true,
    });
    if (!tech) fail(400, "Select an active technician.");
    if (user.role === "technician" && (!cfg.allowClaim || i.assignedTechnician))
      fail(403, "Only administrators may reassign tasks.");
    i.assignedTechnician = tech._id;
    next = "Assigned";
    message = "Assigned to " + tech.name;
    remarks = message + (remarks ? " — " + remarks : "");
  } else if (action === "reopen") {
    if (previousStatus !== "Resolved")
      fail(409, "Only resolved issues can be reopened.");
    next = "Reopened";
    i.assignedTechnician = undefined;
    i.resolvedAt = undefined;
    i.resolutionNote = undefined;
  } else {
    if (user.role === "technician" && String(i.assignedTechnician) !== user.id)
      fail(403, "Claim this issue first.");
    if (action === "remarks") {
      if (!remarks || previousStatus === "Closed")
        fail(400, "An open ticket and remark are required.");
      message = "New troubleshooting remark";
    } else {
      next = str().parse(b?.status);
      if (
        !transitions[previousStatus].includes(next) ||
        ["Assigned", "Reopened"].includes(next)
      )
        fail(409, "Invalid status transition.");
      if (next === "Unable to Resolve" && !remarks)
        fail(400, "Describe the blocker.");
      if (next === "Resolved") {
        i.resolutionNote = str(2000, 5).parse(b?.resolutionNote);
        i.resolvedAt = new Date();
        await Maintenance.create({
          computerId: i.computerId,
          issueId: i._id,
          technicianId: i.assignedTechnician,
          maintenanceType: i.category,
          problemDescription: i.description,
          solution: i.resolutionNote,
          maintenanceDate: i.resolvedAt,
          remarks,
        });
        remarks = [remarks, i.resolutionNote].filter(Boolean).join(" — ");
      }
    }
  }
  i.status = next;
  i.openKey = ["Resolved", "Closed"].includes(next) ? undefined : openKey(i);
  i.statusHistory.push({
    previousStatus,
    newStatus: next,
    updatedBy: user.id,
    remarks,
  });
  await i.save();
  await notify(
    i,
    message || "Status changed to " + next,
    next === "Reopened" || next === "Unable to Resolve",
  );
  return { status: next, ticketId: i.ticketId };
}
