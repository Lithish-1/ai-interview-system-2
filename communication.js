// AI Communication Skills Analysis Studio.

import { api } from "../api.js";
import { createVoiceRecorder } from "../audio.js";
import { renderRadarChart } from "../charts.js";
import {
  engineBadge,
  esc,
  formatDuration,
  renderDimBars,
  scoreColor,
  toast,
} from "../utils.js";

export function renderCommunicationReportHtml(r) {
  const m = r.metrics || {};
  const star = r.star_coverage || {};
  const highlighted = (r.highlighted_segments || [])
    .map((seg) => {
      const safe = esc(seg.text);
      if (seg.tag === "filler") return `<span class="hl-filler" title="Filler word">${safe}</span>`;
      if (seg.tag === "hedge") return `<span class="hl-hedge" title="Hedging phrase">${safe}</span>`;
      if (seg.tag === "tech") return `<span class="hl-tech" title="IT/CSE technical term">${safe}</span>`;
      return safe;
    })
    .join("");

  const dims = r.dimensions || {};
  const radarData = [
    { axis: "Clarity", value: dims.clarity || 0 },
    { axis: "Fluency", value: dims.grammar_fluency || 0 },
    { axis: "STAR", value: dims.structure_star || 0 },
    { axis: "Confidence", value: dims.confidence_tone || 0 },
    { axis: "Tech Depth", value: dims.technical_articulation || 0 },
    { axis: "Concise", value: dims.conciseness || 0 },
  ];

  const fillerList = Object.entries(m.filler_breakdown || {})
    .sort((a, b) => b[1] - a[1])
    .map(([w, c]) => `<span class="badge badge-warning">"${esc(w)}" ×${c}</span>`)
    .join(" ");

  return `
    <div class="stack">
      <div class="card">
        <div class="row-between" style="margin-bottom:14px">
          <div class="score-ring-wrap">
            <div class="score-big" style="border:6px solid ${scoreColor(r.overall_score)}; color:${scoreColor(r.overall_score)}">
              ${Math.round(r.overall_score)}
            </div>
            <div>
              <div class="row" style="margin-bottom:5px">
                <h3 style="margin:0;font-size:18px">Communication Score</h3>
                ${engineBadge(r.engine)}
              </div>
              <p style="margin:0;font-size:13.5px;color:var(--text-secondary);max-width:560px">${esc(r.executive_summary)}</p>
            </div>
          </div>
        </div>

        <div class="grid-4">
          <div class="kpi-card" style="padding:12px 14px">
            <span class="kpi-label">Word Count</span>
            <strong style="font-size:20px;font-family:var(--mono)">${m.word_count ?? 0}</strong>
            <span class="kpi-meta">${m.sentence_count ?? 0} sentences · avg ${m.avg_sentence_length ?? 0}w</span>
          </div>
          <div class="kpi-card" style="padding:12px 14px">
            <span class="kpi-label">Speaking Pace</span>
            <strong style="font-size:20px;font-family:var(--mono)">${m.wpm ? `${m.wpm} WPM` : "Typed"}</strong>
            <span class="kpi-meta">${esc(m.pacing_label || "")}</span>
          </div>
          <div class="kpi-card" style="padding:12px 14px">
            <span class="kpi-label">Filler Words</span>
            <strong style="font-size:20px;font-family:var(--mono);color:${(m.filler_count || 0) > 2 ? "var(--warning)" : "var(--success)"}">${m.filler_count ?? 0}</strong>
            <span class="kpi-meta">${m.hedge_count ?? 0} hedging phrase(s)</span>
          </div>
          <div class="kpi-card" style="padding:12px 14px">
            <span class="kpi-label">Tech Terms</span>
            <strong style="font-size:20px;font-family:var(--mono);color:var(--accent)">${(r.technical_terms_detected || []).length}</strong>
            <span class="kpi-meta">${m.has_metrics ? "Quantified impact ✓" : "Add concrete metrics"}</span>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h4 class="card-title" style="margin-bottom:12px">7-Dimension Scorecard</h4>
          ${renderDimBars(dims)}
        </div>
        <div class="card">
          <h4 class="card-title" style="margin-bottom:8px">Profile Radar</h4>
          <div class="chart-box">${renderRadarChart(radarData, 250)}</div>
          <div class="divider" style="margin:12px 0"></div>
          <div style="font-size:12px;font-weight:700;margin-bottom:6px;color:var(--text-secondary)">STAR Framework Coverage</div>
          <div class="star-grid">
            ${["situation", "task", "action", "result"]
              .map((k) => `<div class="star-pill ${star[k] ? "hit" : "miss"}">${k.toUpperCase()} ${star[k] ? "✓" : "—"}</div>`)
              .join("")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:10px">
          <h4 class="card-title">Annotated Transcript</h4>
          <div class="row" style="gap:6px">
            <span class="hl-tech" style="font-size:11.5px">Tech Term</span>
            <span class="hl-filler" style="font-size:11.5px">Filler Word</span>
            <span class="hl-hedge" style="font-size:11.5px">Hedging</span>
          </div>
        </div>
        <div class="transcript-box">${highlighted || esc(r.transcript)}</div>
        ${fillerList ? `<div class="row" style="margin-top:10px">${fillerList}</div>` : ""}
        ${
          (r.technical_terms_detected || []).length
            ? `<div class="row" style="margin-top:10px"><span style="font-size:12px;color:var(--text-muted);font-weight:600">Detected terms:</span>${r.technical_terms_detected
                .map((t) => `<span class="badge badge-accent">${esc(t)}</span>`)
                .join("")}</div>`
            : ""
        }
      </div>

      <div class="grid-2">
        <div class="card">
          <h4 class="card-title" style="color:var(--success);margin-bottom:10px">Strengths</h4>
          <ul class="bullet-list">${(r.strengths || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
        </div>
        <div class="card">
          <h4 class="card-title" style="color:var(--warning);margin-bottom:10px">Actionable Improvements</h4>
          <ul class="bullet-list">${(r.improvements || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
        </div>
      </div>

      <div class="card">
        <h4 class="card-title" style="margin-bottom:8px">AI-Suggested Polished Rewrite</h4>
        <div class="transcript-box" style="white-space:pre-wrap">${esc(r.suggested_rewrite || "")}</div>
      </div>
    </div>
  `;
}

