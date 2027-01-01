import { $, api, bind, brand, esc, go, icon, state } from "./ui.js";

const portals = [
  ["student", "Student", "mortarboard"],
  ["admin", "Admin", "shield-check"],
  ["technician", "Technician", "tools"],
];

export function login(destination) {
  const suffix = destination ? "/" + esc(destination) : "";
  document.title = "Log in · LabIssue Tracker";
  $("#root").innerHTML = `
    <main class="signin">
      <section class="signin-art" aria-label="LabIssue Tracker">
        ${brand}
        <div class="signin-intro">
          <h1>Computer lab<br>support portal</h1>
          <p>Report a problem, follow a repair or manage your campus labs.</p>
        </div>
        <img src="/assets/workstations.svg" alt="">
      </section>
      <section class="signin-body" aria-labelledby="welcome">
        <a href="#home" class="home-link">${icon("arrow-left")} Back to home</a>
        <div class="signin-inner">
          <h2 id="welcome">Welcome back</h2>
          <p>Choose your role and enter your login details.</p>
          <form id="loginForm">
            <fieldset>
              <legend class="visually-hidden">Log in as</legend>
              <div class="portal-options">
              ${portals
                .map(
                  ([value, label, symbol], i) => `
                <label>
                  <input type="radio" name="role" value="${value}" ${i === 0 ? "checked" : ""} required>
                  ${icon(symbol)}<span>${label}</span>
                </label>`,
                )
                .join("")}
              </div>
            </fieldset>
            <label for="loginEmail">Email address</label>
            <div class="signin-input">${icon("envelope")}
              <input id="loginEmail" name="email" type="email" autocomplete="username" required placeholder="you@college.edu">
            </div>
            <div class="spread">
              <label for="loginPassword">Password</label>
              <a href="#forgot${suffix}">Forgot password?</a>
            </div>
            <div class="signin-input">${icon("lock")}
              <input id="loginPassword" name="password" type="password" autocomplete="current-password" required placeholder="Enter your password">
              <button type="button" id="reveal" aria-label="Show password">${icon("eye")}</button>
            </div>
            <div class="error" role="alert"></div>
            <button class="btn btn-primary" type="submit"><span aria-live="polite">Log in as Student</span> ${icon("arrow-right")}</button>
          </form>
          <div class="signin-help"></div>
        </div>
      </section>
    </main>`;

  const form = $("#loginForm");
  const password = $("#loginPassword");
  const toggle = $("#reveal");
  const showPassword = (visible) => {
    password.type = visible ? "text" : "password";
    toggle.innerHTML = icon(visible ? "eye-slash" : "eye");
    toggle.setAttribute(
      "aria-label",
      visible ? "Hide password" : "Show password",
    );
  };
  toggle.onclick = () => showPassword(password.type === "password");
  function updateRole() {
    const role = form.elements.role.value;
    const [, label] = portals.find(([value]) => value === role);
    form.querySelector('[type="submit"] span').textContent =
      "Log in as " + label;
    form.querySelector(".error").textContent = "";
    showPassword(false);
    $(".signin-help").innerHTML =
      role === "student"
        ? `New student? <a href="#register${suffix}">Create an account</a>`
        : `Use the ${label.toLowerCase()} account issued by your college.`;
  }
  for (const radio of form.elements.role) radio.onchange = updateRole;
  updateRole();
  bind("#loginForm", async (credentials) => {
    const group = form.querySelector("fieldset");
    group.disabled = true;
    try {
      const { role } = await api("auth/login", "POST", credentials);
      state.user = await api("auth/me");
      go(
        role === "student" && destination
          ? "report" + (destination === "new" ? "" : "/" + destination)
          : "dashboard",
      );
    } finally {
      group.disabled = false;
    }
  });
}
