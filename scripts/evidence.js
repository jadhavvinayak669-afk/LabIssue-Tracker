import { randomBytes } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { Issue, Lab, Computer, Maintenance } from "../server/models/index.js";
import { connect } from "../server/config/db.js";
import { sample } from "./sample.js";
process.env.NODE_ENV = "test";
const db = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ launchTimeout: 60000 }],
});
let browser;
try {
  await connect(db.getUri("labissue_coursework"));
  await sample(randomBytes(20).toString("hex"));
  const database = mongoose.connection.db;
  const collections = await database.listCollections().toArray();
  const counts = {};
  for (const { name } of collections)
    counts[name] = await database.collection(name).countDocuments();
  const lab = await Lab.create({
    labCode: "PRACTICE",
    labName: "Practice lab",
  });
  const read = await Lab.findOne({ labCode: "PRACTICE" });
  const change = await Lab.updateOne({ _id: lab.id }, { floor: "2" });
  const updated = await Lab.findById(lab.id);
  const deleted = await Lab.deleteOne({ _id: lab.id });
  const evidence = {
    "Database and CRUD": {
      database: database.databaseName,
      counts,
      create: lab.labCode,
      read: read.labName,
      update: { modified: change.modifiedCount, floor: updated.floor },
      delete: {
        removed: deleted.deletedCount,
        remaining: await Lab.countDocuments({ labCode: "PRACTICE" }),
      },
    },
    "Five database queries": {
      highPriorityOpen: await Issue.countDocuments({
        priority: "High",
        openKey: { $exists: true },
      }),
      lastSevenDays: await Issue.countDocuments({
        createdAt: { $gte: new Date(Date.now() - 7 * 86400000) },
      }),
      byStatus: await Issue.aggregate([{ $sortByCount: "$status" }]),
      machinesUnderRepair: (
        await Computer.find({ currentStatus: "Under Maintenance" })
      ).map((c) => c.computerCode),
      commonRepairs: await Maintenance.aggregate([
        { $sortByCount: "$maintenanceType" },
        { $limit: 3 },
      ]),
    },
  };
  const plan = await Issue.find({ ticketId: "DEMO-1001" }).explain(
    "executionStats",
  );
  evidence["Index usage"] = {
    indexes: (await Issue.collection.indexes()).map((i) => i.name),
    query: { ticketId: "DEMO-1001" },
    winningPlanUsesTicketId: JSON.stringify(
      plan.queryPlanner.winningPlan,
    ).includes("ticketId_1"),
    keysExamined: plan.executionStats.totalKeysExamined,
    documentsExamined: plan.executionStats.totalDocsExamined,
    returned: plan.executionStats.nReturned,
  };
  await mkdir("docs/screenshots", { recursive: true });
  await writeFile("docs/query-results.json", JSON.stringify(evidence, null, 2));
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage({ viewport: { width: 940, height: 820 } });
  for (const [title, data] of Object.entries(evidence)) {
    await page.setContent(
      '<body style="background:#10203d;color:#eef4ff;padding:40px;font:18px Segoe UI"><b style="color:#78abff">LABISSUE TRACKER / MONGODB · TEMPORARY DEMO DATA</b><h1>' +
        title +
        '</h1><pre style="line-height:1.5"></pre></body>',
    );
    await page
      .locator("pre")
      .evaluate(
        (node, value) => (node.textContent = value),
        JSON.stringify(data, null, 2),
      );
    await page.screenshot({
      fullPage: true,
      path:
        "docs/screenshots/" + title.toLowerCase().replaceAll(" ", "-") + ".png",
    });
  }
  console.log("Database evidence saved");
} finally {
  await browser?.close();
  await mongoose.disconnect();
  await db.stop();
}
