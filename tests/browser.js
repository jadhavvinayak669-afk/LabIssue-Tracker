import { chromium } from "playwright";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { connect, env, origin } from "../server/config/db.js";
import { sample } from "../scripts/sample.js";
import app from "../server/app.js";
import { mkdir } from "node:fs/promises";
let server, db, browser;
const password = randomBytes(16).toString("hex");
try {
  env.JWT_SECRET = randomBytes(32).toString("hex");
  db = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    instanceOpts: [{ launchTimeout: 60000 }],
  });
  await connect(db.getUri("labissue_test"));
  const qr = await sample(password);
  server = app.listen(new URL(origin).port, "127.0.0.1");
  await mkdir("docs/screenshots", { recursive: true });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
    headless: true,
  });
  const page = await browser.newPage({
    ...(env.RECORD
      ? { recordVideo: { dir: ".cache", size: { width: 1152, height: 768 } } }
      : {}),
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 130));
  });
  const pause = async () => {
    if (env.RECORD) await page.waitForTimeout(1900);
  };
  const shot = async (name) => {
    await pause();
    await page.waitForTimeout(800);
    await page.screenshot({ path: "docs/screenshots/" + name + ".png" });
  };
  const go = async (path) => {
    await page.goto(origin + "/#" + path);
  };
  const fill = (key, value) =>
    page
      .locator('[name="' + key + '"]')
      .first()
      .fill(value);
  const click = (text) =>
    page.getByRole("button", { name: text, exact: true }).first().click();
  const login = async (name) => {
    await fill("email", name + "@example.test");
    await fill("password", password);
    await click("Log in");
  };
  const logout = async () => {
    await page.locator("aside [data-action=logout]").click();
    await page.waitForURL("**/#login");
  };
  page.on("dialog", (d) => d.accept());
  await go("home");
  await page.waitForSelector(".hero");
  await shot("home");
  await go("report/" + qr);
  await login("isha");
  await page.waitForSelector("#edit [name=computerId] option:nth-child(2)", {
    state: "attached",
  });
  if (!(await page.inputValue("[name=computerId]")))
    throw Error("QR selection failed");
  await page.selectOption("[name=category]", { index: 2 });
  await fill("title", "Keyboard stops responding");
  await fill(
    "description",
    "The keyboard disconnects when typing in the editor.",
  );
  await shot("report");
  await click("Submit issue");
  await page.waitForSelector(".timeline");
  const ticket = page.url().split("#")[1];
  await logout();
  await login("asha");
  await page.waitForSelector("canvas");
  await page.waitForFunction(
    () => document.querySelector("#count")?.textContent === "1",
  );
  await shot("dashboard");
  await go("analytics");
  await page.waitForSelector("#technicians");
  await click("Last 7 days");
  await page.waitForURL(/from=/);
  await page.waitForTimeout(700);
  await shot("analytics");
  await go("computers");
  await page.getByText("Print QR").first().click();
  await page.waitForSelector("#print img");
  await pause();
  await go("assignments");
  await page.waitForSelector("table");
  await pause();
  await go(ticket);
  await page.selectOption("[name=technicianId]", { label: "Rahul Shah" });
  await pause();
  await click("Assign technician");
  await page.getByText("Reported → Assigned", { exact: true }).waitFor();
  await logout();
  await login("rahul");
  await page.waitForSelector("canvas");
  await go(ticket);
  await page.waitForSelector("#status");
  await pause();
  await click("Update status");
  await fill("resolutionNote", "Replaced the damaged USB cable.");
  await pause();
  await click("Update status");
  await page.getByText("In Progress → Resolved", { exact: true }).waitFor();
  await shot("resolved");
  await go("maintenance");
  await page.waitForSelector("tbody");
  await pause();
  await logout();
  await login("isha");
  await page.waitForSelector("canvas");
  await go(ticket);
  await fill("remarks", "It disconnected again.");
  await pause();
  await click("Reopen issue");
  await page.getByText("Resolved → Reopened", { exact: true }).waitFor();
  await pause();
  await page.setViewportSize({ width: 390, height: 844 });
  await go("dashboard");
  await page.waitForSelector("canvas");
  await shot("mobile");
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Mobile overflow");
  await click("Menu");
  await page.locator('aside a[href="#notifications"]').click();
  await click("Mark all as read");
  await page.waitForFunction(
    () => document.querySelector("#count")?.textContent === "",
  );
  await pause();
  const video = page.video();
  await page.close();
  if (video) await video.saveAs("docs/demo.webm");
  console.log("Browser workflow passed");
} finally {
  await browser?.close();
  server?.close();
  await mongoose.disconnect();
  await db?.stop();
}
