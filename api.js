// REST API client for the AI Interview System backend.

async function request(path, options = {}) {
  const config = {
    method: options.method || "GET",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  };
  if (options.body !== undefined) {
    config.body = JSON.stringify(options.body);
  }
  const resp = await fetch(path, config);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (${resp.status})`);
  }
  return data;
}

export const api = {
  health: () => request("/api/health"),
  meta: () => request("/api/meta"),
  dashboard: () => request("/api/dashboard"),
  getProfile: () => request("/api/profile"),
  updateProfile: (body) => request("/api/profile", { method: "PUT", body }),
  getAIStatus: () => request("/api/ai/status"),
  configureAI: (body) => request("/api/ai/configure", { method: "POST", body }),
  testAI: () => request("/api/ai/test", { method: "POST" }),

  getCommPrompts: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/api/communication/prompts${qs ? `?${qs}` : ""}`);
  },
  analyzeCommunication: (body) => request("/api/communication/analyze", { method: "POST", body }),

  getGDTopics: () => request("/api/gd/topics"),
  startGD: (body) => request("/api/gd/start", { method: "POST", body }),
  submitGDTurn: (body) => request("/api/gd/turn", { method: "POST", body }),
  evaluateGD: (body) => request("/api/gd/evaluate", { method: "POST", body }),

  getMockDomains: () => request("/api/mock-test/domains"),
  startMockTest: (body) => request("/api/mock-test/start", { method: "POST", body }),
  submitMockTest: (body) => request("/api/mock-test/submit", { method: "POST", body }),

  listHistory: (module = "all") => request(`/api/history?module=${encodeURIComponent(module)}`),
  getHistoryItem: (id) => request(`/api/history/${encodeURIComponent(id)}`),
  deleteHistoryItem: (id) => request(`/api/history/${encodeURIComponent(id)}`, { method: "DELETE" }),
  clearHistory: () => request("/api/history/clear", { method: "POST" }),
};
