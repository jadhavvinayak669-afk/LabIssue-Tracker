import { watch } from "./live.js";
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
        select(
          "labId",
          "Laboratory",
          labs,
          scan?.labId,
          "labName",
          labs.length ? "Choose a laboratory" : "No laboratories available",
        ) +
        select(
          "computerId",
          "Computer",
          [],
          "",
          null,
          "Choose a laboratory first",
        ) +
        '<div class="wide" id="inventoryNote" role="status"></div>' +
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
  const note = f.querySelector("#inventoryNote");
  const submit = f.querySelector("button");
  lab.disabled = !labs.length;
  let requestNumber = 0;
  function unavailable(placeholder, message = "") {
    pc.replaceChildren(new Option(placeholder, ""));
    pc.disabled = true;
    submit.disabled = true;
    note.textContent = message;
  }
  lab.onchange = async () => {
    const request = ++requestNumber;
    const value = lab.value;
    if (!value)
      return unavailable(
        "Choose a laboratory first",
        labs.length
          ? ""
          : "No active laboratories are registered. Ask your lab administrator to add a laboratory and its computers, then refresh this page.",
      );
    unavailable("Loading computers…");
    try {
      const data = await all("computers?labId=" + value);
      if (request !== requestNumber) return;
      if (!data.length)
        return unavailable(
          "No computers available",
          "This laboratory has no active computers. Choose another lab or ask your lab administrator to register the computers.",
        );
      pc.replaceChildren(new Option("Choose a computer", ""));
      for (const computer of data)
        pc.add(
          new Option(
            computer.computerCode,
            computer._id,
            false,
            scan?.computerId === computer._id,
          ),
        );
      pc.disabled = false;
      submit.disabled = false;
    } catch (e) {
      if (request !== requestNumber) return;
      unavailable("Computers unavailable", e.message + " ");
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn btn-light";
      retry.textContent = "Retry";
      retry.onclick = lab.onchange;
      note.append(retry);
    }
  };
  lab.onchange();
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
    [
      "Ticket / Issue",
      "Computer",
      "Technician",
      "Priority",
      "Status",
      "Reported",
    ],
    items.map((i) => [
      `<a href="#issue/${i._id}">${esc(i.ticketId)}</a><div>${esc(i.title)}</div>`,
      esc(i.computerId.computerCode),
      esc(i.assignedTechnician?.name || "Unassigned"),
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
      '<div id="results">' + issueTable(data.items) + pager(data) + "</div>",
      state.user.role === "admin"
        ? `<a class="btn btn-light" href="/api/issues/export?${esc(p)}">${icon("download")} Export CSV</a>`
        : "",
    );
  filters(page);
  watch(["issues?" + p], [data], (fresh) => {
    $("#results").innerHTML = issueTable(fresh.items) + pager(fresh);
  });
}
export async function detail(id) {
  const path = "issues/" + encodeURIComponent(id);
  const issue = await api(path);
  const techs =
    state.user.role === "admin"
      ? await all("users?role=technician&active=1")
      : [];
  showTicket(issue, techs, path, id);
  watch(
    [path],
    [issue],
    (fresh) => {
      const drafts = [...document.querySelectorAll("#view textarea")].map(
        (el) => [el.form.id, el.name, el.value, el === document.activeElement],
      );
      showTicket(fresh, techs, path, id);
      for (const [formId, name, value, focused] of drafts) {
        const input = document.getElementById(formId)?.elements.namedItem(name);
        if (input && value) {
          input.value = value;
          if (focused) input.focus({ preventScroll: true });
        }
      }
    },
    state.user.role === "technician"
      ? () => {
          $("#view").replaceChildren();
          go("assigned", "This ticket is no longer assigned to you.");
        }
      : undefined,
  );
}
function showTicket(i, techs, path, id) {
  const u = state.user,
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
    controls += techs.length
      ? form(
          select(
            "technicianId",
            "Technician",
            techs.map((t) => ({ ...t, label: t.name + " · " + t.employeeId })),
            i.assignedTechnician?._id ??
              (techs.length === 1 ? techs[0]._id : undefined),
            "label",
            "Choose a technician",
          ),
          "Assign technician",
          "assign",
        )
      : "<p>No active technicians available.</p>";
    controls += link("technicians?ticket=" + i._id, "+ Add technician");
  }
  if (
    u.role === "technician" &&
    i.assignedTechnician?._id === u._id &&
    status !== "Closed"
  ) {
    const next = {
      Assigned: ["In Progress"],
      "In Progress": ["Resolved", "Unable to Resolve"],
      Resolved: ["Closed"],
    }[status];
    if (next)
      controls += form(
        '<label>Next status<select class="form-select" name="status" required>' +
          options(next, next[0]) +
          "</select></label>" +
          area("remarks", "Work notes", "", "") +
          (status === "In Progress"
            ? area(
                "resolutionNote",
                "Solution · required to resolve",
                "",
                'required minlength="5" maxlength="2000"',
              )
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
  if (status === "Resolved" && u.role === "student")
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
  const assignment = $("#assign");
  if (assignment && ["Assigned", "In Progress"].includes(status)) {
    const picker = assignment.elements.technicianId;
    const button = assignment.querySelector("button");
    button.textContent = "Reassign technician";
    picker.onchange = () => {
      button.disabled =
        !picker.value || picker.value === i.assignedTechnician?._id;
    };
    picker.onchange();
  }
  const statusForm = $("#status");
  if (statusForm) {
    const fields = statusForm.elements;
    fields.status.onchange = () => {
      const resolving = fields.status.value === "Resolved";
      if (fields.resolutionNote) {
        fields.resolutionNote.required = resolving;
        fields.resolutionNote.disabled = !resolving;
        fields.resolutionNote.closest("label").hidden = !resolving;
      }
      fields.remarks.required = fields.status.value === "Unable to Resolve";
      statusForm.querySelector("button").textContent = resolving
        ? "Mark as resolved"
        : "Update status";
    };
    fields.status.onchange();
  }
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
  const path = "maintenance?" + new URLSearchParams(q);
  const data = await api(path);
  $("#view").innerHTML = panel(
    `<form id="filters" class="filters">${field("q", "Search repairs", "search", q.q, "")}${select("computerId", "Computer", await all("computers"), q.computerId, "computerCode", "All", false)}${btn("Filter")}${link("maintenance", "Clear")}</form><div id="repairs"></div>`,
  );
  function draw(data) {
    $("#repairs").innerHTML =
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
      ) + pager(data);
  }
  draw(data);
  watch([path], [data], draw);
  filters("maintenance");
}
export async function notifications(q) {
  const path = "notifications?" + new URLSearchParams(q);
  const data = await api(path);
  function draw(data) {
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
  draw(data);
  watch([path], [data], draw);
}
