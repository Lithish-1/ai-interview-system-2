// AI Mock Test Center view (IT & CSE).

import { api } from "../api.js";
import { engineBadge, esc, formatDuration, scoreBadgeClass, scoreColor, toast } from "../utils.js";

export function renderMockTestReportHtml(r) {
  const domainBars = (r.domain_breakdown || [])
    .map(
      (d) => `
      <div class="dim-row">
        <div class="dim-row-top">
          <span>${esc(d.domain)} <span style="color:var(--text-muted);font-weight:400">(${d.questions} q)</span></span>
          <span style="font-family:var(--mono);color:${scoreColor(d.accuracy)}">${d.accuracy}%</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${d.accuracy}%;background:${scoreColor(d.accuracy)}"></div>
        </div>
      </div>
    `
    )
    .join("");

  const reviewsHtml = (r.reviews || [])
    .map((q, idx) => {
      const statusBadge =
        q.status === "correct" || q.status === "strong"
          ? `<span class="badge badge-success">${q.score}% · ${esc(q.status)}</span>`
          : q.status === "partial"
          ? `<span class="badge badge-warning">${q.score}% · partial</span>`
          : `<span class="badge badge-danger">${q.score}% · ${esc(q.status)}</span>`;

      let answerBlock = "";
      if (q.type === "mcq") {
        const userOpt = q.user_answer >= 0 ? q.options?.[q.user_answer] : "Skipped";
        const corrOpt = q.options?.[q.correct_index] ?? "";
        answerBlock = `
          <div style="font-size:13px;color:var(--text-secondary)">
            <div><strong>Your answer:</strong> ${esc(userOpt)}</div>
            <div><strong>Correct answer:</strong> <span style="color:var(--success);font-weight:600">${esc(corrOpt)}</span></div>
          </div>
        `;
      } else {
        answerBlock = `
          ${q.code ? `<pre class="code-block" style="margin:8px 0">${esc(q.code)}</pre>` : ""}
          <div style="font-size:13px;color:var(--text-secondary);margin-top:6px">
            <strong>Your response:</strong>
            <div class="transcript-box" style="margin-top:4px;font-size:12.8px">${esc(q.user_answer || "No response submitted.")}</div>
          </div>
          ${
            q.missing_concepts?.length
              ? `<div class="row" style="margin-top:8px"><span style="font-size:12px;color:var(--text-muted)">Missed concepts:</span>${q.missing_concepts
                  .map((c) => `<span class="badge badge-warning">${esc(c)}</span>`)
                  .join("")}</div>`
              : ""
          }
          <div style="font-size:13px;color:var(--text-secondary);margin-top:8px">
            <strong>Sample strong answer:</strong>
            <div class="transcript-box" style="margin-top:4px;font-size:12.8px">${esc(q.sample_answer || "")}</div>
          </div>
        `;
      }

      return `
        <div class="card" style="padding:16px">
          <div class="row-between" style="margin-bottom:8px">
            <div class="row">
              <span class="badge badge-neutral">Q${idx + 1}</span>
              <span class="badge badge-accent">${esc(q.domain)}</span>
              <span class="badge badge-cyan">${esc(q.type.replace("_", " "))}</span>
            </div>
            ${statusBadge}
          </div>
          <div style="font-size:14px;font-weight:600;margin-bottom:8px">${esc(q.prompt)}</div>
          ${answerBlock}
          <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);font-size:12.8px;color:var(--text-secondary)">
            <strong>AI Explanation:</strong> ${esc(q.explanation || q.feedback || "")}
          </div>
        </div>
      `;
    })
    .join("");

  return `
    <div class="stack">
      <div class="card">
        <div class="row-between">
          <div class="score-ring-wrap">
            <div class="score-big" style="border:6px solid ${scoreColor(r.overall_score)}; color:${scoreColor(r.overall_score)}">
              ${Math.round(r.overall_score)}%
            </div>
            <div>
              <div class="row" style="margin-bottom:5px">
                <h3 style="margin:0;font-size:18px">${esc(r.grade_band || "Mock Test Complete")}</h3>
                ${engineBadge(r.engine)}
              </div>
              <p style="margin:0;font-size:13.5px;color:var(--text-secondary)">
                ${r.passed_count}/${r.total_questions} questions passed · ${esc(r.role)} (${esc(r.difficulty)}) · Time: ${formatDuration(r.time_spent_seconds)}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h4 class="card-title" style="margin-bottom:12px">Domain Accuracy Breakdown</h4>
          <div class="dim-list">${domainBars}</div>
        </div>
        <div class="card">
          <h4 class="card-title" style="margin-bottom:10px">Personalized Study Roadmap</h4>
          <ul class="bullet-list">${(r.study_roadmap || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
          ${
            r.weak_domains?.length
              ? `<div class="row" style="margin-top:12px"><span style="font-size:12px;font-weight:600;color:var(--danger)">Focus areas:</span>${r.weak_domains
                  .map((d) => `<span class="badge badge-danger">${esc(d)}</span>`)
                  .join("")}</div>`
              : `<div style="margin-top:12px"><span class="badge badge-success">No critical weak domains detected ✓</span></div>`
          }
        </div>
      </div>

      <div class="stack" style="gap:12px">
        <h3 style="margin:4px 0 0;font-size:16px">Question-by-Question AI Review</h3>
        ${reviewsHtml}
      </div>
    </div>
  `;
}

