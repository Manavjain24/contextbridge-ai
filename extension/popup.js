const API_BASE = "http://127.0.0.1:8000";

let detectedPlatform = "ChatGPT";
let includedMemoryIds = [];

const platformBadge = document.getElementById("platformBadge");
const projectSelect = document.getElementById("projectSelect");
const taskInput = document.getElementById("taskInput");
const modeSelect = document.getElementById("modeSelect");
const previewBox = document.getElementById("previewBox");
const savingsBox = document.getElementById("savingsBox");
const statusMsg = document.getElementById("statusMsg");

function setStatus(msg) {
  statusMsg.textContent = msg;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function init() {
  try {
    const res = await fetch(`${API_BASE}/projects`);
    const projects = await res.json();
    projectSelect.innerHTML = projects
      .map((p) => `<option value="${p.id}">${p.name}</option>`)
      .join("");
  } catch {
    setStatus("Backend offline. Start uvicorn on 127.0.0.1:8000.");
  }

  try {
    const tab = await getActiveTab();
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, { type: "GET_PLATFORM" }, (resp) => {
        if (chrome.runtime.lastError || !resp) {
          platformBadge.textContent = "Manual Mode";
        } else {
          detectedPlatform = resp.platform;
          platformBadge.textContent = resp.platform;
        }
      });
    }
  } catch {
    platformBadge.textContent = "Manual Mode";
  }
}

document.getElementById("captureBtn").addEventListener("click", async () => {
  const tab = await getActiveTab();
  if (!tab?.id) return;
  chrome.tabs.sendMessage(tab.id, { type: "CAPTURE_CONVERSATION" }, async (resp) => {
    if (chrome.runtime.lastError || !resp?.text) {
      setStatus("Could not capture from page. Paste into dashboard.");
      return;
    }
    setStatus("Extracting memories...");
    const r = await fetch(`${API_BASE}/conversations/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: projectSelect.value,
        source_platform: resp.platform || "ChatGPT",
        raw_text: resp.text,
        use_gemini: false,
      }),
    });
    const data = await r.json();
    setStatus(`Saved ${data.memories_created} memories from ${resp.platform}.`);
  });
});

document.getElementById("generateBtn").addEventListener("click", async () => {
  const task = taskInput.value.trim();
  if (!task) {
    setStatus("Enter a task first.");
    return;
  }
  setStatus("Generating context...");
  const r = await fetch(`${API_BASE}/context/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: projectSelect.value,
      task,
      destination_platform: detectedPlatform,
      compression_mode: modeSelect.value,
    }),
  });
  const data = await r.json();
  previewBox.value = data.context_text;
  includedMemoryIds = (data.selected_memories || []).map((m) => m.id);
  savingsBox.style.display = "block";
  savingsBox.textContent = `Tokens: ${data.original_tokens} -> ${data.optimized_tokens} (Saved ${data.tokens_saved} / ${data.reduction_pct}%)`;
  setStatus("Context ready.");
});

document.getElementById("expandBtn").addEventListener("click", async () => {
  if (!previewBox.value.trim()) return;
  setStatus("Expanding context...");
  const r = await fetch(`${API_BASE}/context/expand`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: projectSelect.value,
      follow_up_query: taskInput.value.trim() || "additional details",
      existing_context: previewBox.value,
      included_memory_ids: includedMemoryIds,
      destination_platform: detectedPlatform,
      compression_mode: modeSelect.value,
    }),
  });
  const data = await r.json();
  previewBox.value = data.context_text;
  (data.newly_added_memories || []).forEach((m) => includedMemoryIds.push(m.id));
  setStatus(`Expanded (+${(data.newly_added_memories || []).length} memories, ${data.cumulative_tokens} tok).`);
});

document.getElementById("copyBtn").addEventListener("click", () => {
  navigator.clipboard.writeText(previewBox.value);
  setStatus("Copied to clipboard.");
});

document.getElementById("injectBtn").addEventListener("click", async () => {
  const tab = await getActiveTab();
  if (!tab?.id) return;
  chrome.tabs.sendMessage(
    tab.id,
    { type: "INJECT_CONTEXT", contextText: previewBox.value },
    (resp) => {
      if (chrome.runtime.lastError || !resp?.ok) {
        setStatus(resp?.error || "Injection failed. Use Copy Context.");
      } else {
        setStatus("Injected into prompt input (not auto-submitted).");
      }
    }
  );
});

init();
