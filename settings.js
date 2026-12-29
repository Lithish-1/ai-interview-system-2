// Candidate Profile & Gemini AI Engine Settings view.

import { api } from "../api.js";
import { esc, toast } from "../utils.js";

export async function renderSettings(root, ctx) {
  const [{ profile, departments, roles }, aiStatus] = await Promise.all([
    api.getProfile(),
    api.getAIStatus(),
  ]);

  root.innerHTML = `
    <div class="grid-2">
      <div class="card stack" style="gap:14px">
        <div>
          <h3 class="card-title">Candidate Profile (IT &amp; CSE)</h3>
          <p class="card-desc">Tailors prompts, GD simulations, and mock tests to your target role</p>
        </div>

        <div class="field">
          <label for="profName">Full Name</label>
          <input id="profName" class="input" value="${esc(profile.name)}" />
        </div>
        <div class="grid-2">
          <div class="field">
            <label for="profDept">Department</label>
            <select id="profDept" class="select">
              ${departments.map((d) => `<option value="${esc(d)}" ${d === profile.department ? "selected" : ""}>${esc(d)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="profRole">Target Role</label>
            <select id="profRole" class="select">
              ${roles.map((r) => `<option value="${esc(r)}" ${r === profile.target_role ? "selected" : ""}>${esc(r)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="field">
            <label for="profExp">Experience Level</label>
            <select id="profExp" class="select">
              ${["Fresher / Campus", "0–2 Years (SDE-1)", "2–5 Years (SDE-2)", "5+ Years (Senior/Lead)"]
                .map((x) => `<option value="${esc(x)}" ${x === profile.experience_level ? "selected" : ""}>${esc(x)}</option>`)
                .join("")}
            </select>
          </div>
          <div class="field">
            <label for="profTier">Target Company Track</label>
            <select id="profTier" class="select">
              ${["Product Engineering", "Enterprise IT / Services", "Cloud / SaaS Startup", "AI / Data Labs"]
                .map((x) => `<option value="${esc(x)}" ${x === profile.company_tier ? "selected" : ""}>${esc(x)}</option>`)
                .join("")}
            </select>
          </div>
        </div>
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn btn-primary" id="saveProfileBtn">Save Profile</button>
        </div>
      </div>

      <div class="card stack" style="gap:14px">
        <div class="row-between">
          <div>
            <h3 class="card-title">Gemini AI Engine Configuration</h3>
            <p class="card-desc">Switch seamlessly between built-in Hybrid AI and live Gemini Interactions API</p>
          </div>
          <span class="badge ${aiStatus.configured ? "badge-success" : "badge-cyan"}" id="cfgStatusBadge">
            ${aiStatus.configured ? "Gemini Live" : "Local Hybrid"}
          </span>
        </div>

        <div class="transcript-box" style="font-size:12.8px">
          <div><strong>Active Transport:</strong> ${esc(aiStatus.transport)}</div>
          <div><strong>Active Model:</strong> ${esc(aiStatus.model)}</div>
          <div><strong>SDK Installed:</strong> ${aiStatus.sdk_installed ? "google-genai ✓" : "Using zero-dep REST fallback"}</div>
          <div><strong>API Key:</strong> ${aiStatus.masked_key ? esc(aiStatus.masked_key) : "Not set (offline hybrid active)"}</div>
        </div>

        <div class="field">
          <label for="geminiKeyInput">Gemini API Key (stored in server memory for this run)</label>
          <input id="geminiKeyInput" type="password" class="input" placeholder="Paste your GEMINI_API_KEY (leave blank to keep current)" autocomplete="off" />
        </div>
        <div class="field">
          <label for="geminiModelSelect">Gemini Model</label>
          <select id="geminiModelSelect" class="select">
            <option value="gemini-helium" ${aiStatus.model === "gemini-helium" ? "selected" : ""}>gemini-helium (Recommended Default)</option>
            <option value="gemini-4-neon" ${aiStatus.model === "gemini-4-neon" ? "selected" : ""}>gemini-4-neon (Frontier Fast)</option>
            <option value="gemini-4-carbon" ${aiStatus.model === "gemini-4-carbon" ? "selected" : ""}>gemini-4-carbon (Deep Reasoning)</option>
            <option value="gemini-3.5-flash-lite" ${aiStatus.model === "gemini-3.5-flash-lite" ? "selected" : ""}>gemini-3.5-flash-lite (Ultra Fast)</option>
          </select>
        </div>

        <div class="row" style="justify-content:space-between">
          <button type="button" class="btn btn-secondary" id="testAIBtn">Test Connection</button>
          <div class="row">
            <button type="button" class="btn btn-danger btn-sm" id="clearKeyBtn">Use Offline Mode</button>
            <button type="button" class="btn btn-primary" id="saveAIBtn">Save AI Config</button>
          </div>
        </div>
        <div id="aiTestResult" style="font-size:12.5px;color:var(--text-secondary)"></div>
      </div>
    </div>
  `;

  root.querySelector("#saveProfileBtn").addEventListener("click", async () => {
    try {
      const res = await api.updateProfile({
        name: root.querySelector("#profName").value.trim(),
        department: root.querySelector("#profDept").value,
        target_role: root.querySelector("#profRole").value,
        experience_level: root.querySelector("#profExp").value,
        company_tier: root.querySelector("#profTier").value,
      });
      ctx.updateShell({ profile: res.profile });
      toast("Candidate profile saved.", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  root.querySelector("#saveAIBtn").addEventListener("click", async () => {
    try {
      const keyVal = root.querySelector("#geminiKeyInput").value.trim();
      const body = { model: root.querySelector("#geminiModelSelect").value };
      if (keyVal) body.api_key = keyVal;
      const res = await api.configureAI(body);
      ctx.updateShell({ ai: res.status });
      toast("AI configuration updated.", "success");
      renderSettings(root, ctx);
    } catch (err) {
      toast(err.message, "error");
    }
  });

  root.querySelector("#clearKeyBtn").addEventListener("click", async () => {
    try {
      const res = await api.configureAI({ api_key: "" });
      ctx.updateShell({ ai: res.status });
      toast("Switched to offline Hybrid AI Engine.", "info");
      renderSettings(root, ctx);
    } catch (err) {
      toast(err.message, "error");
    }
  });

  root.querySelector("#testAIBtn").addEventListener("click", async () => {
    const out = root.querySelector("#aiTestResult");
    out.textContent = "Testing connection…";
    try {
      const res = await api.testAI();
      out.style.color = res.ok ? "var(--success)" : "var(--warning)";
      out.textContent = res.message;
    } catch (err) {
      out.style.color = "var(--danger)";
      out.textContent = err.message;
    }
  });
}