export async function renderMockTest(root, ctx) {
  const [{ domains }, meta] = await Promise.all([api.getMockDomains(), api.meta()]);
  const profile = ctx.state.profile || {};

  let selectedDomains = new Set(domains.slice(0, 6));
  let session = null;
  let answers = {};
  let currentIndex = 0;
  let secondsLeft = 0;
  let timerId = null;
  let startedAt = 0;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }
  ctx.setCleanup(stopTimer);

  function renderSetup() {
    stopTimer();
    root.innerHTML = `
      <div class="card stack" style="gap:18px">
        <div class="card-header" style="margin-bottom:0">
          <div>
            <h3 class="card-title">Configure Your IT &amp; CSE AI Mock Test</h3>
            <p class="card-desc">Generates role-calibrated MCQs, debugging/SQL challenges, and system-design short answers</p>
          </div>
          <span class="badge badge-accent">Adaptive Grading</span>
        </div>

        <div class="grid-3">
          <div class="field">
            <label for="mtRole">Target Role</label>
            <select id="mtRole" class="select">
              ${meta.roles
                .map((r) => `<option value="${esc(r)}" ${r === profile.target_role ? "selected" : ""}>${esc(r)}</option>`)
                .join("")}
            </select>
          </div>
          <div class="field">
            <label for="mtDiff">Difficulty Level</label>
            <select id="mtDiff" class="select">
              <option value="Beginner">Beginner (Campus Basics)</option>
              <option value="Intermediate" selected>Intermediate (Product Bar)</option>
              <option value="Advanced">Advanced (Senior / Staff)</option>
            </select>
          </div>
          <div class="field">
            <label for="mtCount">Questions &amp; Timer</label>
            <select id="mtCount" class="select">
              <option value="5">5 Questions · 10 min (Quick Drill)</option>
              <option value="8" selected>8 Questions · 16 min (Standard)</option>
              <option value="12">12 Questions · 24 min (Full Mock)</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label>Select IT &amp; CSE Domains (${selectedDomains.size} selected)</label>
          <div class="row" id="domainChips" style="gap:8px">
            ${domains
              .map(
                (d) => `<button type="button" class="chip-toggle ${selectedDomains.has(d) ? "selected" : ""}" data-domain="${esc(d)}">${esc(d)}</button>`
              )
              .join("")}
          </div>
        </div>

        <label style="display:flex;align-items:center;gap:9px;font-size:13.5px;cursor:pointer">
          <input type="checkbox" id="mtIncludeOpen" checked style="width:16px;height:16px;accent-color:var(--accent)" />
          <span>Include coding/debugging, SQL, and system design open-ended questions (recommended)</span>
        </label>

        <div class="row-between">
          <span style="font-size:12.5px;color:var(--text-muted)">
            Uses live Gemini question generation when API key is set, or the curated IT/CSE engineering bank offline.
          </span>
          <button type="button" class="btn btn-primary btn-lg" id="startTestBtn">Generate &amp; Start Test</button>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-domain]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const d = btn.dataset.domain;
        if (selectedDomains.has(d)) {
          if (selectedDomains.size > 1) {
            selectedDomains.delete(d);
            btn.classList.remove("selected");
          }
        } else {
          selectedDomains.add(d);
          btn.classList.add("selected");
        }
      });
    });

    root.querySelector("#startTestBtn").addEventListener("click", async () => {
      const btn = root.querySelector("#startTestBtn");
      btn.disabled = true;
      btn.textContent = "Generating Test…";
      try {
        const count = Number(root.querySelector("#mtCount").value);
        session = await api.startMockTest({
          role: root.querySelector("#mtRole").value,
          department: profile.department || "CSE",
          difficulty: root.querySelector("#mtDiff").value,
          domains: Array.from(selectedDomains),
          question_count: count,
          duration_minutes: count * 2,
          include_open: root.querySelector("#mtIncludeOpen").checked,
        });
        answers = {};
        currentIndex = 0;
        secondsLeft = session.duration_minutes * 60;
        startedAt = Date.now();
        startTimer();
        renderActiveQuestion();
      } catch (err) {
        toast(err.message, "error");
        btn.disabled = false;
        btn.textContent = "Generate & Start Test";
      }
    });
  }

  function startTimer() {
    stopTimer();
    timerId = setInterval(() => {
      secondsLeft -= 1;
      const el = root.querySelector("#mtTimer");
      if (el) {
        el.textContent = formatDuration(secondsLeft);
        el.classList.toggle("urgent", secondsLeft <= 60);
      }
      if (secondsLeft <= 0) {
        stopTimer();
        toast("Time is up — auto-submitting your mock test!", "info");
        submitTest();
      }
    }, 1000);
  }

  function renderActiveQuestion() {
    const q = session.questions[currentIndex];
    const total = session.questions.length;
    const answeredCount = session.questions.filter((item) => answers[item.id] !== undefined && String(answers[item.id]).trim() !== "").length;

    const navPills = session.questions
      .map((item, idx) => {
        const isAns = answers[item.id] !== undefined && String(answers[item.id]).trim() !== "";
        const cls = idx === currentIndex ? "current" : isAns ? "answered" : "";
        return `<button type="button" class="q-pill ${cls}" data-nav-idx="${idx}">${idx + 1}</button>`;
      })
      .join("");

    let bodyHtml = "";
    if (q.type === "mcq") {
      const letters = ["A", "B", "C", "D"];
      bodyHtml = `
        <div class="option-list">
          ${q.options
            .map(
              (opt, idx) => `
              <button type="button" class="option-item ${answers[q.id] === idx ? "selected" : ""}" data-opt-idx="${idx}">
                <span class="option-key">${letters[idx] || idx + 1}</span>
                <span style="font-size:14px;line-height:1.45">${esc(opt)}</span>
              </button>
            `
            )
            .join("")}
        </div>
      `;
    } else {
      bodyHtml = `
        ${q.code ? `<pre class="code-block" style="margin-bottom:14px">${esc(q.code)}</pre>` : ""}
        <div class="field">
          <label for="openAns">${q.type === "coding" ? "Your Fix / SQL Query / Explanation" : "Your Engineering Answer"}</label>
          <textarea id="openAns" class="textarea ${q.type === "coding" ? "textarea-mono" : ""}" rows="7"
            placeholder="Write a clear, structured answer covering key trade-offs, edge cases, or corrected code…">${esc(answers[q.id] || "")}</textarea>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="stack">
        <div class="card row-between">
          <div class="row">
            <span class="badge badge-accent">${esc(session.role)}</span>
            <span class="badge badge-neutral">${esc(session.difficulty)}</span>
            ${engineBadge(session.engine)}
            <span style="font-size:13px;color:var(--text-secondary)">${answeredCount}/${total} answered</span>
          </div>
          <div class="row">
            <span class="timer-badge ${secondsLeft <= 60 ? "urgent" : ""}" id="mtTimer">${formatDuration(secondsLeft)}</span>
            <button type="button" class="btn btn-success" id="submitTestBtn">Submit Test</button>
          </div>
        </div>

        <div class="grid-main-side" style="grid-template-columns: minmax(0, 1fr) 260px">
          <div class="card stack" style="gap:16px">
            <div class="row-between">
              <div class="row">
                <span class="badge badge-neutral">Question ${currentIndex + 1} of ${total}</span>
                <span class="badge badge-accent">${esc(q.domain)}</span>
                <span class="badge badge-cyan">${esc(q.type.replace("_", " "))}</span>
              </div>
              <span class="badge ${scoreBadgeClass(q.difficulty === "Beginner" ? 85 : q.difficulty === "Intermediate" ? 65 : 45)}">${esc(q.difficulty)}</span>
            </div>

            <div style="font-size:16.5px;font-weight:700;line-height:1.45">${esc(q.prompt)}</div>
            ${bodyHtml}

            <div class="row-between" style="padding-top:8px;border-top:1px solid var(--border)">
              <button type="button" class="btn btn-secondary" id="prevQBtn" ${currentIndex === 0 ? "disabled" : ""}>← Previous</button>
              ${
                currentIndex < total - 1
                  ? `<button type="button" class="btn btn-primary" id="nextQBtn">Next Question →</button>`
                  : `<button type="button" class="btn btn-success" id="finishQBtn">Finish &amp; Grade Test</button>`
              }
            </div>
          </div>

          <div class="card stack" style="gap:12px;align-self:start">
            <h4 class="card-title">Question Navigator</h4>
            <div class="q-nav-grid">${navPills}</div>
            <div class="divider"></div>
            <button type="button" class="btn btn-danger btn-sm" id="cancelTestBtn">Abandon Test</button>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-opt-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        answers[q.id] = Number(btn.dataset.optIdx);
        renderActiveQuestion();
      });
    });

    const openEl = root.querySelector("#openAns");
    if (openEl) {
      openEl.addEventListener("input", () => {
        answers[q.id] = openEl.value;
      });
    }

    root.querySelectorAll("[data-nav-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentIndex = Number(btn.dataset.navIdx);
        renderActiveQuestion();
      });
    });

    root.querySelector("#prevQBtn")?.addEventListener("click", () => {
      if (currentIndex > 0) {
        currentIndex -= 1;
        renderActiveQuestion();
      }
    });
    root.querySelector("#nextQBtn")?.addEventListener("click", () => {
      if (currentIndex < total - 1) {
        currentIndex += 1;
        renderActiveQuestion();
      }
    });
    root.querySelector("#submitTestBtn").addEventListener("click", submitTest);
    root.querySelector("#finishQBtn")?.addEventListener("click", submitTest);
    root.querySelector("#cancelTestBtn").addEventListener("click", () => {
      stopTimer();
      session = null;
      renderSetup();
    });
  }

  async function submitTest() {
    stopTimer();
    const spent = startedAt ? Math.max(1, Math.floor((Date.now() - startedAt) / 1000)) : 0;
    root.innerHTML = `<div class="loading-state"><div class="spinner"></div><span>Grading your IT/CSE mock test &amp; generating roadmap…</span></div>`;
    try {
      const report = await api.submitMockTest({
        test_id: session.test_id,
        answers,
        time_spent_seconds: spent,
      });
      root.innerHTML = `
        <div class="stack">
          <div class="row-between">
            <h2 style="margin:0;font-size:18px">Mock Test Evaluation Report</h2>
            <button type="button" class="btn btn-primary" id="newMockTestBtn">Start Another Mock Test</button>
          </div>
          ${renderMockTestReportHtml(report)}
        </div>
      `;
      root.querySelector("#newMockTestBtn").addEventListener("click", () => {
        session = null;
        renderSetup();
      });
      toast(`Test graded: ${report.overall_score}%!`, "success");
    } catch (err) {
      toast(err.message, "error");
      renderSetup();
    }
  }

  renderSetup();
}
