// AI Group Discussion (GD) Arena view.

import { api } from "../api.js";
import { createVoiceRecorder } from "../audio.js";
import { renderAirtimeBar } from "../charts.js";
import { engineBadge, esc, renderDimBars, scoreColor, toast } from "../utils.js";

export function renderGDReportHtml(r) {
  return `
    <div class="stack">
      <div class="card">
        <div class="score-ring-wrap">
          <div class="score-big" style="border:6px solid ${scoreColor(r.overall_score)}; color:${scoreColor(r.overall_score)}">
            ${Math.round(r.overall_score)}
          </div>
          <div>
            <div class="row" style="margin-bottom:5px">
              <h3 style="margin:0;font-size:18px">Group Discussion Scorecard</h3>
              ${engineBadge(r.engine)}
            </div>
            <p style="margin:0;font-size:13.5px;color:var(--text-secondary)">${esc(r.executive_summary)}</p>
          </div>
        </div>
        <div class="divider" style="margin:16px 0"></div>
        <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:8px">FINAL AIRTIME DISTRIBUTION</div>
        ${renderAirtimeBar(r.airtime)}
      </div>

      <div class="grid-2">
        <div class="card">
          <h4 class="card-title" style="margin-bottom:12px">8-Dimension GD Evaluation</h4>
          ${renderDimBars(r.dimensions)}
        </div>
        <div class="card stack" style="gap:14px">
          <div>
            <h4 class="card-title" style="margin-bottom:8px">Standout Contribution</h4>
            <div class="quote-box">"${esc(r.standout_quote || "")}"</div>
          </div>
          <div>
            <h4 class="card-title" style="color:var(--success);margin-bottom:8px">Strengths</h4>
            <ul class="bullet-list">${(r.strengths || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
          </div>
          <div>
            <h4 class="card-title" style="color:var(--warning);margin-bottom:8px">Areas to Improve</h4>
            <ul class="bullet-list">${(r.improvements || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
          </div>
        </div>
      </div>

      <div class="card">
        <h4 class="card-title" style="margin-bottom:8px">Recommended Next-Round Action Plan</h4>
        <ul class="bullet-list">${(r.action_plan || []).map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
      </div>
    </div>
  `;
}

