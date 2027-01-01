import {
  api,
  state,
  all,
  field,
  select,
  options,
  area,
  form,
  bind,
  panel,
  esc,
  date,
  badge,
  table,
  pager,
  filters,
  link,
  btn,
  action,
  go,
  priorities,
  statuses,
  $,
  icon,
  toast,
} from "./ui.js";
export async function report(param) {
  const u = state.user;
  const scan = param
    ? await api("computers/qr/" + encodeURIComponent(param))
    : null;
  const labs = await all("labs");
  $("#view").innerHTML = panel(
    form(
      field("roll", "Student ID", "text", u.rollNumber, "disabled") +
        field("student", "Student name", "text", u.name, "disabled") +
        select("labId", "Laboratory", labs, scan?.labId, "labName") +
        select("computerId", "Computer", []) +
        select("category", "Issue category", state.config.categories) +
        select("priority", "Priority", priorities, "Medium") +
        `<small id="hint" class="wide"></small><div class="wide" id="critical"></div>` +
        field(
          "title",
          "Issue title",
          "text",
          "",
          'required minlength="3" maxlength="140"',
        ) +
        field(
          "photo",
          "Photo · optional, up to 5 MB",
          "file",
          "",
          'accept="image/jpeg,image/png,image/webp"',
        ) +
        area(
          "description",
          "Describe the problem",
          "",
          'required minlength="10" maxlength="3000"',
        ),
      "Submit issue " + icon("arrow-right"),
    ),
    "Report details",
  );
  const f = $("#edit"),
    lab = f.elements.labId,
    pc = f.elements.computerId,
    p = f.elements.priority;
  lab.onchange = async () => {
    const value = lab.value;
    pc.innerHTML = '<option value="">Choose a computer</option>';
    if (!value) return;
    try {
      const data = await all("computers?labId=" + value);
      if (lab.value === value)
        pc.innerHTML += options(data, scan?.computerId, "computerCode");
    } catch (e) {
      toast(e.message);
    }
  };
  if (scan) await lab.onchange();
  p.onchange = () => {
    $("#hint").textContent =
      {
        Low: "Minor inconvenience. Practical work can continue.",
        Medium: "Normal use is affected but a workaround exists.",
        High: "This computer cannot be used for the session.",
        Critical: "Multiple systems or laboratory operations are affected.",
      }[p.value] || "";
    $("#critical").innerHTML =
      p.value === "Critical"
        ? area(
            "justification",
            "Explain the impact on the lab",
            "",
            'required minlength="20" maxlength="600"',
          )
        : "";
  };
  p.onchange();
  bind("#edit", async (data, body) => {
    if (!data.photo.size) body.delete("photo");
    if (data.photo.size > 5242880) throw Error("Choose a photo up to 5 MB.");
    const ticket = await api("issues", "POST", body);
    go("issue/" + ticket.id, "Submitted successfully · " + ticket.ticketId);
  });
}
export const issueTable = (items) =>
  table(
    ["Ticket / Issue", "Computer", "Priority", "Status", "Reported"],
    items.map((i) => [
      `<a href="#issue/${i._id}">${esc(i.ticketId)}</a><div>${esc(i.title)}</div>`,
      esc(i.computerId.computerCode),
      badge(i.priority),
      badge(i.status),
      date(i.createdAt),
    ]),
  );
