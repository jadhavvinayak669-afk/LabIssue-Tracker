import {
  icon,
  brand,
  btn,
  form,
  field,
  link,
  api,
  bind,
  go,
  state,
  $,
  esc,
} from "./ui.js";
const header = `<header><div class="wrap spread">${brand}<nav><a href="#home">Home</a><a href="#how">How it works</a><a href="#features">Features</a><a href="#about">About</a></nav><div class="actions">${link("login", "Log in", "plain")}${link("register", "Get started " + icon("arrow-right"), "btn-primary")}</div></div></header>`;
const steps = [
  [
    "qr-code-scan",
    "Identify your computer",
    "Scan its QR code or select your laboratory and workstation.",
  ],
  [
    "file-earmark-plus",
    "Report the issue",
    "Describe the problem, choose a priority and attach a photo if helpful.",
  ],
  [
    "check2-circle",
    "Track the fix",
    "Follow technician updates and reopen the ticket if the problem returns.",
  ],
];
const features = [
  [
    "bell",
    "Student updates",
    "See your report history and get notified when work begins.",
  ],
  [
    "tools",
    "Technician workspace",
    "Claim requests, record repairs and review computer history.",
  ],
  [
    "bar-chart-line",
    "Lab oversight",
    "Assign work, compare labs and export reports for maintenance planning.",
  ],
];
const cards = (items) =>
  `<div class="trio">${items.map(([i, h, p], n) => `<article><span class="tile">${icon(i)}</span>${items === steps ? `<small>0${n + 1}</small>` : ""}<h3>${h}</h3><p>${p}</p></article>`).join("")}</div>`;
export function landing(page) {
  $("#root").innerHTML =
    header +
    `<main class="landing"><section class="hero"><div class="wrap hero-grid"><div><div class="eyebrow">${icon("mortarboard")} Campus IT support</div><h1>Your Lab.<br>Your Issues.<br><em>Our Responsibility.</em></h1><p>Report laboratory technical problems in seconds and track their resolution without leaving your seat.</p><div class="actions">${link("report", icon("plus-circle") + " Report an Issue", "btn-primary")}${link("features", "Explore Features " + icon("arrow-down"), "btn-outline-secondary")}</div></div><img src="/assets/lab.svg" alt="Illustration of a lab computer with a report and resolution notification"></div></section>
<section class="wrap block" id="how"><div class="kicker">Three simple steps</div><h2>How it works</h2>${cards(steps)}</section>
<section class="tint" id="features"><div class="wrap block"><div class="kicker">Platform features</div><h2>One place for lab support</h2>${cards(features)}</div></section>
<section class="wrap block" id="about"><h2>About LabIssue Tracker</h2><p>Built for college computer laboratories, LabIssue Tracker connects students at their desks with the IT team responsible for each repair. Every ticket keeps a timeline from the first report to the final fix.</p><div id="stats" class="trio"></div></section></main><footer><div class="wrap spread">${brand}${link("login", "Log in " + icon("arrow-right"))}</div></footer>`;
  document.getElementById(page)?.scrollIntoView();
  api("stats")
    .then((d) => {
      if ($("#stats"))
        $("#stats").innerHTML = [
          "Reported issues",
          "Resolved or closed",
          "Registered computers",
        ]
          .map(
            (label, i) =>
              `<article><h2>${[d.reported, d.resolved, d.computers][i]}</h2>${label}</article>`,
          )
          .join("");
    })
    .catch((e) => {
      if ($("#stats")) $("#stats").textContent = e.message;
    });
}
export const pw = (
  name = "password",
  label = "Password",
  attrs = 'required minlength="12"',
) => field(name, label, "password", "", attrs);
export function account(page, param) {
  const title = {
    login: "Welcome back",
    register: "Student registration",
    forgot: "Forgot password?",
    reset: "Choose a new password",
  }[page];
  const login = page === "login",
    register = page === "register";
  const fields =
    (register
      ? field("name", "Full name") +
        field("rollNumber", "Roll number") +
        field("department", "Department")
      : "") +
    (page === "reset" ? "" : field("email", "Email address", "email")) +
    (page === "forgot"
      ? ""
      : pw(
          "password",
          login ? "Password" : "Password · 12+ characters",
          login ? "required" : 'required minlength="12"',
        ));
  const suffix = param && page !== "reset" ? "/" + esc(param) : "";
  $("#root").innerHTML =
    header + `<main class="account">${panelContent()}</main>`;
  function panelContent() {
    return `<section class="panel"><h2>${title}</h2><p>${login ? "Sign in with your campus account." : register ? "Create an account to report and track issues." : page === "forgot" ? "Request a reset link for your account." : "Enter a new password for your account."}</p>${form(fields, { login: "Log in", register: "Create account", forgot: "Request reset link", reset: "Reset password" }[page])}<div class="spread mt-4">${login ? `<a href="#forgot">Forgot password?</a><a href="#register${suffix}">Register as student</a>` : `<a href="#login${suffix}">Back to login</a>`}</div></section>`;
  }
  bind("#edit", async (data) => {
    if (page === "reset") data.token = param;
    const result = await api("auth/" + page, "POST", data);
    if (login) {
      state.user = await api("auth/me");
      go(
        result.role === "student" && param
          ? "report" + (param === "new" ? "" : "/" + param)
          : "dashboard",
      );
    } else
      go(
        "login" + suffix,
        register
          ? "Account created. Log in to continue."
          : page === "forgot"
            ? "If registered, check your inbox."
            : "Password changed.",
      );
  });
}
