import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import request from "supertest";
import mongoose from "mongoose";
import sharp from "sharp";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { connect, env } from "../server/config/db.js";
import app from "../server/app.js";
import { createUser } from "../server/controllers/auth.js";
import {
  Issue,
  User,
  Maintenance,
  Notice,
  categories,
} from "../server/models/index.js";
let db;
const agent = () => request.agent(app).set("X-LabIssue", "1");
const a = agent(),
  t = agent(),
  s = agent(),
  other = agent();
const password = randomBytes(20).toString("hex");
const person = (n) => ({
  email: n + "@test.edu",
  name: n,
  password,
  rollNumber: n,
});
const login = (x, n) =>
  x.post("/api/auth/login").send({ email: person(n).email, password });
const get = (x, p) =>
  x
    .get("/api/" + p)
    .expect(200)
    .then((r) => r.body.data);
let tech, student, lab, pc, ticket, report, path;
before(async () => {
  env.JWT_SECRET = randomBytes(32).toString("hex");
  db = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    instanceOpts: [{ launchTimeout: 60000 }],
  });
  await connect(db.getUri("labissue_test"));
  for (const role of ["admin", "technician"]) {
    const { rollNumber, ...data } = person(role);
    const u = await createUser({ ...data, role, employeeId: role }, true);
    if (role === "technician") tech = u;
  }
});
after(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
test("access, registration and sessions", async () => {
  await request(app).get("/healthz").expect(200, { status: "ready" });
  await request(app).get("/api/issues").expect(401);
  await s
    .post("/api/auth/register")
    .send({ ...person("ari"), role: "admin" })
    .expect(400);
  await s.post("/api/auth/register").send(person("ari")).expect(201);
  await s.post("/api/auth/register").send(person("ari")).expect(409);
  await other.post("/api/auth/register").send(person("mira")).expect(201);
  const denied = await s
    .post("/api/auth/login")
    .send({ email: person("ari").email, password, role: "admin" })
    .expect(401);
  assert.equal(denied.headers["set-cookie"], undefined);
  await s.get("/api/auth/me").expect(401);
  await s
    .post("/api/auth/login")
    .send({ email: person("ari").email, password: "bad" })
    .expect(401);
  await s
    .post("/api/auth/login")
    .send({ email: { $gt: "" }, password })
    .expect(400);
  for (const [x, n] of [
    [s, "ari"],
    [other, "mira"],
    [a, "admin"],
    [t, "technician"],
  ])
    await login(x, n).expect(200);
  student = await get(s, "auth/me");
  assert.ok(!student.passwordHash);
  await t.post("/api/labs").send({}).expect(403);
  await s.get("/api/users").expect(403);
  await s
    .post("/api/auth/logout")
    .set("Origin", "https://example.com")
    .expect(403);
});
test("inventory, QR and validation", async () => {
  lab = (
    await a
      .post("/api/labs")
      .send({ labCode: "LAB-A", labName: "Networks" })
      .expect(201)
  ).body.data;
  pc = (
    await a
      .post("/api/computers")
      .send({ labId: lab._id, computerCode: "LAB-A-PC-001" })
      .expect(201)
  ).body.data;
  await a.get("/api/computers/" + pc._id + "/qr").expect("Content-Type", /png/);
  assert.equal(
    (await get(s, "computers/qr/" + pc.qrIdentifier)).computerId,
    pc._id,
  );
  report = {
    labId: lab._id,
    computerId: pc._id,
    category: categories[1],
    title: "Keys stuck",
    description: "Cannot type a letter",
    priority: "High",
  };
  for (const data of [
    {},
    { ...report, computerId: "bad" },
    { ...report, computerId: lab._id },
    { ...report, priority: "Critical" },
  ])
    await s.post("/api/issues").send(data).expect(400);
  await s
    .post("/api/issues")
    .field(report)
    .attach("photo", Buffer.from("invalid"), "bad.jpg")
    .expect(400);
});
test("photo, ownership, duplicate reference, filtering and index", async () => {
  const photo = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  ticket = (
    await s
      .post("/api/issues")
      .field(report)
      .attach("photo", photo, "photo.png")
      .expect(201)
  ).body.data;
  path = "/api/issues/" + ticket.id;
  const downloaded = await s
    .get(path + "/photo")
    .expect(200)
    .expect("Content-Type", /jpeg/);
  assert.equal((await sharp(downloaded.body).metadata()).format, "jpeg");
  assert.equal(
    await mongoose.connection.db.collection("issue_photos").countDocuments(),
    1,
  );
  await other.get(path).expect(404);
  await other.get(path + "/photo").expect(404);
  assert.equal(
    (await other.post("/api/issues").send(report).expect(409)).body.ticketId,
    ticket.ticketId,
  );
  assert.equal((await get(other, "issues")).total, 0);
  assert.equal((await get(s, "issues?q=keys&priority=High")).total, 1);
  const plan = await Issue.find({ ticketId: ticket.ticketId }).explain(
    "executionStats",
  );
  assert.ok(
    JSON.stringify(plan.queryPlanner.winningPlan).includes("ticketId_1"),
  );
});
test("assignment, history, remarks, maintenance, statistics, reopen", async () => {
  assert.equal((await get(t, "issues")).total, 0);
  assert.equal(await get(t, "notifications/unread"), 0);
  assert.equal(await Notice.countDocuments({ recipient: tech.id }), 0);
  await t.get(path).expect(404);
  await t
    .patch(path + "/assign")
    .send({ technicianId: tech.id })
    .expect(403);
  await s
    .patch(path + "/assign")
    .send({})
    .expect(403);
  await a
    .patch(path + "/assign")
    .send({ technicianId: tech.id })
    .expect(200);
  await t
    .patch(path + "/status")
    .send({ status: "Resolved" })
    .expect(409);
  await t
    .patch(path + "/status")
    .send({ status: "In Progress" })
    .expect(200);
  await a
    .patch(path + "/status")
    .send({
      status: "Resolved",
      resolutionNote: "Attempted admin resolution",
    })
    .expect(403);
  await a
    .post(path + "/remarks")
    .send({ remarks: "Admin note" })
    .expect(403);
  await a
    .patch(path + "/assign")
    .send({ technicianId: tech.id })
    .expect(409);
  assert.equal((await get(a, "issues/" + ticket.id)).status, "In Progress");
  assert.equal(await Maintenance.countDocuments({ issueId: ticket.id }), 0);
  await t
    .post(path + "/remarks")
    .send({ remarks: "Testing cable" })
    .expect(200);
  await t
    .patch(path + "/status")
    .send({ status: "Resolved" })
    .expect(400);
  await t
    .patch(path + "/status")
    .send({ status: "Resolved", resolutionNote: "Replaced keyboard" })
    .expect(200);
  const info = await get(s, "issues/" + ticket.id);
  await a
    .patch(path + "/status")
    .send({ status: "Closed" })
    .expect(403);
  await a
    .post(path + "/reopen")
    .send({})
    .expect(403);
  assert.equal(info.statusHistory.length, 5);
  assert.equal(info.reportedBy._id, student._id);
  assert.equal((await get(t, "computers/" + pc._id + "/history")).total, 1);
  assert.equal(String((await Maintenance.findOne()).technicianId), tech.id);
  const stats = await get(a, "analytics/overview");
  assert.equal(stats.cards.Resolved, 1);
  assert.equal(stats.technicians[0].count, 1);
  assert.equal(
    (await get(a, "analytics/overview?to=2000-01-01")).cards["Total issues"],
    0,
  );
  assert.equal(
    (await get(other, "analytics/overview")).cards["Total issues"],
    0,
  );
  await a.get("/api/issues/export").expect(200, /Keys stuck/);
  await other
    .post(path + "/reopen")
    .send({})
    .expect(404);
  await s
    .post(path + "/reopen")
    .send({})
    .expect(200);
  await t.get(path + "/photo").expect(404);
  assert.equal((await get(t, "maintenance")).total, 0);
  assert.equal((await get(t, "computers/" + pc._id + "/history")).total, 0);
  assert.equal((await get(t, "notifications")).total, 0);
  assert.equal((await get(t, "analytics/overview")).cards["Total issues"], 0);
  await t
    .patch(path + "/assign")
    .send({})
    .expect(403);
  await a
    .patch(path + "/assign")
    .send({ technicianId: tech.id })
    .expect(200);
  assert.ok(await get(s, "notifications/unread"));
  await s.patch("/api/notifications/read-all").expect(200);
  assert.equal(await get(s, "notifications/unread"), 0);
  assert.ok(await Notice.exists({ recipient: tech.id }));
});
test("management, settings, technician visibility and concurrent reports", async () => {
  const opts = { registration: false, categories };
  await a
    .put("/api/settings")
    .send({ ...opts, allowClaim: true })
    .expect(400);
  await a.put("/api/settings").send(opts).expect(200);
  await t.put("/api/settings").send(opts).expect(403);
  await s.post("/api/auth/register").send(person("new")).expect(403);
  await a
    .put("/api/labs/" + lab._id)
    .send({ labCode: "LAB-A", labName: "Edited lab" })
    .expect(200);
  await a
    .put("/api/computers/" + pc._id)
    .send({
      labId: lab._id,
      computerCode: pc.computerCode,
      currentStatus: "Under Maintenance",
      installedSoftware: ["Python"],
    })
    .expect(200);
  const { rollNumber, ...values } = person("sana");
  const { id } = (
    await a
      .post("/api/users")
      .send({ ...values, employeeId: "E03", role: "technician" })
      .expect(201)
  ).body.data;
  await a
    .put("/api/users/" + id)
    .send({ name: "Sana P", email: values.email, employeeId: "E03" })
    .expect(200);
  assert.equal((await get(a, "users/" + id)).name, "Sana P");
  const second = agent();
  await login(second, "sana").expect(200);
  await a
    .patch(path + "/assign")
    .send({ technicianId: id })
    .expect(200);
  await second.get(path).expect(200);
  await t.get(path).expect(404);
  await t
    .patch(path + "/status")
    .send({ status: "In Progress" })
    .expect(404);
  await t
    .post(path + "/remarks")
    .send({ remarks: "test" })
    .expect(404);
  assert.equal((await get(t, "issues?unassigned=1")).total, 0);
  assert.equal((await get(t, "notifications")).total, 0);
  await a
    .patch(path + "/assign")
    .send({ technicianId: tech.id })
    .expect(200);
  await second.get(path).expect(404);
  const results = await Promise.all(
    [s, other].map((x) =>
      x
        .post("/api/issues")
        .send({ ...report, category: categories[3], title: "Broken screen" }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const issue = results.find((r) => r.status === 201).body.data;
  await t.get("/api/issues/" + issue.id).expect(404);
  assert.equal((await get(a, "issues?unassigned=1&limit=1")).total, 1);
  assert.equal(
    (await get(a, "analytics/overview")).cards["Under maintenance"],
    1,
  );
  await a
    .put("/api/settings")
    .send({ ...opts, registration: true })
    .expect(200);
  await t
    .patch(path + "/status")
    .send({ status: "In Progress" })
    .expect(200);
  await t
    .patch(path + "/status")
    .send({ status: "Unable to Resolve", remarks: "Replacement needed" })
    .expect(200);
  await a
    .patch(path + "/assign")
    .send({ technicianId: tech.id })
    .expect(200);
  await t
    .patch(path + "/status")
    .send({ status: "In Progress" })
    .expect(200);
  await t
    .patch(path + "/status")
    .send({ status: "Resolved", resolutionNote: "Installed spare keyboard" })
    .expect(200);
  await t
    .patch(path + "/status")
    .send({ status: "Closed" })
    .expect(200);
  await s
    .post(path + "/reopen")
    .send({})
    .expect(409);
});
test("recovery fallback, profile changes, logout and revoked sessions", async () => {
  await other
    .post("/api/auth/forgot")
    .send({ email: person("mira").email })
    .expect(503);
  await other
    .put("/api/auth/me")
    .send({ name: "Mira", department: "IT" })
    .expect(200);
  assert.equal((await get(other, "auth/me")).department, "IT");
  await other.post("/api/auth/logout").expect(200);
  await other.get("/api/auth/me").expect(401);
  await login(other, "mira").expect(200);
});
test("inactive users, lab archive and login throttling", async () => {
  await a
    .patch("/api/users/" + student._id + "/active")
    .send({ isActive: false })
    .expect(200);
  await s.get("/api/auth/me").expect(401);
  await login(s, "ari").expect(401);
  await a.delete("/api/labs/" + lab._id).expect(200);
  await other.get("/api/computers/qr/" + pc.qrIdentifier).expect(404);
  for (let j = 0; j < 13; j++) await s.post("/api/auth/login").send({});
  await login(s, "ari").expect(429);
});
