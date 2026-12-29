// Session History & Printable Performance Reports view.

import { api } from "../api.js";
import {
  engineBadge,
  esc,
  formatDate,
  formatDuration,
  moduleBadgeClass,
  moduleLabel,
  scoreBadgeClass,
  toast,
} from "../utils.js";

export async function renderHistory(root, ctx) {
  let activeFilter = "all";

  async function loadAndRender() {
    const { sessions } = await api.listHistory(activeFilter);

    const rowsHtml = sessions.length
      ? sessions
          .map(
            (s) => `
          <tr>
            <td>
              <div style="font-weight:600">${esc(s.title)}</div>
              <div style="font-size:12px;color:var(--text-muted)">${esc(s.summary.slice(0, 110))}${s.summary.length > 110 ? "…" : ""}</div>
            </td>
            <td><span class="badge ${moduleBadgeClass(s.module)}">${esc(moduleLabel(s.module))}</span></td>
            <td><span class="badge ${scoreBadgeClass(s.score)}" style="font-family:var(--mono)">${s.score}/100</span></td>
            <td>${engineBadge(s.engine)}</td>
            <td style="font-family:var(--mono);font-size:12.5px;color:var(--text-muted)">${formatDuration(s.duration_seconds)}</td>
            <td style="font-size:12.5px;color:var(--text-muted)">${esc(formatDate(s.created_at))}</td>
            <td style="text-align:right;white-space:nowrap">
              <button class="btn btn-secondary btn-sm" data-open-id="${esc(s.id)}">Report</button>
              <button class="btn btn-danger btn-sm" data-del-id="${esc(s.id)}">Delete</button>
            </td>
          </tr>
        `
          )
          .join("")
      : "";

    root.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="row-between" style="margin-bottom:14px">
            <div class="row" id="histFilters">
              ${[
                ["all", "All Modules"],
                ["communication", "Communication"],
                ["gd", "Group Discussion"],
                ["mock_test", "Mock Tests"],
              ]
                .map(
                  ([key, label]) =>
                    `<button type="button" class="chip-toggle ${activeFilter === key ? "selected" : ""}" data-filter="${key}">${label}</button>`
                )
                .join("")}
            </div>
            <div class="row">
              <button type="button" class="btn btn-secondary btn-sm" id="exportJsonBtn" ${sessions.length ? "" : "disabled"}>Export JSON</button>
              <button type="button" class="btn btn-danger btn-sm" id="clearAllBtn" ${sessions.length ? "" : "disabled"}>Clear History</button>
            </div>
          </div>

          ${
            rowsHtml
              ? `<div class="table-wrap"><table class="data-table">
                  <thead><tr><th>Session</th><th>Module</th><th>Score</th><th>Engine</th><th>Time</th><th>Date</th><th></th></tr></thead>
                  <tbody>${rowsHtml}</tbody>
                </table></div>`
              : `<div class="empty-state">
                  <h3>No saved sessions in this view</h3>
                  <p>Complete a Communication analysis, Group Discussion, or Mock Test to see full printable reports here.</p>
                </div>`
          }
        </div>
      </div>
    `;

    root.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter;
        loadAndRender();
      });
    });

    root.querySelectorAll("[data-open-id]").forEach((btn) => {
      btn.addEventListener("click", () => ctx.openSessionModal(btn.dataset.openId));
    });

    root.querySelectorAll("[data-del-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await api.deleteHistoryItem(btn.dataset.delId);
          toast("Session deleted.", "success");
          loadAndRender();
        } catch (err) {
          toast(err.message, "error");
        }
      });
    });

    root.querySelector("#exportJsonBtn")?.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(sessions, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ai-interview-history-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast("History exported as JSON.", "success");
    });

    root.querySelector("#clearAllBtn")?.addEventListener("click", async () => {
      if (!confirm("Delete ALL saved interview sessions? This cannot be undone.")) return;
      try {
        await api.clearHistory();
        toast("All session history cleared.", "success");
        loadAndRender();
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }

  await loadAndRender();
}
