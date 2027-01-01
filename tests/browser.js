import { chromium } from "playwright";
import assert from "node:assert/strict";
import { Lab } from "../server/models/index.js";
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
    if (env.SKIP_SCREENSHOTS) return;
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
    const role = { isha: "Student", asha: "Admin", rahul: "Technician" }[name];
    await page.getByText(role, { exact: true }).click();
    await fill("email", name + "@example.test");
    await fill("password", password);
    await click("Log in as " + role);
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
  await page.waitForSelector("#loginForm");
  if (!env.RECORD) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: ".cache/login.png" });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByText("Technician", { exact: true }).click();
    assert.ok(
      await page.getByRole("radio", { name: "Technician" }).isChecked(),
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await click("Show password");
    assert.equal(await page.getAttribute("#loginPassword", "type"), "text");
    await click("Hide password");
    await page.screenshot({ path: ".cache/login-mobile.png" });
    await page.setViewportSize({ width: 1440, height: 960 });
  }
  await login("isha");
  await page.waitForSelector("#edit [name=computerId] option:nth-child(2)", {
    state: "attached",
  });
  if (!(await page.inputValue("[name=computerId]")))
    throw Error("QR selection failed");
  if (!env.RECORD) {
    const lab = page.locator("[name=labId]");
    const computer = page.locator("[name=computerId]");
    const emptyLab = await Lab.create({
      labCode: "TEST",
      labName: "Empty lab",
    });
    await go("report");
    await page.waitForSelector('option:has-text("Empty lab")', {
      state: "attached",
    });
    assert.ok(await computer.isDisabled());
    await lab.selectOption({ label: "Empty lab" });
    await page.getByText(/This laboratory has no active computers/).waitFor();
    assert.ok(await computer.isDisabled());
    for (const [name, code] of [
      ["Networks Lab", "B"],
      ["Programming Lab", "A"],
    ]) {
      await lab.selectOption({ label: name });
      await page.waitForSelector("[name=computerId]:enabled");
      assert.equal(await computer.inputValue(), "");
      const labels = await computer.locator("option").allTextContents();
      assert.equal(labels.length, 11);
      assert.ok(
        labels.slice(1).every((v) => v.startsWith("LAB-" + code + "-PC-")),
      );
      await computer.selectOption({ index: 1 });
      assert.ok(await computer.inputValue());
    }
    await Lab.deleteOne({ _id: emptyLab.id });
    await Lab.updateMany({}, { isActive: false });
    await page.reload();
    await page.getByText(/No active laboratories are registered/).waitFor();
    assert.ok(await lab.isDisabled());
    assert.ok(await computer.isDisabled());
    assert.ok(
      await page.getByRole("button", { name: "Submit issue" }).isDisabled(),
    );
    await Lab.updateMany({}, { isActive: true });
    await page.reload();
    await lab.selectOption({ label: "Programming Lab" });
    await page.waitForSelector("[name=computerId]:enabled");
    await computer.selectOption({ index: 1 });
    console.log("Manual laboratory and computer selection passed");
  }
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
  if (!env.RECORD) {
    await page.getByRole("link", { name: "+ Add technician" }).click();
    await fill("name", "Sam Rivera");
    await fill("email", "sam@example.test");
    await fill("department", "Support");
    await fill("employeeId", "IT099");
    await fill("password", password);
    await click("Save");
    await page.waitForSelector("[name=technicianId]");
    assert.ok(
      (await page.locator("[name=technicianId]").textContent()).includes(
        "Sam Rivera · IT099",
      ),
    );
  }
  await page.selectOption("[name=technicianId]", {
    label: "Rahul Shah · IT002",
  });
  await pause();
  await click("Assign technician");
  await page.getByText("Reported → Assigned", { exact: true }).waitFor();
  assert.equal(await page.locator("#status, #remarks, #reopen").count(), 0);
  await logout();
  let admin, detail, list, overview;
  if (!env.RECORD) {
    admin = await browser.newContext();
    const response = await admin.request.post(origin + "/api/auth/login", {
      headers: { "X-LabIssue": "1" },
      data: { role: "admin", email: "asha@example.test", password },
    });
    assert.equal(response.status(), 200);
    [detail, list, overview] = await Promise.all(
      [ticket, "assignments", "dashboard"].map(async (route) => {
        const tab = await admin.newPage();
        await tab.goto(origin + "/#" + route);
        await tab
          .getByText("Keyboard stops responding", { exact: true })
          .waitFor();
        return tab;
      }),
    );
    await list.fill("#filters [name=q]", "draft");
  }
  await login("rahul");
  await page.waitForSelector("canvas");
  assert.equal(await page.locator('aside a[href="#issues"]').count(), 0);
  await page.locator('#overview a[href="#assigned"]').click();
  await page.waitForSelector("tbody");
  await go(ticket);
  await page.waitForSelector("#status");
  if (admin) {
    const options = await detail
      .locator("[name=technicianId] option")
      .evaluateAll((items) =>
        items.map((item) => [item.textContent, item.value]),
      );
    for (const name of ["Sam Rivera", "Rahul Shah"]) {
      const technicianId = options.find(([label]) => label.startsWith(name))[1];
      const response = await admin.request.patch(
        origin + "/api/issues/" + ticket.split("/")[1] + "/assign",
        {
          headers: { "X-LabIssue": "1" },
          data: { technicianId },
        },
      );
      assert.equal(response.status(), 200);
      if (name === "Sam Rivera") {
        await page.waitForURL("**/#assigned", { timeout: 12000 });
        await page.waitForSelector("#results");
        assert.equal(
          await page
            .getByText("Keyboard stops responding", { exact: true })
            .count(),
          0,
        );
      }
    }
    await go(ticket);
    await page.waitForSelector("#status");
  }
  await pause();
  await click("Update status");
  await fill("resolutionNote", "Replaced the damaged USB cable.");
  if (admin) {
    await detail
      .getByText("Assigned → In Progress", { exact: true })
      .waitFor({ timeout: 12000 });
    assert.equal(await page.inputValue("#status select"), "Resolved");
    assert.equal(await detail.locator("#status, #remarks, #reopen").count(), 0);
    assert.ok(await detail.locator("#assign button").isDisabled());
  }
  await pause();
  await click("Mark as resolved");
  await page.getByText("In Progress → Resolved", { exact: true }).waitFor();
  if (admin) {
    await Promise.all([
      detail
        .getByText("In Progress → Resolved", { exact: true })
        .waitFor({ timeout: 12000 }),
      ...[list, overview].map((tab) =>
        tab
          .locator("tr")
          .filter({ hasText: "Keyboard stops responding" })
          .getByText("Resolved", { exact: true })
          .waitFor({ timeout: 12000 }),
      ),
    ]);
    assert.equal(await list.inputValue("#filters [name=q]"), "draft");
    assert.equal(
      await detail.locator("#status, #remarks, #reopen, #assign").count(),
      0,
    );
    await admin.close();
    console.log(
      "Added technician and verified automatic admin updates on three open views",
    );
  }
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
  if (video) await video.saveAs(".cache/browser-demo.webm");
  console.log("Browser workflow passed");
} finally {
  await browser?.close();
  server?.close();
  await mongoose.disconnect();
  await db?.stop();
}
