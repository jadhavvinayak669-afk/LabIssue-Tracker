import mongoose from "mongoose";
import {
  User,
  Issue,
  Notice,
  Maintenance,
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
export function scope(user) {
  if (user.role === "student") return { reportedBy: user._id };
  if (user.role === "technician") return { assignedTechnician: user._id };
  return {};
}
export async function notify(i, message, queue = false) {
  const recipients = [i.reportedBy];
  if (i.assignedTechnician) recipients.push(i.assignedTechnician);
  if (queue) {
    recipients.push(
      ...(await User.find({
        isActive: true,
        role: "admin",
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
  if (action === "assign" && user.role !== "admin")
    fail(403, "Only administrators can assign tickets.");
  if (action === "reopen" && user.role !== "student")
    fail(403, "Only the reporting student can reopen a ticket.");
  const i = await Issue.findOne({ _id: issueId, ...scope(user) });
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
      _id: id.parse(b?.technicianId),
      role: "technician",
      isActive: true,
    });
    if (!tech) fail(400, "Select an active technician.");
    if (
      ["Assigned", "In Progress"].includes(previousStatus) &&
      i.assignedTechnician?.equals(tech._id)
    )
      fail(409, "This technician is already assigned.");
    i.assignedTechnician = tech._id;
    next = "Assigned";
    message = "Assigned to " + tech.name;
    remarks = message;
  } else if (action === "reopen") {
    if (previousStatus !== "Resolved")
      fail(409, "Only resolved issues can be reopened.");
    next = "Reopened";
    i.assignedTechnician = undefined;
    i.resolvedAt = undefined;
    i.resolutionNote = undefined;
  } else {
    if (user.role !== "technician" || String(i.assignedTechnician) !== user.id)
      fail(403, "Only the assigned technician can update this ticket.");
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
