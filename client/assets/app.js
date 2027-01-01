import {
  state,
  api,
  $,
  brand,
  link,
  icon,
  esc,
  go,
  action,
  toast,
} from "./ui.js";
import { landing, account } from "./public.js";
import { dashboard } from "./dashboard.js";
import { stopWatching } from "./live.js";
import {
  issues,
  report,
  detail,
  maintenance,
  notifications,
} from "./issues.js";
import { manage, handle, profile, settings } from "./manage.js";
const common = {
  dashboard: ["Dashboard", "grid"],
  issues: ["Issues", "ticket-detailed"],
};
const menus = {
  student: {
    dashboard: common.dashboard,
    report: ["Report an issue", "plus-circle"],
    issues: ["My issues", "ticket-detailed"],
  },
  technician: {
    dashboard: common.dashboard,
    assigned: ["Assigned to me", "person-check"],
    maintenance: ["Maintenance", "tools"],
  },
  admin: {
    ...common,
    assignments: ["Assignments", "person-check"],
    students: ["Students", "mortarboard"],
    technicians: ["Technicians", "people"],
    admins: ["Administrators", "shield-lock"],
    labs: ["Laboratories", "building"],
    computers: ["Computers", "pc-display"],
    maintenance: ["Maintenance", "tools"],
    analytics: ["Analytics & reports", "bar-chart"],
    settings: ["Settings", "gear"],
  },
};
async function poll() {
  if (!state.user || !$("#count")) return;
  try {
    const n = await api("notifications/unread", "GET", undefined, true);
    if ($("#count")) $("#count").textContent = n || "";
  } catch (e) {
    if ($("#count")) $("#count").textContent = "!";
  }
}
function shell(page) {
  const u = state.user,
    menu = {
      ...menus[u.role],
      notifications: ["Notifications", "bell"],
      profile: ["My profile", "person"],
    };
  if (!Object.hasOwn(menu, page) && page !== "issue") return go("dashboard");
  const title = page === "issue" ? "Issue details" : menu[page][0];
  document.title = title + " · LabIssue Tracker";
  $("#root").innerHTML =
    `<div class="workspace"><aside>${brand}<small>${u.role} workspace</small>${Object.entries(
      menu,
    )
      .map(([k, [label, i]]) =>
        link(k, icon(i) + label, "navitem " + (page === k ? "selected" : "")),
      )
      .join(
        "",
      )}${action(icon("box-arrow-right") + " Log out", "logout", "", "navitem")}</aside><div class="content"><div class="top">${action(icon("list") + " Menu", "menu", "", "mobile")}<span class="role">${u.role} portal</span><a href="#notifications" aria-label="Notifications">${icon("bell")}<b id="count"></b></a><details><summary><span class="avatar">${esc(u.name[0].toUpperCase())}</span> ${esc(u.name)} ${icon("chevron-down")}</summary><div>${link("profile", "My profile")}${action("Log out", "logout")}</div></details></div><main class="inner"><div class="spread mb-4"><h2>${title}</h2>${u.role === "student" && page !== "report" ? link("report", icon("plus-lg") + " Report issue", "btn-primary") : ""}</div><div id="view"></div></main></div></div>`;
  poll();
  return true;
}
let running = false;
async function render() {
  stopWatching();
  const [path, query] = location.hash.slice(1).split("?"),
    [page = "home", param] = path.split("/");
  const q = Object.fromEntries(new URLSearchParams(query));
  document.body.classList.remove("opened");
  window.scrollTo(0, 0);
  state.charts.forEach((c) => c.destroy());
  state.charts = [];
  document.title = "LabIssue Tracker";
  if (!page || ["home", "about", "how", "features"].includes(page))
    return landing(page);
  if (["login", "register", "forgot", "reset"].includes(page))
    return account(page, param);
  if (!state.user) {
    try {
      state.user = await api("auth/me");
    } catch (e) {
      if (
        e.message === "Please sign in again." ||
        e.message === "Session expired."
      )
        return go("login" + (page === "report" ? "/" + (param || "new") : ""));
      throw e;
    }
  }
  if (!shell(page)) return;
  state.config = await api("settings");
  switch (page) {
    case "dashboard":
    case "analytics":
      return dashboard(page === "analytics", q);
    case "issues":
    case "assigned":
    case "assignments":
      return issues(page, q);
    case "issue":
      return detail(param);
    case "report":
      return report(param);
    case "maintenance":
      return maintenance(q);
    case "notifications":
      return notifications(q);
    case "settings":
      return settings();
    case "profile":
      return profile();
    default:
      return manage(page, q);
  }
}
async function refresh() {
  if (running) return;
  running = true;
  const hash = location.hash;
  try {
    await render();
  } catch (e) {
    const target = $("#view") || $("#root");
    target.innerHTML = `<div class="panel error">${esc(e.message)} <a href="#home">Home</a> <button class="btn btn-light" id="retry">Retry</button></div>`;
    $("#retry").onclick = refresh;
  } finally {
    running = false;
    if (location.hash !== hash) refresh();
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (b) handle(b.dataset.action, b.dataset.id).catch((e) => toast(e.message));
  if (e.target.closest("aside a")) document.body.classList.remove("opened");
});
window.addEventListener("hashchange", refresh);
setInterval(poll, 20000);
refresh();
