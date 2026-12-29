// Executive Dashboard view.

import { api } from "../api.js";
import { renderRadarChart, renderTrendChart } from "../charts.js";
import { esc, formatDate, moduleBadgeClass, moduleLabel, scoreBadgeClass, scoreColor } from "../utils.js";

export async function renderDashboard(root, ctx) {
  const data = await api.dashboard();
  ctx.updateShell({ profile: data.profile, ai: data.ai });

  const comm = data.modules.communication;
  const gd = data.modules.gd;
  const test = data.modules.mock_test;

  const recentRows = data.recent_sessions.length
    ? data.recent_sessions
        .map(
          (s) => `
          <tr>
            <td>
              <div style="font-weight:600">${esc(s.title)}</div>
              <div style="font-size:12px;color:var(--text-muted)">${esc(s.department)} · ${esc(s.role)}</div>
            </td>
            <td><span class="badge ${moduleBadgeClass(s.module)}">${esc(moduleLabel(s.module))}</span></td>
            <td><span class="badge ${scoreBadgeClass(s.score)}" style="font-family:var(--mono)">${s.score}/100</span></td>
            <td style="color:var(--text-muted);font-size:12.5px">${esc(formatDate(s.created_at))}</td>
            <td style="text-align:right">
              <button class="btn btn-secondary btn-sm" data-view-session="${esc(s.id)}">View Report</button>
            </td>
          </tr>
        `
        )
        .join("")
    : "";

  const masteryHtml = data.domain_mastery.length
    ? data.domain_mastery
        .map(
          (d) => `
          <div class="dim-row">
            <div class="dim-row-top">
              <span>${esc(d.domain)} <span style="color:var(--text-muted);font-weight:400">(${d.attempts}x)</span></span>
              <span style="font-family:var(--mono);color:${scoreColor(d.accuracy)}">${d.accuracy}%</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${d.accuracy}%;background:${scoreColor(d.accuracy)}"></div>
            </div>
          </div>
        `
        )
        .join("")
    : `<div class="empty-state" style="padding:20px 10px"><p>Complete a Mock Test to map your strongest and weakest CS/IT domains.</p></div>`;

  root.innerHTML = `
    <div class="stack">
      <section class="hero-banner">
        <div>
          <h2>Welcome back, ${esc(data.profile.name)}</h2>
          <p>
            Prepared for <strong>${esc(data.profile.department)}</strong> · <strong>${esc(data.profile.target_role)}</strong> (${esc(data.profile.experience_level)}).
            Practice voice communication, simulate multi-panel engineering group discussions, and run timed AI mock tests.
          </p>
        </div>
        <div class="hero-actions">
          <a href="#/communication" class="btn btn-hero-light">Analyze Communication</a>
          <a href="#/gd" class="btn btn-hero-ghost">Join AI GD Panel</a>
          <a href="#/mock-test" class="btn btn-hero-ghost">Start Mock Test</a>
        </div>
      </section>

      <section class="grid-4">
        <div class="kpi-card">
          <div class="kpi-label"><span>Overall Readiness</span><span class="badge badge-accent">Composite</span></div>
          <div class="kpi-value" style="color:${data.readiness_score ? scoreColor(data.readiness_score) : "var(--text)"}">
            ${data.readiness_score ? `${data.readiness_score}%` : "—"}
          </div>
          <div class="kpi-meta">${data.total_sessions} session(s) · ${data.total_practice_minutes} min practiced</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Communication AI</span><span class="badge badge-cyan">Speech &amp; STAR</span></div>
          <div class="kpi-value" style="color:${comm.avg_score ? scoreColor(comm.avg_score) : "var(--text)"}">
            ${comm.avg_score ? `${comm.avg_score}` : "—"}
          </div>
          <div class="kpi-meta">${comm.count} analyzed · Best: ${comm.best_score || "—"}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Group Discussion AI</span><span class="badge badge-accent">Panel Sim</span></div>
          <div class="kpi-value" style="color:${gd.avg_score ? scoreColor(gd.avg_score) : "var(--text)"}">
            ${gd.avg_score ? `${gd.avg_score}` : "—"}
          </div>
          <div class="kpi-meta">${gd.count} completed · Best: ${gd.best_score || "—"}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Mock Tests AI</span><span class="badge badge-success">IT / CSE</span></div>
          <div class="kpi-value" style="color:${test.avg_score ? scoreColor(test.avg_score) : "var(--text)"}">
            ${test.avg_score ? `${test.avg_score}%` : "—"}
          </div>
          <div class="kpi-meta">${test.count} submitted · Best: ${test.best_score ? `${test.best_score}%` : "—"}</div>
        </div>
      </section>

      <section class="grid-main-side">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Performance Trend</h3>
              <p class="card-desc">Scores across your last 12 interview assessments</p>
            </div>
          </div>
          <div class="chart-box">${renderTrendChart(data.trend)}</div>
        </div>
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Readiness Radar</h3>
              <p class="card-desc">Balanced view across communication, GD &amp; fundamentals</p>
            </div>
          </div>
          <div class="chart-box">${renderRadarChart(data.radar)}</div>
        </div>
      </section>

      <section class="grid-main-side">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Recent Sessions</h3>
              <p class="card-desc">Open any completed report to inspect AI feedback</p>
            </div>
            <a href="#/history" class="btn btn-secondary btn-sm">View All</a>
          </div>
          ${
            recentRows
              ? `<div class="table-wrap"><table class="data-table">
                  <thead><tr><th>Session</th><th>Module</th><th>Score</th><th>Date</th><th></th></tr></thead>
                  <tbody>${recentRows}</tbody>
                </table></div>`
              : `<div class="empty-state">
                  <h3>No interview sessions yet</h3>
                  <p>Launch any of the three AI modules to generate your first diagnostic scorecard.</p>
                  <div class="row" style="justify-content:center">
                    <a href="#/communication" class="btn btn-primary btn-sm">Try Communication AI</a>
                    <a href="#/mock-test" class="btn btn-secondary btn-sm">Take Mock Test</a>
                  </div>
                </div>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">IT &amp; CSE Domain Mastery</h3>
              <p class="card-desc">Sorted from lowest to highest accuracy for smart revision</p>
            </div>
          </div>
          <div class="dim-list">${masteryHtml}</div>
        </div>
      </section>
    </div>
  `;

  root.querySelectorAll("[data-view-session]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.openSessionModal(btn.dataset.viewSession));
  });
}
