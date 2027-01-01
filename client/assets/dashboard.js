import {
  state,
  api,
  $,
  link,
  icon,
  panel,
  empty,
  field,
  btn,
  bind,
  go,
  esc,
} from "./ui.js";
import { issueTable } from "./issues.js";
import { watch } from "./live.js";
const titles = {
  category: "Issues by category",
  status: "Issue status",
  priority: "Issue priority",
  timeline: "Reports over time",
  computers: "Most reported computers",
  labs: "Issues by laboratory",
  technicians: "Resolutions by technician",
};
const colors = [
  "#2563eb",
  "#14b892",
  "#f6af38",
  "#8869ed",
  "#ed6279",
  "#53b8e8",
  "#7b8aa5",
];
function chart(key, data) {
  const line = key === "timeline",
    ring = ["status", "priority"].includes(key);
  const horizontal = !line && !ring;
  const canvas = $("#" + key);
  if (!data.length) {
    canvas.parentElement.innerHTML = empty;
    return;
  }
  if (horizontal)
    canvas.parentElement.style.height = Math.max(250, data.length * 36) + "px";
  state.charts.push(
    new Chart(canvas, {
      type: line ? "line" : ring ? "doughnut" : "bar",
      data: {
        labels: data.map((d) => d._id),
        datasets: [
          {
            label: "Issues",
            data: data.map((d) => d.count),
            backgroundColor: line ? "#2563eb20" : ring ? colors : "#467df3",
            borderColor: line ? "#2563eb" : "white",
            borderRadius: 5,
            fill: true,
            tension: 0.25,
            maxBarThickness: 26,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        indexAxis: horizontal ? "y" : "x",
        plugins: { legend: { display: ring, position: "bottom" } },
        scales: ring
          ? {}
          : {
              [line ? "y" : "x"]: {
                beginAtZero: true,
                ticks: { precision: 0 },
              },
              ...(horizontal
                ? {
                    y: {
                      ticks: {
                        callback: function (v) {
                          const label = this.getLabelForValue(v);
                          return label.length > 21
                            ? label.slice(0, 20) + "…"
                            : label;
                        },
                      },
                    },
                  }
                : {}),
            },
      },
    }),
  );
}
export async function dashboard(analytics, q) {
  const paths = [
    "analytics/overview" + (analytics ? "?" + new URLSearchParams(q) : ""),
  ];
  if (!analytics) paths.push("issues?limit=5");
  const initial = await Promise.all(paths.map((path) => api(path)));
  const keys = analytics
    ? Object.keys(titles)
    : [
        "status",
        "timeline",
        ...(state.user.role === "technician" ? ["computers", "priority"] : []),
      ];
  function draw(stats, tickets) {
    const cards = Object.entries(stats.cards)
      .map(
        ([label, value], n) =>
          `<article><span class="tile">${icon(["ticket-detailed", "clock", "tools", "check-circle", "pc-display", "wrench"][n])}</span><div><small>${label}</small><strong>${value}</strong></div></article>`,
      )
      .join("");
    const recent = analytics
      ? ""
      : panel(
          issueTable(tickets.items),
          `<div class="spread">Recent issues ${link(state.user.role === "technician" ? "assigned" : "issues", "View all →")}</div>`,
        );
    state.charts.forEach((c) => c.destroy());
    state.charts = [];
    $("#overview").innerHTML =
      `<div class="metrics">${cards}</div><div class="charts">${keys.map((k) => panel(`<div class="plot"><canvas id="${k}"></canvas></div>`, titles[k])).join("")}</div>` +
      recent;
    keys.forEach((k) => chart(k, stats[k]));
  }
  const range = analytics
    ? panel(
        `<form id="range" class="filters">${field("from", "From · UTC", "date", q.from, "")}${field("to", "Through · UTC", "date", q.to, "")}${btn("Apply")}${[1, 7, 30].map((n) => btn(n === 1 ? "Today" : "Last " + n + " days", 'type="button" data-days="' + n + '"', "btn-light")).join("")}${link("analytics", "All time")}<a class="btn btn-light" href="/api/issues/export?${esc(new URLSearchParams(q))}">Export CSV</a></form><small>Dates filter ticket creation. Computer counts reflect current inventory.</small>`,
      )
    : "";
  $("#view").innerHTML = range + '<div id="overview"></div>';
  draw(...initial);
  watch(paths, initial, draw);
  bind("#range", (v) => go("analytics?" + new URLSearchParams(v)));
  document.querySelectorAll("[data-days]").forEach(
    (b) =>
      (b.onclick = () => {
        const day = (n) =>
          new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
        go("analytics?from=" + day(b.dataset.days - 1) + "&to=" + day(0));
      }),
  );
}
