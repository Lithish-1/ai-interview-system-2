// Utility helpers for formatting, escaping, badges, and toast notifications.

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function scoreColor(score) {
  const n = Number(score) || 0;
  if (n >= 80) return "var(--success)";
  if (n >= 60) return "var(--accent)";
  if (n >= 40) return "var(--warning)";
  return "var(--danger)";
}

export function scoreBadgeClass(score) {
  const n = Number(score) || 0;
  if (n >= 80) return "badge-success";
  if (n >= 60) return "badge-accent";
  if (n >= 40) return "badge-warning";
  return "badge-danger";
}

export function moduleLabel(module) {
  if (module === "communication") return "Communication";
  if (module === "gd") return "Group Discussion";
  if (module === "mock_test") return "Mock Test";
  return module || "Session";
}

export function moduleBadgeClass(module) {
  if (module === "communication") return "badge-cyan";
  if (module === "gd") return "badge-accent";
  if (module === "mock_test") return "badge-success";
  return "badge-neutral";
}

export function engineBadge(engine) {
  if (engine === "gemini-live") {
    return `<span class="badge badge-success">Gemini Live AI</span>`;
  }
  return `<span class="badge badge-cyan">Hybrid AI Engine</span>`;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

export function formatDate(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso).slice(0, 16);
  }
}

export function initials(name) {
  const parts = String(name || "C").trim().split(/\s+/);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() || "").join("") || "C";
}

export function labelizeKey(key) {
  return String(key || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bStar\b/, "STAR");
}

export function renderDimBars(dimensions) {
  const entries = Object.entries(dimensions || {});
  if (!entries.length) return "";
  return `
    <div class="dim-list">
      ${entries
        .map(([k, v]) => {
          const val = Math.max(0, Math.min(100, Number(v) || 0));
          return `
            <div class="dim-row">
              <div class="dim-row-top">
                <span>${esc(labelizeKey(k))}</span>
                <span style="font-family:var(--mono); color:${scoreColor(val)}">${val.toFixed(1)}</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" style="width:${val}%; background:${scoreColor(val)}"></div>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

export function toast(message, kind = "info") {
  const stack = document.getElementById("toastStack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3400);
}
