import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const child = spawn(process.execPath, ["scripts/demo.js"], {
  stdio: ["ignore", "pipe", "inherit", "ipc"],
});
const timer = setTimeout(() => child.kill(), 60000);
try {
  let logs = "";
  for await (const chunk of child.stdout) {
    logs += chunk;
    const password = logs.match(/password for this run: (\S+)\r?\n/)?.[1];
    if (!password) continue;
    const base = "http://127.0.0.1:3300/api/";
    const stats = await fetch(base + "stats").then((r) => r.json());
    assert.equal(stats.data.reported, 32);
    for (const name of ["isha", "rahul", "asha"]) {
      const login = await fetch(base + "auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-LabIssue": "1" },
        body: JSON.stringify({ email: name + "@example.test", password }),
      });
      assert.equal(login.status, 200);
    }
    console.log("Demo startup, counts and three sign-ins passed");
    break;
  }
  assert.ok(logs.includes("Temporary password"));
} finally {
  clearTimeout(timer);
  if (child.connected) child.disconnect();
}
