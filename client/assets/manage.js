import {
  state,
  api,
  all,
  field,
  area,
  select,
  form,
  bind,
  panel,
  table,
  esc,
  badge,
  pager,
  filters,
  btn,
  action,
  link,
  go,
  hardware,
  $,
  toast,
} from "./ui.js";
import { pw } from "./public.js";
export function profile() {
  const u = state.user;
  $("#view").innerHTML = panel(
    form(
      field("name", "Full name", "text", u.name) +
        field("department", "Department", "text", u.department) +
        field("email", "Email", "text", u.email, "disabled") +
        field(
          "id",
          "College ID",
          "text",
          u.rollNumber || u.employeeId,
          "disabled",
        ) +
        pw("currentPassword", "Current password · for changes", "") +
        pw("password", "New password · optional", 'minlength="12"'),
      "Save profile",
    ),
  );
  bind("#edit", async (data) => {
    if (!data.password) {
      delete data.password;
      delete data.currentPassword;
    }
    await api("auth/me", "PUT", data);
    if (data.password) {
      state.user = null;
      go("login", "Password changed. Please sign in.");
    } else {
      state.user = await api("auth/me");
      go("profile", "Profile saved");
    }
  });
}
export function settings() {
  const c = state.config;
  const check = (key, label) =>
    `<label><input type="checkbox" name="${key}" ${c[key] ? "checked" : ""}> ${label}</label>`;
  $("#view").innerHTML = panel(
    form(
      check("registration", "Open student registration") +
        area(
          "categories",
          "Issue categories · one per line",
          c.categories.join("\n"),
          'required rows="18"',
        ),
      "Save settings",
    ),
  );
  $("#edit textarea").rows = 18;
  bind("#edit", async (d) => {
    await api("settings", "PUT", {
      registration: !!d.registration,
      categories: d.categories
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    });
    go("settings", "Settings saved");
  });
}
let rows = [],
  resource,
  role,
  current;
export async function manage(page, q) {
  role = { students: "student", technicians: "technician", admins: "admin" }[
    page
  ];
  resource = role ? "users" : page;
  current = page;
  const p = new URLSearchParams(q);
  p.delete("ticket");
  if (role) p.set("role", role);
  const data = await api(resource + "?" + p);
  rows = data.items;
  const head = role
    ? ["Name", "Email", "College ID", "Status"]
    : page === "labs"
      ? ["Laboratory", "Code", "Building", "Status"]
      : ["Computer", "Laboratory", "OS", "Status"];
  const body = rows.map((r) => {
    const active = badge(r.isActive ? "Active" : "Inactive");
    const cells = role
      ? [esc(r.name), esc(r.email), esc(r.rollNumber || r.employeeId), active]
      : page === "labs"
        ? [esc(r.labName), esc(r.labCode), esc(r.building), active]
        : [
            esc(r.computerCode),
            esc(r.labId.labName),
            esc(r.operatingSystem),
            badge(r.currentStatus),
          ];
    const extra = role
      ? action(r.isActive ? "Deactivate" : "Activate", "toggle", r._id)
      : page === "labs"
        ? r.isActive
          ? action("Remove", "remove", r._id)
          : ""
        : action("Print QR", "qr", r._id) +
          " " +
          link("maintenance?computerId=" + r._id, "History");
    return [
      ...cells,
      r._id === state.user._id
        ? link("profile", "My profile")
        : action("Edit", "edit", r._id) + " " + extra,
    ];
  });
  $("#view").innerHTML =
    `<div id="editor"></div>` +
    panel(
      `<form class="filters" id="filters">${field("q", "Search", "search", q.q, "")}${btn("Search")}${link(page, "Clear")}${action("+ Add " + (role || (page === "labs" ? "laboratory" : "computer")), "edit", "", "btn-primary")}</form>` +
        table([...head, "Actions"], body) +
        pager(data),
    );
  filters(page);
  if (page === "technicians" && /^[a-f\d]{24}$/i.test(q.ticket))
    await handle("edit", "");
}
export async function handle(name, id) {
  const route = location.hash.slice(1);
  const ticket = new URLSearchParams(route.split("?")[1]).get("ticket");
  const back =
    current === "technicians" && /^[a-f\d]{24}$/i.test(ticket)
      ? "issue/" + ticket
      : null;
  if (name === "logout") {
    await api("auth/logout", "POST");
    state.user = null;
    toast("");
    go("login");
    return;
  }
  if (name === "menu") {
    document.body.classList.toggle("opened");
    return;
  }
  if (name === "read" || name === "read-all") {
    await api("notifications/" + (id ? id + "/read" : "read-all"), "PATCH");
    go(route);
    return;
  }
  if (name === "cancel") {
    if (back) return go(back);
    $("#editor").innerHTML = "";
    return;
  }
  if (name === "print") {
    window.print();
    return;
  }
  const r = rows.find((v) => v._id === id) || {};
  if (name === "qr") {
    $("#editor").innerHTML = panel(
      `<div id="print"><h2>${esc(r.computerCode)}</h2><img width="240" src="/api/computers/${id}/qr" alt="Scan to report an issue"><p>Scan to report a technical issue</p></div>${action("Print", "print")} ${action("Close", "cancel")}`,
    );
    window.scrollTo(0, 0);
    return;
  }
  if (["toggle", "remove"].includes(name)) {
    if (!confirm("Change availability of this record?")) return;
    if (name === "toggle")
      await api("users/" + id + "/active", "PATCH", { isActive: !r.isActive });
    else await api("labs/" + id, "DELETE");
    go(route, "Record updated");
    return;
  }
  if (name !== "edit") return;
  const f = (key, label, req = "required") =>
    field(key, label, "text", r[key], req);
  let fields;
  if (role)
    fields =
      f("name", "Full name") +
      field("email", "Email", "email", r.email) +
      f("department", "Department") +
      (role === "student"
        ? f("rollNumber", "Roll number")
        : f("employeeId", "Employee ID")) +
      pw(
        "password",
        id ? "Reset password · optional" : "Password · 12+ characters",
        (id ? "" : "required ") + 'minlength="12"',
      );
  else if (current === "labs")
    fields =
      f("labName", "Lab name") +
      f("labCode", "Lab code") +
      f("building", "Building") +
      f("floor", "Floor") +
      area("description", "Description", r.description, "") +
      `<label><input type="checkbox" name="isActive" ${r.isActive !== false ? "checked" : ""}> Active</label>`;
  else
    fields =
      f("computerCode", "Computer code") +
      select(
        "labId",
        "Laboratory",
        await all("labs?active=1"),
        r.labId?._id,
        "labName",
      ) +
      f("processorDetails", "Processor", "") +
      f("operatingSystem", "Operating system", "") +
      field(
        "installedSoftware",
        "Installed software · comma separated",
        "text",
        r.installedSoftware?.join(", "),
        "",
      ) +
      select("currentStatus", "Status", hardware, r.currentStatus || "Working");
  $("#editor").innerHTML = panel(
    form(fields, "Save") + action("Cancel", "cancel"),
    id ? "Edit record" : "New record",
  );
  window.scrollTo(0, 0);
  bind("#edit", async (data) => {
    if (role) {
      if (!id) data.role = role;
      if (!data.password) delete data.password;
    } else if (current === "labs") data.isActive = !!data.isActive;
    else
      data.installedSoftware = data.installedSoftware
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
    await api(resource + (id ? "/" + id : ""), id ? "PUT" : "POST", data);
    go(
      back || route,
      back
        ? "Technician saved. Choose their name to assign the ticket."
        : "Record saved",
    );
  });
}
