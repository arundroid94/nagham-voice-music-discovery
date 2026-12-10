// api.js — helper for talking to the backend.

async function fetchJSON(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error("Request failed: " + url + " (" + res.status + ")");
  return res.json();
}

const API = {
  getHome: () => fetchJSON("/api/catalog/home"),
  getType: (type) => fetchJSON("/api/catalog/" + type),
  getDetail: (type, id) => fetchJSON("/api/catalog/detail/" + type + "/" + id),
  postIntent: (query, context, state) =>
    fetchJSON("/api/intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, context: context || null, state: state || null }),
    }),

  // --- Agora (voice) ---
  // The server gates these routes with a shared access code (DEMO_ACCESS_CODE).
  // We ask for it once per browser tab and keep it in sessionStorage (cleared when the tab closes).
  getAccessKey: () => sessionStorage.getItem("nagham_access_key") || "",

  // Resolves true when the server accepts our access code (or doesn't require one).
  ensureAccess: async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch("/api/agora/auth-check", { headers: { "x-demo-key": API.getAccessKey() } });
      if (res.ok) return true;
      if (res.status !== 401) throw new Error("Access check failed (" + res.status + ")");
      const entered = window.prompt("Enter the demo access code:");
      if (!entered) return false;
      sessionStorage.setItem("nagham_access_key", entered.trim());
    }
    sessionStorage.removeItem("nagham_access_key");
    return false;
  },

  getToken: (channel, uid) =>
    fetchJSON(`/api/agora/token?channel=${encodeURIComponent(channel)}&uid=${uid}`, {
      headers: { "x-demo-key": API.getAccessKey() },
    }),
  startAgent: (channel, uid) =>
    fetchJSON("/api/agora/start-agent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-demo-key": API.getAccessKey() },
      body: JSON.stringify({ channel, uid }),
    }),
  stopAgent: (agentId) =>
    fetchJSON("/api/agora/stop-agent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-demo-key": API.getAccessKey() },
      body: JSON.stringify({ agentId }),
    }),
};