export async function renderCommunication(root, ctx) {
  const { prompts } = await api.getCommPrompts();
  const profile = ctx.state.profile || {};
  let activePrompt = prompts[0];
  let recorder = null;
  let lastDuration = 0;
  let lastPauses = 0;

  root.innerHTML = `
    <div class="stack">
      <div class="grid-main-side">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">IT &amp; CSE Prompt Bank</h3>
              <p class="card-desc">Choose a behavioral, HR, or technical articulation question</p>
            </div>
            <span class="badge badge-cyan">${prompts.length} prompts</span>
          </div>
          <div class="stack" style="gap:10px;max-height:470px;overflow-y:auto;padding-right:4px" id="promptList">
            ${prompts
              .map(
                (p, idx) => `
              <button type="button" class="selectable-card ${idx === 0 ? "active" : ""}" data-prompt-id="${esc(p.id)}">
                <div class="row-between">
                  <span class="badge badge-accent">${esc(p.category)}</span>
                  <span class="badge badge-neutral">${esc(p.difficulty)} · ~${p.duration_target}s</span>
                </div>
                <h4>${esc(p.question)}</h4>
                <p>Target role: ${esc(p.role)}</p>
              </button>
            `
              )
              .join("")}
          </div>
        </div>

        <div class="card stack" style="gap:14px">
          <div>
            <div class="row" style="margin-bottom:6px">
              <span class="badge badge-accent" id="activeCategory">${esc(activePrompt.category)}</span>
              <span class="badge badge-neutral" id="activeDifficulty">${esc(activePrompt.difficulty)}</span>
            </div>
            <h3 style="margin:0 0 8px;font-size:16px;line-height:1.4" id="activeQuestion">${esc(activePrompt.question)}</h3>
            <div id="activeHints" class="stack" style="gap:4px">
              ${activePrompt.hints.map((h) => `<div style="font-size:12.5px;color:var(--text-muted)">• ${esc(h)}</div>`).join("")}
            </div>
          </div>

          <div class="recorder-bar">
            <button type="button" class="rec-btn" id="recToggleBtn">
              <span style="width:8px;height:8px;border-radius:50%;background:#fff;display:inline-block"></span>
              <span id="recBtnText">Start Voice</span>
            </button>
            <canvas class="waveform-canvas" id="waveCanvas" width="260" height="30"></canvas>
            <span class="telemetry-pill" id="recTimer">0:00</span>
            <span class="telemetry-pill" id="recWpm">0 WPM</span>
          </div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:-8px" id="recStatus">
            Use live microphone (Chrome/Edge) or type your answer directly below.
          </div>

          <div class="field">
            <label for="commCustomQ">Edit Question (optional custom prompt)</label>
            <input id="commCustomQ" class="input" value="${esc(activePrompt.question)}" />
          </div>

          <div class="field">
            <div class="row-between">
              <label for="commTranscript">Your Spoken / Typed Answer</label>
              <button type="button" class="btn btn-secondary btn-sm" id="loadSampleBtn">Insert Sample Answer</button>
            </div>
            <textarea id="commTranscript" class="textarea" rows="7" placeholder="Speak into your mic or type how you would answer this engineering interviewer…"></textarea>
          </div>

          <div class="row-between">
            <span style="font-size:12px;color:var(--text-muted)" id="liveWordCount">0 words</span>
            <div class="row">
              <button type="button" class="btn btn-secondary" id="clearTranscriptBtn">Clear</button>
              <button type="button" class="btn btn-primary btn-lg" id="analyzeBtn">Analyze with AI</button>
            </div>
          </div>
        </div>
      </div>

      <div id="commReportHost"></div>
    </div>
  `;

  const recBtn = root.querySelector("#recToggleBtn");
  const recBtnText = root.querySelector("#recBtnText");
  const recStatus = root.querySelector("#recStatus");
  const recTimer = root.querySelector("#recTimer");
  const recWpm = root.querySelector("#recWpm");
  const transcriptEl = root.querySelector("#commTranscript");
  const customQEl = root.querySelector("#commCustomQ");
  const wordCountEl = root.querySelector("#liveWordCount");
  const analyzeBtn = root.querySelector("#analyzeBtn");
  const reportHost = root.querySelector("#commReportHost");

  const updateWordCount = () => {
    const words = transcriptEl.value.trim() ? transcriptEl.value.trim().split(/\s+/).length : 0;
    wordCountEl.textContent = `${words} word${words === 1 ? "" : "s"}`;
  };
  transcriptEl.addEventListener("input", updateWordCount);

  recorder = createVoiceRecorder({
    canvas: root.querySelector("#waveCanvas"),
    onTranscript: (text) => {
      transcriptEl.value = text;
      updateWordCount();
    },
    onStatus: (msg) => { recStatus.textContent = msg; },
    onMetrics: ({ elapsed, pauseCount, wpm }) => {
      lastDuration = elapsed;
      lastPauses = pauseCount;
      recTimer.textContent = formatDuration(elapsed);
      recWpm.textContent = `${wpm} WPM`;
    },
  });

  // Ensure mic is cleanly stopped when navigating away
  ctx.setCleanup(() => {
    if (recorder?.isActive()) recorder.stop();
  });

  recBtn.addEventListener("click", async () => {
    if (recorder.isActive()) {
      const res = recorder.stop();
      lastDuration = res.elapsed;
      lastPauses = res.pauseCount;
      recBtn.classList.remove("recording");
      recBtnText.textContent = "Start Voice";
    } else {
      recBtn.classList.add("recording");
      recBtnText.textContent = "Stop Recording";
      await recorder.start(transcriptEl.value);
    }
  });

  root.querySelectorAll("[data-prompt-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      root.querySelectorAll("[data-prompt-id]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activePrompt = prompts.find((p) => p.id === btn.dataset.promptId) || prompts[0];
      root.querySelector("#activeCategory").textContent = activePrompt.category;
      root.querySelector("#activeDifficulty").textContent = activePrompt.difficulty;
      root.querySelector("#activeQuestion").textContent = activePrompt.question;
      customQEl.value = activePrompt.question;
      root.querySelector("#activeHints").innerHTML = activePrompt.hints
        .map((h) => `<div style="font-size:12.5px;color:var(--text-muted)">• ${esc(h)}</div>`)
        .join("");
    });
  });

  root.querySelector("#loadSampleBtn").addEventListener("click", () => {
    transcriptEl.value =
      "In our final-year distributed API project, our PostgreSQL search endpoint started timing out at 4.2 seconds right before the demo. " +
      "My task was to diagnose the bottleneck without breaking schema compatibility. " +
      "I used logs and query profiling, um, discovered a missing composite index, added Redis caching with a 60-second TTL, and ran automated load tests in our CI/CD pipeline before deployment. " +
      "As a result, p95 latency dropped by 82% down to 190ms and uptime held steady at 99.9% during load testing.";
    lastDuration = 38;
    updateWordCount();
    toast("Sample IT/CSE answer inserted — click Analyze with AI.", "info");
  });

  root.querySelector("#clearTranscriptBtn").addEventListener("click", () => {
    transcriptEl.value = "";
    lastDuration = 0;
    lastPauses = 0;
    recTimer.textContent = "0:00";
    recWpm.textContent = "0 WPM";
    updateWordCount();
  });

  analyzeBtn.addEventListener("click", async () => {
    if (recorder.isActive()) {
      const res = recorder.stop();
      lastDuration = res.elapsed;
      lastPauses = res.pauseCount;
      recBtn.classList.remove("recording");
      recBtnText.textContent = "Start Voice";
    }
    const text = transcriptEl.value.trim();
    if (text.length < 10) {
      toast("Please record or type at least one sentence before analyzing.", "error");
      return;
    }
    analyzeBtn.disabled = true;
    analyzeBtn.textContent = "Analyzing…";
    try {
      const result = await api.analyzeCommunication({
        prompt_id: activePrompt.id,
        question: customQEl.value.trim() || activePrompt.question,
        transcript: text,
        duration_seconds: lastDuration,
        pause_count: lastPauses,
        input_mode: lastDuration > 0 ? "voice" : "text",
        role: profile.target_role || "Software Engineer",
        department: profile.department || "CSE",
      });
      reportHost.innerHTML = renderCommunicationReportHtml(result);
      reportHost.scrollIntoView({ behavior: "smooth", block: "start" });
      toast(`Analysis saved (${result.overall_score}/100)!`, "success");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      analyzeBtn.disabled = false;
      analyzeBtn.textContent = "Analyze with AI";
    }
  });
}
