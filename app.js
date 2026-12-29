// Main SPA router, theme controller, shell sync, and report modal.

import { api } from "./api.js";
import { esc, initials, toast } from "./utils.js";
import { renderDashboard } from "./views/dashboard.js";
import { renderCommunication, renderCommunicationReportHtml } from "./views/communication.js";
import { renderGD, renderGDReportHtml } from "./views/gd.js";
import { renderMockTest, renderMockTestReportHtml } from "./views/mockTest.js";
import { renderHistory } from "./views/history.js";
import { renderSettings } from "./views/settings.js";

const ROUTES = {
  dashboard: {
    title: "Dashboard",
    subtitle: "IT & CSE interview readiness overview",
    render: renderDashboard,
  },
  communication: {
    title: "Communication Skills AI",
    subtitle: "Voice & text analysis · filler detection · STAR coaching",
    render: renderCommunication,
  },
  gd: {
    title: "Group Discussion AI",
    subtitle: "Multi-agent IT & CSE panel simulation & evaluation",
    render: renderGD,
  },
  "mock-test": {
    title: "AI Mock Tests",
    subtitle: "Adaptive DSA, OS, DBMS, Networks, System Design & Security",
    render: renderMockTest,
  },
  history: {
    title: "History & Reports",
    subtitle: "Review, print, or export past AI assessments",
    render: renderHistory,
  },
  settings: {
    title: "Settings & AI Engine",
    subtitle: "Candidate profile and Gemini API configuration",
    render: renderSettings,
  },
};

const state = {
  profile: null,
  ai: null,
};

let activeCleanup = null;

function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("ais_theme", theme);
  const sun = document.getElementById("themeIconSun");
  const moon = document.getElementById("themeIconMoon");
  if (sun && moon) {
    sun.style.display = theme === "dark" ? "none" : "block";
    moon.style.display = theme === "dark" ? "block" : "none";
  }
}

function updateShell({ profile, ai } = {}) {
  if (profile) {
    state.profile = profile;
    const avatarEl = document.getElementById("sidebarAvatar");
    const nameEl = document.getElementById("sidebarName");
    const roleEl = document.getElementById("sidebarRole");
    if (avatarEl) avatarEl.textContent = initials(profile.name);
    if (nameEl) nameEl.textContent = profile.name || "Candidate";
    if (roleEl) roleEl.textContent = `${profile.department || "CSE"} · ${profile.target_role || "Engineer"}`;
  }
  if (ai) {
    state.ai = ai;
    const dot = document.getElementById("aiStatusDot");
    const lbl = document.getElementById("aiStatusLabel");
    if (dot) dot.classList.toggle("live", Boolean(ai.configured));
    if (lbl) lbl.textContent = ai.configured ? `Gemini Live · ${ai.model}` : "Hybrid AI Ready";
  }
}

async function openSessionModal(sessionId) {
  const overlay = document.getElementById("modalOverlay");
  const titleEl = document.getElementById("modalTitle");
  const bodyEl = document.getElementById("modalBody");
  overlay.classList.add("open");
  overlay.setAttribute("aria-hidden", "false");
  titleEl.textContent = "Loading Report…";
  bodyEl.innerHTML = `<div class="loading-state"><div class="spinner"></div><span>Loading saved session…</span></div>`;

  try {
    const { session } = await api.getHistoryItem(sessionId);
    titleEl.textContent = session.title;
    const payload = session.payload || {};
    if (session.module === "communication") {
      bodyEl.innerHTML = renderCommunicationReportHtml(payload);
    } else if (session.module === "gd") {
      bodyEl.innerHTML = renderGDReportHtml(payload);
    } else if (session.module === "mock_test") {
      bodyEl.innerHTML = renderMockTestReportHtml(payload);
    } else {
      bodyEl.innerHTML = `<pre class="code-block">${esc(JSON.stringify(payload, null, 2))}</pre>`;
    }
  } catch (err) {
    bodyEl.innerHTML = `<div class="empty-state"><h3>Could not load report</h3><p>${esc(err.message)}</p></div>`;
  }
}

function closeModal() {
  const overlay = document.getElementById("modalOverlay");
  overlay.classList.remove("open");
  overlay.setAttribute("aria-hidden", "true");
}

function getRouteKey() {
  const hash = window.location.hash.replace(/^#\/?/, "").split("?")[0].trim();
  return ROUTES[hash] ? hash : "dashboard";
}

async function navigate() {
  if (activeCleanup) {
    try { activeCleanup(); } catch { /* ignore */ }
    activeCleanup = null;
  }

  const key = getRouteKey();
  const route = ROUTES[key];
  document.getElementById("pageTitle").textContent = route.title;
  document.getElementById("pageSubtitle").textContent = route.subtitle;

  document.querySelectorAll(".nav-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.route === key);
  });

  // Close mobile sidebar if open
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebarBackdrop").classList.remove("open");

  const root = document.getElementById("viewRoot");
  root.innerHTML = `<div class="loading-state"><div class="spinner"></div><span>Loading ${esc(route.title)}…</span></div>`;

  const ctx = {
    state,
    updateShell,
    openSessionModal,
    setCleanup: (fn) => { activeCleanup = fn; },
  };

  try {
    await route.render(root, ctx);
  } catch (err) {
    root.innerHTML = `
      <div class="card empty-state">
        <h3>Unable to load view</h3>
        <p>${esc(err.message)}</p>
        <button class="btn btn-primary btn-sm" id="retryViewBtn">Retry</button>
      </div>
    `;
    root.querySelector("#retryViewBtn")?.addEventListener("click", navigate);
    toast(err.message, "error");
  }
}

async function init() {
  const savedTheme = localStorage.getItem("ais_theme") || "light";
  setTheme(savedTheme);

  document.getElementById("themeToggleBtn").addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    setTheme(current === "dark" ? "light" : "dark");
  });

  document.getElementById("mobileMenuBtn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebarBackdrop").classList.add("open");
  });
  const closeNav = () => {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");
  };
  document.getElementById("mobileCloseBtn").addEventListener("click", closeNav);
  document.getElementById("sidebarBackdrop").addEventListener("click", closeNav);

  document.getElementById("modalCloseBtn").addEventListener("click", closeModal);
  document.getElementById("modalPrintBtn").addEventListener("click", () => window.print());
  document.getElementById("modalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "modalOverlay") closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  window.addEventListener("hashchange", navigate);

  // Hydrate profile & AI status once upfront
  try {
    const [profRes, aiRes] = await Promise.all([api.getProfile(), api.getAIStatus()]);
    updateShell({ profile: profRes.profile, ai: aiRes });
  } catch {
    /* non-fatal; route load handles errors */
  }

  if (!window.location.hash) {
    window.location.hash = "#/dashboard";
  } else {
    navigate();
  }
}

init();