export async function issues(page, q) {
  const p = new URLSearchParams(q);
  if (page === "assigned") p.set("mine", "1");
  const [labs, pcs, data] = await Promise.all([
    all("labs"),
    all("computers"),
    api("issues?" + p),
  ]);
  const pick = (name, title, items, key) =>
    select(name, title, items, q[name], key, "All", false);
  const fields =
    field("q", "Search", "search", q.q, 'placeholder="Ticket or keyword"') +
    pick("labId", "Laboratory", labs, "labName") +
    pick("computerId", "Computer", pcs, "computerCode") +
    pick("category", "Category", state.config.categories) +
    pick("priority", "Priority", priorities) +
    pick("status", "Status", statuses) +
    select("sort", "Sort", ["oldest"], q.sort, null, "Newest first", false);
  const assign =
    page === "assignments"
      ? `<label><input type="checkbox" name="unassigned" value="1" ${q.unassigned ? "checked" : ""}> Unassigned only</label>`
      : "";
  $("#view").innerHTML =
    panel(
      `<form class="filters" id="filters">${fields}${assign}${btn("Apply")}${link(page, "Clear")}</form>`,
    ) +
    panel(
      issueTable(data.items) + pager(data),
      state.user.role === "admin"
        ? `<a class="btn btn-light" href="/api/issues/export?${esc(p)}">${icon("download")} Export CSV</a>`
        : "",
    );
  filters(page);
}
export async function detail(id) {
  const path = "issues/" + encodeURIComponent(id);
  const i = await api(path),
    u = state.user,
    admin = u.role === "admin",
    staff = u.role !== "student",
    status = i.status;
  let controls = "";
  if (
    admin &&
    [
      "Reported",
      "Reopened",
      "Unable to Resolve",
      "Assigned",
      "In Progress",
    ].includes(status)
  ) {
    const techs = await all("users?role=technician&active=1");
    controls += form(
      select(
        "technicianId",
        "Technician",
        techs,
        i.assignedTechnician?._id,
        "name",
      ),
      "Assign technician",
      "assign",
    );
  } else if (
    u.role === "technician" &&
    !i.assignedTechnician &&
    state.config.allowClaim
  )
    controls += form("", "Accept issue", "assign");
  if (
    staff &&
    (admin || i.assignedTechnician?._id === u._id) &&
    status !== "Closed"
  ) {
    const next = {
      Assigned: ["In Progress"],
      "In Progress": ["Resolved", "Unable to Resolve"],
      Resolved: ["Closed"],
    }[status];
    if (next)
      controls += form(
        select("status", "Next status", next, next[0]) +
          area("remarks", "Work notes", "", "") +
          (status === "In Progress"
            ? area("resolutionNote", "Solution · required to resolve", "", "")
            : " "),
        "Update status",
        "status",
      );
    controls += form(
      area("remarks", "Troubleshooting remark"),
      "Add remark",
      "remarks",
    );
  }
  if (status === "Resolved" && (admin || !staff))
    controls += form(
      area("remarks", "What is still wrong?"),
      "Reopen issue",
      "reopen",
    );
  const history = i.statusHistory
    .map(
      (h) =>
        `<article><strong>${esc(h.previousStatus ? h.previousStatus + " → " : "")}${esc(h.newStatus)}</strong><small>${esc(h.updatedBy.name)} · ${date(h.timestamp)}</small><p>${esc(h.remarks)}</p></article>`,
    )
    .join("");
  $("#view").innerHTML =
    `<div class="split"><div>${panel(`<div class="spread">${esc(i.ticketId)} ${badge(status)}</div><h2 class="mt-3">${esc(i.title)}</h2><p>${esc(i.category)} · ${badge(i.priority)}</p><p class="text-break">${esc(i.description)}</p>${i.justification ? `<p>Impact · ${esc(i.justification)}</p>` : ""}${i.hasPhoto ? `<img class="img-fluid rounded" src="/api/${path}/photo" alt="Issue attachment">` : ""}<hr><p>${esc(i.labId.labName)} · ${esc(i.computerId.computerCode)}</p><p>Reported by ${esc(i.reportedBy.name)} · ${esc(i.reportedBy.rollNumber)}</p>Technician · ${esc(i.assignedTechnician?.name || "Unassigned")} ${staff ? link("maintenance?computerId=" + i.computerId._id, "Repair history") : ""}`)}${panel(`<div class="timeline">${history}</div>`, "Activity timeline")}</div><div>${controls ? panel(controls, "Ticket actions") : ""}</div></div>`;
  for (const name of ["assign", "status", "remarks", "reopen"])
    bind("#" + name, async (data) => {
      if (!confirm("Save this ticket update?")) return;
      await api(
        path + "/" + name,
        ["remarks", "reopen"].includes(name) ? "POST" : "PATCH",
        data,
      );
      go("issue/" + id, "Ticket updated");
    });
}
export async function maintenance(q) {
  const data = await api("maintenance?" + new URLSearchParams(q));
  $("#view").innerHTML = panel(
    `<form id="filters" class="filters">${field("q", "Search repairs", "search", q.q, "")}${select("computerId", "Computer", await all("computers"), q.computerId, "computerCode", "All", false)}${btn("Filter")}${link("maintenance", "Clear")}</form>` +
      table(
        ["Computer", "Ticket", "Technician", "Problem", "Solution", "Date"],
        data.items.map((i) => [
          esc(i.computerId.computerCode),
          esc(i.issueId.ticketId),
          esc(i.technicianId.name),
          esc(i.problemDescription),
          esc(i.solution),
          date(i.maintenanceDate),
        ]),
      ) +
      pager(data),
  );
  filters("maintenance");
}
export async function notifications(q) {
  const data = await api("notifications?" + new URLSearchParams(q));
  $("#view").innerHTML = panel(
    action("Mark all as read", "read-all") +
      table(
        ["Ticket", "Notification", "Received", ""],
        data.items.map((i) => [
          link("issue/" + i.issueId, esc(i.title)),
          esc(i.message),
          date(i.createdAt),
          i.isRead ? "Read" : action("Mark read", "read", i._id),
        ]),
      ) +
      pager(data),
  );
}
