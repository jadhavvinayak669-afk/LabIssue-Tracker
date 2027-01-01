process.env.NODE_ENV = "test";
process.env.APP_URL = "http://127.0.0.1:3292";
process.env.SMTP_URL = "";
await import("./integration.test.js");
