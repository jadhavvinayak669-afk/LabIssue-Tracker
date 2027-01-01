import { z } from "zod";
import bcrypt from "bcrypt";
import QRCode from "qrcode";
import {
  User,
  Issue,
  Computer,
  Lab,
  Maintenance,
  Notice,
  Settings,
  hardware,
  roles,
} from "../models/index.js";
import { origin } from "../config/db.js";
import {
  str,
  id,
  ok,
  fail,
  list,
  search,
  email,
  password,
} from "../middleware/access.js";
import { personal, code, createUser } from "./auth.js";
const lab = z.strictObject({
  labName: str(),
  labCode: code,
  building: str().optional(),
  floor: str().optional(),
  description: str(500, 0).optional(),
  isActive: z.boolean().optional(),
});
const pc = z.strictObject({
  computerCode: code,
  labId: id,
  processorDetails: str(150, 0).optional(),
  operatingSystem: str(100, 0).optional(),
  installedSoftware: z.array(str()).max(100).optional(),
  currentStatus: z.enum(hardware).optional(),
});
export const found = (v) => v || fail(404, "Record not found.");
export async function labs(req, res) {
  const filter = search(req.query.q, ["labName", "labCode"]);
  if (req.user.role !== "admin" || req.query.active) filter.isActive = true;
  await list(req, res, Lab.find(filter), { labCode: 1 });
}
export async function computers(req, res) {
  const filter = search(req.query.q, ["computerCode", "operatingSystem"]);
  if (req.query.labId) filter.labId = id.parse(req.query.labId);
  if (req.user.role === "student") {
    filter.labId = {
      $in: await Lab.find({
        isActive: true,
        ...(filter.labId ? { _id: filter.labId } : {}),
      }).distinct("_id"),
    };
    filter.currentStatus = { $ne: "Retired" };
  }
  await list(
    req,
    res,
    Computer.find(filter)
      .populate("labId", "labName labCode")
      .select(req.user.role === "student" ? "labId computerCode" : ""),
    { computerCode: 1 },
  );
}
export const save = (Model) => async (req, res) => {
  const data = (Model === Lab ? lab : pc).parse(req.body);
  if (
    Model === Computer &&
    !(await Lab.exists({ _id: data.labId, isActive: true }))
  )
    fail(400, "Select an active laboratory.");
  const doc = req.params.id
    ? found(await Model.findById(req.params.id))
    : new Model();
  if (Model === Computer && !doc.isNew && String(doc.labId) !== data.labId)
    fail(400, "Retire this computer and register a new location.");
  doc.set(data);
  await doc.save();
  ok(res, doc, req.params.id ? 200 : 201);
};
export async function removeLab(req, res) {
  found(await Lab.findByIdAndUpdate(req.params.id, { isActive: false }));
  ok(res, true);
}
export async function lookup(req, res) {
  const c = found(
    await Computer.findOne({
      qrIdentifier: z.uuid().parse(req.params.identifier),
      currentStatus: { $ne: "Retired" },
    }),
  );
  found(await Lab.exists({ _id: c.labId, isActive: true }));
  ok(res, { labId: c.labId, computerId: c.id });
}
export async function qr(req, res) {
  const c = found(await Computer.findById(req.params.id));
  res.type("png").send(
    await QRCode.toBuffer(origin + "/#report/" + c.qrIdentifier, {
      width: 500,
    }),
  );
}
export async function users(req, res) {
  const f = search(req.query.q, ["name", "email", "rollNumber", "employeeId"]);
  if (req.query.role) f.role = z.enum(roles).parse(req.query.role);
  if (req.query.active) f.isActive = true;
  await list(req, res, User.find(f), { name: 1 });
}
export async function addUser(req, res) {
  ok(res, { id: (await createUser(req.body, true)).id }, 201);
}
export async function editUser(req, res) {
  const u = found(await User.findById(req.params.id));
  if (u.id === req.user.id)
    fail(409, "Use My profile to edit your own account.");
  if (req.method === "PATCH")
    u.isActive = z.boolean().parse(req.body?.isActive);
  else {
    const { password: pw, ...data } = z
      .strictObject({
        ...personal,
        email,
        [u.role === "student" ? "rollNumber" : "employeeId"]: code,
        password: password.optional(),
      })
      .parse(req.body);
    u.set(data);
    if (pw) u.passwordHash = await bcrypt.hash(pw, 12);
  }
  u.version++;
  u.resetHash = undefined;
  u.resetExpires = undefined;
  await u.save();
  ok(res, true);
}
export async function updateSettings(req, res) {
  const b = z
    .strictObject({
      registration: z.boolean(),
      categories: z.array(str()).min(1).max(100),
    })
    .parse(req.body);
  b.categories = [...new Set(b.categories)];
  await Settings.updateOne({ _id: "main" }, b, { upsert: true });
  ok(res, true);
}
// Old notices and repairs can outlive a reassignment or a reopening.
async function assignedRecords(user) {
  if (user.role !== "technician") return {};
  const ids = await Issue.distinct("_id", { assignedTechnician: user._id });
  return { issueId: { $in: ids } };
}
export async function noticeFilter(user) {
  return { recipient: user._id, ...(await assignedRecords(user)) };
}
export async function maintenance(req, res) {
  const computer = req.params.id || req.query.computerId;
  await list(
    req,
    res,
    Maintenance.find({
      ...(await assignedRecords(req.user)),
      ...search(req.query.q, ["problemDescription", "solution"]),
      ...(computer ? { computerId: id.parse(computer) } : {}),
    })
      .populate("computerId", "computerCode")
      .populate("technicianId", "name")
      .populate("issueId", "ticketId"),
    { maintenanceDate: -1 },
  );
}
export async function read(req, res) {
  await Notice.updateMany(
    {
      ...(await noticeFilter(req.user)),
      ...(req.params.id ? { _id: req.params.id } : {}),
    },
    { isRead: true },
  );
  ok(res, true);
}
