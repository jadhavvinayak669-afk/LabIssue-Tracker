export const $ = (s) => document.querySelector(s);
export const esc = (s) =>
  String(s ?? "").replace(
    /[<>&"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const icon = (n) => `<i class="bi bi-${n}" aria-hidden="true"></i>`;
export const brand = `<a class="brand" href="#home"><span>${icon("pc-display-horizontal")}</span>LabIssue<b>Tracker</b></a>`;
export const state = { user: null, config: {}, charts: [] };
export const date = (v) =>
  new Date(v).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export const priorities = ["Low", "Medium", "High", "Critical"],
  statuses = [
    "Reported",
    "Assigned",
    "In Progress",
    "Resolved",
    "Reopened",
    "Unable to Resolve",
    "Closed",
  ],
  hardware = ["Working", "Under Maintenance", "Not Working", "Retired"];
export const badge = (v) =>
  `<span class="badge-pill ${["Resolved", "Closed", "Working", "Low"].includes(v) ? "green" : ["Critical", "High", "Unable to Resolve", "Not Working"].includes(v) ? "red" : ["Medium", "In Progress", "Under Maintenance"].includes(v) ? "gold" : ""}">${esc(v)}</span>`;
let timer,
  busy = 0;
export function toast(msg) {
  clearTimeout(timer);
  $("#toast").textContent = msg;
  timer = setTimeout(() => ($("#toast").textContent = ""), 4600);
}
export async function api(path, method = "GET", body, quiet = false) {
  if (!quiet) {
    busy++;
    $("#loading").hidden = false;
  }
  try {
    const file = body instanceof FormData;
    const res = await fetch("/api/" + path, {
      method,
      headers: {
        "X-LabIssue": "1",
        ...(!file && body ? { "Content-Type": "application/json" } : {}),
      },
      body: file ? body : JSON.stringify(body),
    });
    const result = await res.json();
    if (!res.ok) {
      if (res.status === 401 && state.user) {
        state.user = null;
        location.hash = "login";
      }
      throw Object.assign(Error(result.error || "Request failed."), {
        status: res.status,
      });
    }
    return result.data;
  } catch (e) {
    if (e instanceof TypeError || e instanceof SyntaxError)
      throw Error("Cannot reach the server. Please retry.");
    throw e;
  } finally {
    if (!quiet) $("#loading").hidden = !--busy;
  }
}
export async function all(path) {
  let items = [],
    page = 1,
    total;
  do {
    const data = await api(
      path + (path.includes("?") ? "&" : "?") + "limit=100&page=" + page++,
    );
    items.push(...data.items);
    total = data.total;
    if (!data.items.length) break;
  } while (items.length < total);
  return items;
}
export const link = (href, label, cls = "btn-light") =>
  `<a href="#${esc(href)}" class="btn ${cls}">${label}</a>`;
export const btn = (label, attrs = "", cls = "btn-primary") =>
  `<button class="btn ${cls}" ${attrs}>${label}</button>`;
export const field = (
  name,
  label,
  type = "text",
  value = "",
  attrs = "required",
) =>
  `<label>${label}<input class="form-control" name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
export const area = (name, label, value = "", attrs = "required") =>
  `<label class="wide">${label}<textarea class="form-control" rows="4" name="${name}" ${attrs}>${esc(value)}</textarea></label>`;
export const options = (items, value = "", key) =>
  items
    .map((x) => {
      const v = key ? x._id : x;
      return `<option value="${esc(v)}" ${v === value ? "selected" : ""}>${esc(key ? x[key] : x)}</option>`;
    })
    .join("");
export const select = (
  name,
  label,
  items,
  value,
  key,
  placeholder = "Select…",
  required = true,
) =>
  `<label>${label}<select class="form-select" name="${name}" ${required ? "required" : ""}><option value="">${placeholder}</option>${options(items, value, key)}</select></label>`;
export const form = (content, submit, id = "edit") =>
  `<form id="${id}" class="fields">${content}<div class="error wide" role="alert"></div><div class="wide">${btn(submit)}</div></form>`;
export function bind(selector, fn) {
  const f = $(selector);
  if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const submit = f.querySelector('button[type="submit"], button:not([type])');
    submit.disabled = true;
    const err = f.querySelector(".error");
    if (err) err.textContent = "";
    try {
      const data = new FormData(f);
      await fn(Object.fromEntries(data), data);
    } catch (e) {
      if (err) err.textContent = e.message;
      else toast(e.message);
    } finally {
      submit.disabled = false;
    }
  };
}
export const panel = (body, title = "") =>
  `<section class="panel">${title ? `<h3>${title}</h3>` : ""}${body}</section>`;
export const empty = `<div class="empty">${icon("inbox")} No records found</div>`;
export const table = (headers, rows) =>
  !rows.length
    ? empty
    : `<div class="table-responsive"><table class="table align-middle"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
export function pager({ page, total }, limit = 12) {
  const url = (n) => {
    const [base, q] = location.hash.slice(1).split("?"),
      p = new URLSearchParams(q);
    p.set("page", n);
    return base + "?" + p;
  };
  return `<div class="spread mt-3"><small>${total} records · Page ${page} of ${Math.ceil(total / limit) || 1}</small><div>${page > 1 ? link(url(page - 1), "Previous") : ""} ${page * limit < total ? link(url(page + 1), "Next") : ""}</div></div>`;
}
export function filters(page) {
  bind("#filters", (data) => {
    const q = new URLSearchParams(Object.entries(data).filter(([, v]) => v));
    location.hash = page + (q.size ? "?" + q : "");
  });
}
export function go(route, message) {
  if (message) toast(message);
  if (location.hash === "#" + route)
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = route;
}
export const action = (label, name, id = "", cls = "btn-light") =>
  btn(label, `type="button" data-action="${name}" data-id="${esc(id)}"`, cls);
