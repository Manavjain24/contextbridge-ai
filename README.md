# ContextBridge AI

> **Switch your AI, not your context.**

ContextBridge AI is a universal AI context management and token optimization platform that lets you transfer relevant project context between **ChatGPT, Claude, Gemini, and Grok** without repeatedly re-explaining your project.

## Core Engines

1. **Universal Memory Engine** — Multi-project SQLite workspaces, conversation import, deterministic + optional Gemini API memory extraction across 8 categories, and pin/edit/delete controls.
2. **Semantic Retrieval Engine** — Local TF-IDF cosine similarity ranking with pinned-memory preservation and near-duplicate filtering.
3. **Adaptive Compression Engine** — Three target modes (`High Fidelity` ~65%, `Balanced` ~30%, `Aggressive` ~10–15%) with `tiktoken` (`cl100k_base`) token counting and budget/privacy warnings.
4. **Smart Context Expansion Engine** — Lazy-loading follow-up retrieval (`POST /context/expand`) that merges additional memories and recalculates cumulative tokens.
5. **Token Analytics Engine** — Persistent SQLite transfer metrics, before/after token charts, platform/mode breakdowns, and configurable gross API cost savings.

## Tech Stack

- **Frontend**: React, Vite, TypeScript, Tailwind CSS, Recharts, Lucide React
- **Backend**: Python, FastAPI, SQLite, `tiktoken`, optional `google-genai`
- **Extension**: Chrome Manifest V3 (JavaScript)

## Quick Start

### 1. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install --prefer-binary -r requirements.txt
.\.venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

### 3. Chrome Extension
1. Open `chrome://extensions/` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.
4. Open ChatGPT or Claude and click the **ContextBridge AI** extension icon.

## Environment Variables

- `GEMINI_API_KEY` *(optional)* — Enables Gemini-based memory extraction when selected during import. Deterministic extraction works without it.
- `VITE_API_URL` *(optional)* — Frontend API base URL (defaults to `http://127.0.0.1:8000`).
