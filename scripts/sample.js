import { createUser } from "../server/controllers/auth.js";
import {
  Lab,
  Computer,
  Issue,
  User,
  categories,
  Maintenance,
  Notice,
} from "../server/models/index.js";
import { openKey, transaction, change } from "../server/services/workflow.js";
export async function sample(password) {
  if (
    process.env.NODE_ENV === "production" ||
    (await User.exists({})) ||
    (await Lab.exists({})) ||
    (await Issue.exists({}))
  )
    throw Error("Requires an empty development database");
  const people = [];
  for (const [name, role] of [
    ["Asha Rao", "admin"],
    ["Rahul Shah", "technician"],
    ["Isha Kale", "student"],
    ["Kabir Jain", "student"],
    ["Neha Joshi", "technician"],
  ]) {
    const key = people.length + 1;
    people.push(
      await createUser(
        {
          name,
          role,
          password,
          email: name.split(" ")[0].toLowerCase() + "@example.test",
          department: "Computer Science",
          ...(role === "student"
            ? { rollNumber: "CS00" + key }
            : { employeeId: "IT00" + key }),
        },
        true,
      ),
    );
  }
  const pcs = [];
  for (const [letter, labName] of [
    ["A", "Programming Lab"],
    ["B", "Networks Lab"],
    ["C", "Multimedia Lab"],
  ]) {
    const lab = await Lab.create({
      labName,
      labCode: "LAB-" + letter,
      building: "Science Block",
      floor: letter === "C" ? "2" : "1",
    });
    for (let n = 1; n <= 10; n++)
      pcs.push(
        await Computer.create({
          labId: lab.id,
          computerCode: lab.labCode + "-PC-" + String(n).padStart(3, "0"),
          operatingSystem: letter === "B" ? "Ubuntu" : "Windows 11",
          installedSoftware: ["VS Code", "Firefox"],
          currentStatus: n === 3 ? "Under Maintenance" : "Working",
        }),
      );
  }
  const problems = [
    "Power button does not light up",
    "Space bar sticks during typing",
    "Mouse pointer jumps across the screen",
    "Screen flickers during practical sessions",
    "CPU fan makes a grinding noise",
    "USB ports do not detect drives",
    "VS Code stops at the splash screen",
    "Python editor exits when saving",
    "Desktop fails to load after sign-in",
    "Java compiler missing from PATH",
    "File permissions prevent project builds",
    "Browser cannot reach campus portal",
    "Downloads stall in practical sessions",
    "Ethernet cable has a broken clip",
    "Wi-Fi drops every few minutes",
    "Power strip cuts out under load",
    "Print jobs are stuck in the queue",
    "Projector cannot detect the display",
  ];
  const fixes = [
    "Reseated power connector",
    "Replaced keyboard",
    "Cleaned mouse sensor",
    "Replaced display cable",
    "Installed replacement fan",
    "Reconnected USB header",
    "Rebuilt application cache",
    "Updated editor extension",
    "Restored desktop configuration",
    "Added compiler to PATH",
    "Restored project directory permissions",
    "Corrected DNS configuration",
    "Changed switch port",
    "Replaced Ethernet cable",
    "Reset wireless adapter",
    "Replaced faulty power strip",
    "Cleared printer queue",
    "Changed projector input",
  ];
  for (let n = 0; n < 32; n++) {
    const pc = pcs[n % 30],
      student = people[2 + (n % 2)],
      tech = people[n % 3 ? 1 : 4],
      k = n % 18;
    const createdAt = new Date(Date.now() - (n * 19 + 2) * 3600000);
    const b = {
      ticketId: "DEMO-" + (1001 + n),
      labId: pc.labId,
      computerId: pc._id,
      reportedBy: student.id,
      category: categories[k],
      title: problems[k],
      description:
        problems[k] + " on " + pc.computerCode + " during the lab exercise.",
      priority: ["High", "Low", "Medium"][n % 3],
      createdAt,
    };
    const i = await Issue.create({
      ...b,
      openKey: openKey(b),
      statusHistory: [
        {
          previousStatus: null,
          newStatus: "Reported",
          updatedBy: student.id,
          timestamp: createdAt,
          remarks: "Issue submitted",
        },
      ],
    });
    const progress = n % 6;
    if (progress >= 1)
      await transaction(() =>
        change(people[0], i.id, "assign", { technicianId: tech.id }),
      );
    if (progress >= 2)
      await transaction(() =>
        change(tech, i.id, "status", { status: "In Progress" }),
      );
    if (progress >= 3)
      await transaction(() =>
        change(tech, i.id, "status", {
          status: "Resolved",
          resolutionNote: fixes[k],
        }),
      );
    const doc = await Issue.findById(i.id);
    doc.statusHistory.forEach(
      (h, j) => (h.timestamp = new Date(+createdAt + j * 900000)),
    );
    if (doc.resolvedAt) {
      doc.resolvedAt = doc.statusHistory.at(-1).timestamp;
      await Maintenance.updateOne(
        { issueId: i.id },
        { maintenanceDate: doc.resolvedAt },
      );
    }
    await doc.save();
  }
  await Notice.updateMany({}, { isRead: true });
  return pcs[0].qrIdentifier;
}
