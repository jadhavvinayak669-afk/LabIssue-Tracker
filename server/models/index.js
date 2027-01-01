import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
const { Schema } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name });
const unique = { type: String, unique: true, required: true };
const active = { type: Boolean, default: true };
const hidden = { type: String, select: false };
function model(name, fields, indexes = [], collection) {
  const schema = new Schema(fields, {
    timestamps: true,
    optimisticConcurrency: true,
  });
  for (const index of indexes) schema.index(index);
  return mongoose.model(name, schema, collection);
}
export const roles = ["student", "technician", "admin"];
export const hardware = [
  "Working",
  "Under Maintenance",
  "Not Working",
  "Retired",
];
export const priorities = ["Low", "Medium", "High", "Critical"];
export const transitions = {
  Reported: ["Assigned"],
  Assigned: ["In Progress"],
  "In Progress": ["Resolved", "Unable to Resolve", "Assigned"],
  "Unable to Resolve": ["Assigned"],
  Resolved: ["Reopened", "Closed"],
  Reopened: ["Assigned"],
  Closed: [],
};
export const User = model("User", {
  name: String,
  email: unique,
  passwordHash: hidden,
  rollNumber: { type: String, unique: true, sparse: true },
  employeeId: { type: String, unique: true, sparse: true },
  role: { type: String, enum: roles, required: true },
  department: String,
  isActive: active,
  version: { type: Number, default: 0 },
  resetHash: hidden,
  resetExpires: { type: Date, select: false },
});
export const Lab = model("Lab", {
  labName: String,
  labCode: unique,
  building: String,
  floor: String,
  description: String,
  isActive: active,
});
export const Computer = model(
  "Computer",
  {
    computerCode: unique,
    labId: ref("Lab"),
    processorDetails: String,
    operatingSystem: String,
    installedSoftware: [String],
    currentStatus: { type: String, enum: hardware, default: "Working" },
    qrIdentifier: { ...unique, default: randomUUID },
  },
  [{ labId: 1, computerCode: 1 }],
);
const event = new Schema(
  {
    previousStatus: String,
    newStatus: String,
    updatedBy: ref("User"),
    timestamp: { type: Date, default: Date.now },
    remarks: String,
  },
  { _id: false },
);
export const Issue = model(
  "Issue",
  {
    ticketId: unique,
    reportedBy: ref("User"),
    labId: ref("Lab"),
    computerId: ref("Computer"),
    category: String,
    title: String,
    description: String,
    priority: { type: String, enum: priorities },
    justification: String,
    status: {
      type: String,
      enum: Object.keys(transitions),
      default: "Reported",
    },
    assignedTechnician: ref("User"),
    attachments: [String],
    statusHistory: [event],
    resolutionNote: String,
    resolvedAt: Date,
    openKey: { type: String, unique: true, sparse: true },
  },
  [
    { reportedBy: 1, createdAt: -1 },
    { assignedTechnician: 1, createdAt: -1 },
    { labId: 1, computerId: 1 },
    { status: 1, createdAt: -1 },
    { priority: 1, createdAt: -1 },
    { createdAt: -1 },
  ],
);
export const Notice = model(
  "Notification",
  {
    recipient: ref("User"),
    issueId: ref("Issue"),
    title: String,
    message: String,
    type: String,
    isRead: { type: Boolean, default: false },
  },
  [{ recipient: 1, createdAt: -1 }],
);
export const Maintenance = model(
  "Maintenance",
  {
    computerId: ref("Computer"),
    issueId: ref("Issue"),
    technicianId: ref("User"),
    maintenanceType: String,
    problemDescription: String,
    solution: String,
    maintenanceDate: Date,
    remarks: String,
  },
  [{ computerId: 1, maintenanceDate: -1 }],
  "maintenance_records",
);
export const categories = [
  "Hardware: Computer not starting",
  "Hardware: Keyboard not working",
  "Hardware: Mouse not working",
  "Hardware: Monitor issue",
  "Hardware: CPU issue",
  "Hardware: Other hardware problem",
  "Software: Software not opening",
  "Software: Application crashing",
  "Software: Operating system issue",
  "Software: Missing software",
  "Software: Other software problem",
  "Network: No internet connection",
  "Network: Slow internet",
  "Network: Network cable issue",
  "Network: Other network issue",
  "Other: Power supply problem",
  "Other: Printer issue",
  "Other: General laboratory issue",
];
export const Settings = model("Settings", {
  _id: String,
  categories: [String],
  registration: Boolean,
  allowClaim: Boolean,
});
export async function settings() {
  return (
    (await Settings.findById("main")) || {
      categories,
      registration: true,
      allowClaim: true,
    }
  );
}