export async function renderGD(root, ctx) {
  const { topics, panelists } = await api.getGDTopics();
  const profile = ctx.state.profile || {};
  const panelMap = Object.fromEntries(panelists.map((p) => [p.id, p]));

  let selectedTopicId = topics[0].id;
  let activeSession = null;
  let recorder = null;
  let finalReport = null;

  function renderSetup() {
    root.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Meet Your AI Engineering Panel</h3>
              <p class="card-desc">Three distinct IT/CSE personas who challenge assumptions, push trade-offs, and track your collaboration</p>
            </div>
          </div>
          <div class="panelist-grid">
            ${panelists
              .map(
                (p) => `
                <div class="panelist-card">
                  <div class="panelist-avatar" style="background:${esc(p.color)}">${esc(p.avatar)}</div>
                  <div>
                    <div style="font-size:13.5px;font-weight:700">${esc(p.name)}</div>
                    <div style="font-size:11.5px;color:var(--accent);font-weight:600">${esc(p.title)}</div>
                    <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px">${esc(p.style)}</div>
                  </div>
                </div>
              `
              )
              .join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Select an IT &amp; CSE Group Discussion Topic</h3>
              <p class="card-desc">Choose a curated industry topic or define your own prompt below</p>
            </div>
          </div>
          <div class="grid-2" id="gdTopicGrid">
            ${topics
              .map(
                (t) => `
                <button type="button" class="selectable-card ${t.id === selectedTopicId ? "active" : ""}" data-topic-id="${esc(t.id)}">
                  <div class="row-between">
                    <span class="badge badge-accent">${esc(t.category)}</span>
                    <span class="badge badge-neutral">${esc(t.difficulty)}</span>
                  </div>
                  <h4>${esc(t.title)}</h4>
                  <p>${esc(t.brief)}</p>
                </button>
              `
              )
              .join("")}
          </div>

          <div class="divider" style="margin:18px 0"></div>
          <div class="grid-3">
            <div class="field" style="grid-column: span 2">
              <label for="gdCustomTopic">Or enter a custom IT/CSE topic (optional)</label>
              <input id="gdCustomTopic" class="input" placeholder="e.g., Should banks adopt GraphQL federation over REST gateways?" />
            </div>
            <div class="field">
              <label for="gdDifficulty">Panel Intensity</label>
              <select id="gdDifficulty" class="select">
                <option value="Beginner">Beginner (Guided)</option>
                <option value="Intermediate" selected>Intermediate (Realistic)</option>
                <option value="Advanced">Advanced (Staff Bar)</option>
              </select>
            </div>
          </div>

          <div class="row" style="justify-content:flex-end;margin-top:16px">
            <button type="button" class="btn btn-primary btn-lg" id="startGDBtn">Start Group Discussion</button>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-topic-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedTopicId = btn.dataset.topicId;
        root.querySelectorAll("[data-topic-id]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    root.querySelector("#startGDBtn").addEventListener("click", async () => {
      const btn = root.querySelector("#startGDBtn");
      btn.disabled = true;
      btn.textContent = "Opening Room…";
      try {
        activeSession = await api.startGD({
          topic_id: root.querySelector("#gdCustomTopic").value.trim() ? "" : selectedTopicId,
          custom_topic: root.querySelector("#gdCustomTopic").value.trim(),
          difficulty: root.querySelector("#gdDifficulty").value,
          role: profile.target_role || "Software Engineer",
          department: profile.department || "CSE",
        });
        finalReport = null;
        renderArena();
      } catch (err) {
        toast(err.message, "error");
        btn.disabled = false;
        btn.textContent = "Start Group Discussion";
      }
    });
  }

  function msgHtml(m) {
    const p = panelMap[m.speaker_id];
    const avatar = m.is_user ? "YOU" : p?.avatar || "AI";
    const color = m.is_user ? "#1e293b" : p?.color || "#4f46e5";
    return `
      <div class="gd-msg ${m.is_user ? "user" : ""}">
        <div class="panelist-avatar" style="background:${esc(color)};width:32px;height:32px;font-size:10.5px">${esc(avatar)}</div>
        <div class="gd-bubble">
          <div class="gd-meta">
            <strong>${esc(m.speaker_name)}</strong>
            <span>· ${esc(m.speaker_title)}</span>
          </div>
          <div class="gd-text">${esc(m.text)}</div>
        </div>
      </div>
    `;
  }

  function renderArena() {
    if (!activeSession) return renderSetup();
    root.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="row-between">
            <div>
              <div class="row" style="margin-bottom:4px">
                <span class="badge badge-accent">${esc(activeSession.topic.category)}</span>
                <span class="badge badge-neutral">${esc(activeSession.difficulty)}</span>
                <span class="badge badge-cyan" id="gdTurnBadge">${activeSession.user_turns} turn(s)</span>
              </div>
              <h3 style="margin:0 0 4px;font-size:17px">${esc(activeSession.topic.title)}</h3>
              <p style="margin:0;font-size:13px;color:var(--text-secondary)">${esc(activeSession.topic.brief)}</p>
            </div>
            <div class="row">
              <button type="button" class="btn btn-secondary btn-sm" id="gdNewTopicBtn">Change Topic</button>
              <button type="button" class="btn btn-success" id="gdEndBtn">End &amp; Evaluate GD</button>
            </div>
          </div>
          <div class="divider" style="margin:14px 0"></div>
          <div id="gdAirtimeHost">${renderAirtimeBar(activeSession.airtime)}</div>
        </div>

        <div class="card stack" style="gap:12px">
          <div class="gd-feed" id="gdFeed">
            ${activeSession.messages.map(msgHtml).join("")}
          </div>

          <div class="nudge-banner" id="gdNudge">
            <strong>Live AI Coach:</strong>
            <span id="gdNudgeText">Jump in with a clear engineering point of view, reference a panelist by name, and frame trade-offs around cost, scale, or security.</span>
          </div>

          <div class="recorder-bar">
            <button type="button" class="rec-btn" id="gdRecBtn">
              <span style="width:8px;height:8px;border-radius:50%;background:#fff;display:inline-block"></span>
              <span id="gdRecText">Speak Turn</span>
            </button>
            <canvas class="waveform-canvas" id="gdWaveCanvas" width="240" height="30"></canvas>
            <span style="font-size:12px;color:var(--text-muted)" id="gdRecStatus">Voice or text supported</span>
          </div>

          <div class="field">
            <textarea id="gdInput" class="textarea" rows="3" placeholder="Build on Ananya, Rohan, or Meera's points with clear technical reasoning…"></textarea>
          </div>
          <div class="row-between">
            <button type="button" class="btn btn-secondary btn-sm" id="gdInsertSampleBtn">Insert Sample Turn</button>
            <button type="button" class="btn btn-primary" id="gdSendBtn">Send Contribution</button>
          </div>
        </div>

        <div id="gdReportHost">${finalReport ? renderGDReportHtml(finalReport) : ""}</div>
      </div>
    `;

    const feed = root.querySelector("#gdFeed");
    feed.scrollTop = feed.scrollHeight;
    const inputEl = root.querySelector("#gdInput");
    const sendBtn = root.querySelector("#gdSendBtn");
    const endBtn = root.querySelector("#gdEndBtn");
    const recBtn = root.querySelector("#gdRecBtn");
    const recText = root.querySelector("#gdRecText");

    recorder = createVoiceRecorder({
      canvas: root.querySelector("#gdWaveCanvas"),
      onTranscript: (text) => { inputEl.value = text; },
      onStatus: (msg) => { root.querySelector("#gdRecStatus").textContent = msg; },
    });
    ctx.setCleanup(() => { if (recorder?.isActive()) recorder.stop(); });

    recBtn.addEventListener("click", async () => {
      if (recorder.isActive()) {
        recorder.stop();
        recBtn.classList.remove("recording");
        recText.textContent = "Speak Turn";
      } else {
        recBtn.classList.add("recording");
        recText.textContent = "Stop Mic";
        await recorder.start(inputEl.value);
      }
    });

    root.querySelector("#gdNewTopicBtn").addEventListener("click", () => {
      if (recorder?.isActive()) recorder.stop();
      activeSession = null;
      finalReport = null;
      renderSetup();
    });

    root.querySelector("#gdInsertSampleBtn").addEventListener("click", () => {
      inputEl.value =
        "Building on both Ananya and Rohan's points, I'd recommend a phased hybrid approach rather than a hard binary choice. " +
        "We can enforce clear domain boundaries, automated CI/CD security checks, and measurable latency SLA metrics in phase one, " +
        "then isolate high-scale or strict-compliance components only when real traffic justifies the operational cost.";
    });

    sendBtn.addEventListener("click", async () => {
      if (recorder?.isActive()) {
        recorder.stop();
        recBtn.classList.remove("recording");
        recText.textContent = "Speak Turn";
      }
      const text = inputEl.value.trim();
      if (text.length < 5) {
        toast("Enter or speak your discussion point first.", "error");
        return;
      }
      sendBtn.disabled = true;
      sendBtn.textContent = "Panel replying…";
      try {
        const res = await api.submitGDTurn({ session_id: activeSession.session_id, text });
        activeSession.messages = res.messages;
        activeSession.airtime = res.airtime;
        activeSession.user_turns = res.user_turns;
        inputEl.value = "";
        feed.innerHTML = res.messages.map(msgHtml).join("");
        feed.scrollTop = feed.scrollHeight;
        root.querySelector("#gdAirtimeHost").innerHTML = renderAirtimeBar(res.airtime);
        root.querySelector("#gdTurnBadge").textContent = `${res.user_turns} turn(s)`;
        root.querySelector("#gdNudgeText").textContent = res.coaching_nudge;
      } catch (err) {
        toast(err.message, "error");
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = "Send Contribution";
      }
    });

    endBtn.addEventListener("click", async () => {
      if (!activeSession.user_turns) {
        toast("Contribute at least one turn before ending the GD.", "error");
        return;
      }
      endBtn.disabled = true;
      endBtn.textContent = "Evaluating…";
      try {
        const report = await api.evaluateGD({ session_id: activeSession.session_id });
        finalReport = report;
        const host = root.querySelector("#gdReportHost");
        host.innerHTML = renderGDReportHtml(report);
        sendBtn.disabled = true;
        endBtn.textContent = "Evaluated ✓";
        host.scrollIntoView({ behavior: "smooth", block: "start" });
        toast(`GD report saved (${report.overall_score}/100)!`, "success");
      } catch (err) {
        toast(err.message, "error");
        endBtn.disabled = false;
        endBtn.textContent = "End & Evaluate GD";
      }
    });
  }

  renderSetup();
}
