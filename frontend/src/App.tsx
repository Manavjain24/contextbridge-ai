import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Brain,
  Check,
  Copy,
  Database,
  Download,
  Edit3,
  FolderKanban,
  Layers,
  Pin,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "./api";
import type {
  AnalyticsResponse,
  ContextGenerateResponse,
  Memory,
  Project,
} from "./types";

type NavTab =
  | "overview"
  | "projects"
  | "vault"
  | "builder"
  | "analytics"
  | "settings";

const PLATFORMS = ["ChatGPT", "Claude", "Gemini", "Grok"];
const COMPRESSION_MODES = [
  { id: "High Fidelity", desc: "~65% target" },
  { id: "Balanced", desc: "~30% target" },
  { id: "Aggressive", desc: "~10-15% target" },
];
const CATEGORIES = [
  "Project goals",
  "Requirements",
  "Technical decisions",
  "Technology stack",
  "User preferences",
  "Pending tasks",
  "Important facts",
  "Known issues",
];
const PIE_COLORS = ["#8b5cf6", "#6366f1", "#a855f7", "#ec4899"];

export function App() {
  const [tab, setTab] = useState<NavTab>("overview");
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [memories, setMemories] = useState<Memory[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [pricePerMillion, setPricePerMillion] = useState<number>(3.0);
  const [error, setError] = useState<string>("");
  const [toast, setToast] = useState<string>("");

  // Create Project state
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");

  // Import Conversation state
  const [importPlatform, setImportPlatform] = useState("ChatGPT");
  const [importText, setImportText] = useState("");
  const [useGemini, setUseGemini] = useState(false);
  const [importing, setImporting] = useState(false);

  // Vault state
  const [vaultSearch, setVaultSearch] = useState("");
  const [vaultCategory, setVaultCategory] = useState("All");
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");

  // Context Builder state
  const [destPlatform, setDestPlatform] = useState("Claude");
  const [taskInput, setTaskInput] = useState(
    "Implement HIPAA-compliant FHIR R4 patient intake API endpoints"
  );
  const [compressionMode, setCompressionMode] = useState("Balanced");
  const [generated, setGenerated] = useState<ContextGenerateResponse | null>(
    null
  );
  const [followUpQuery, setFollowUpQuery] = useState("");
  const [generating, setGenerating] = useState(false);
  const [expanding, setExpanding] = useState(false);
  const [copied, setCopied] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3000);
  };

  const loadAll = async () => {
    try {
      setError("");
      const [projs, anal] = await Promise.all([
        api.listProjects(),
        api.getAnalytics(pricePerMillion),
      ]);
      setProjects(projs);
      setAnalytics(anal);
      if (projs.length > 0 && !selectedProjectId) {
        setSelectedProjectId(projs[0].id);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to connect to backend");
    }
  };

  useEffect(() => {
    loadAll();
  }, [pricePerMillion]);

  useEffect(() => {
    if (!selectedProjectId) return;
    api
      .listMemories(selectedProjectId)
      .then(setMemories)
      .catch((e) => setError(e.message));
  }, [selectedProjectId]);

  const totalMemories = useMemo(
    () => projects.reduce((acc, p) => acc + p.memory_count, 0),
    [projects]
  );

  const filteredMemories = useMemo(() => {
    return memories.filter((m) => {
      const matchesCat =
        vaultCategory === "All" || m.category === vaultCategory;
      const matchesSearch =
        !vaultSearch.trim() ||
        m.content.toLowerCase().includes(vaultSearch.toLowerCase()) ||
        m.category.toLowerCase().includes(vaultSearch.toLowerCase()) ||
        m.source_platform.toLowerCase().includes(vaultSearch.toLowerCase());
      return matchesCat && matchesSearch;
    });
  }, [memories, vaultCategory, vaultSearch]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    const created = await api.createProject(newProjName, newProjDesc);
    setNewProjName("");
    setNewProjDesc("");
    setSelectedProjectId(created.id);
    await loadAll();
    showToast(`Project "${created.name}" created`);
  };

  const handleImportConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !importText.trim()) return;
    setImporting(true);
    try {
      const res = await api.importConversation(
        selectedProjectId,
        importPlatform,
        importText,
        useGemini
      );
      setImportText("");
      const mems = await api.listMemories(selectedProjectId);
      setMemories(mems);
      await loadAll();
      const warnMsg =
        res.privacy_warnings.length > 0
          ? ` (${res.privacy_warnings.join("; ")})`
          : "";
      showToast(
        `Extracted ${res.memories_created} memories via ${res.extraction_method}${warnMsg}`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const handleTogglePin = async (m: Memory) => {
    await api.updateMemory(m.id, { pinned: !m.pinned });
    setMemories(await api.listMemories(selectedProjectId));
  };

  const handleSaveEdit = async (id: string) => {
    if (!editContent.trim()) return;
    await api.updateMemory(id, { content: editContent });
    setEditingMemoryId(null);
    setMemories(await api.listMemories(selectedProjectId));
    showToast("Memory updated");
  };

  const handleDeleteMemory = async (id: string) => {
    await api.deleteMemory(id);
    setMemories(await api.listMemories(selectedProjectId));
    await loadAll();
    showToast("Memory deleted");
  };

  const handleGenerateContext = async () => {
    if (!selectedProjectId || !taskInput.trim()) return;
    setGenerating(true);
    try {
      const res = await api.generateContext(
        selectedProjectId,
        taskInput,
        destPlatform,
        compressionMode
      );
      setGenerated(res);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  const handleExpandContext = async () => {
    if (!generated || !followUpQuery.trim()) return;
    setExpanding(true);
    try {
      const res = await api.expandContext(
        selectedProjectId,
        followUpQuery,
        generated.context_text,
        generated.selected_memories.map((m) => m.id),
        destPlatform,
        compressionMode
      );
      setGenerated({
        ...generated,
        context_text: res.context_text,
        optimized_tokens: res.cumulative_tokens,
        selected_memories: [
          ...generated.selected_memories,
          ...res.newly_added_memories,
        ],
        warnings: [...generated.warnings, ...res.warnings],
      });
      setFollowUpQuery("");
      await loadAll();
      showToast(`Added ${res.newly_added_memories.length} memories`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Expansion failed");
    } finally {
      setExpanding(false);
    }
  };

  const handleCopyContext = () => {
    if (!generated) return;
    navigator.clipboard.writeText(generated.context_text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportMarkdown = () => {
    if (!generated) return;
    const blob = new Blob([generated.context_text], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contextbridge-${destPlatform.toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: "overview", label: "Overview", icon: <Activity className="w-4 h-4" /> },
    { id: "projects", label: "Projects", icon: <FolderKanban className="w-4 h-4" /> },
    { id: "vault", label: "Memory Vault", icon: <Database className="w-4 h-4" /> },
    { id: "builder", label: "Context Builder", icon: <Zap className="w-4 h-4" /> },
    { id: "analytics", label: "Analytics", icon: <BarChart3 className="w-4 h-4" /> },
    { id: "settings", label: "Settings", icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex bg-[#0d0e12] text-gray-100">
      {/* Sidebar */}
      <aside className="w-64 border-r border-white/10 bg-[#12131a] flex flex-col justify-between p-4 shrink-0">
        <div>
          <div className="flex items-center gap-2.5 px-2 py-3 mb-6">
            <div className="w-8 h-8 rounded-lg bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold text-sm tracking-tight text-white">
                ContextBridge AI
              </div>
              <div className="text-[11px] text-gray-400">
                Switch your AI, not your context.
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  tab === item.id
                    ? "bg-purple-600/20 text-purple-300 border border-purple-500/30"
                    : "text-gray-400 hover:text-gray-200 hover:bg-white/5"
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="p-3 rounded-lg bg-white/5 border border-white/10 text-xs text-gray-400 space-y-1">
          <div className="text-gray-300 font-medium">Active Workspace</div>
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="w-full mt-1 bg-[#0d0e12] border border-white/10 rounded px-2 py-1.5 text-xs text-gray-200 focus:outline-none focus:border-purple-500"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 md:p-8 overflow-y-auto">
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-center justify-between">
            <span>{error}</span>
            <button onClick={() => setError("")} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}
        {toast && (
          <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-lg bg-purple-600 text-white text-sm shadow-lg">
            {toast}
          </div>
        )}

        {/* OVERVIEW */}
        {tab === "overview" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-semibold text-white">Overview</h1>
                <p className="text-sm text-gray-400">
                  Universal AI context management & token optimization
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setTab("projects")}
                  className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-sm flex items-center gap-2"
                >
                  <Upload className="w-4 h-4 text-purple-400" />
                  Import Conversation
                </button>
                <button
                  onClick={() => setTab("builder")}
                  className="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium flex items-center gap-2"
                >
                  <Zap className="w-4 h-4" />
                  Build Context
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Total Memories"
                value={String(totalMemories)}
                sub="Persisted in SQLite"
              />
              <StatCard
                label="Active Projects"
                value={String(projects.length)}
                sub="Isolated workspaces"
              />
              <StatCard
                label="Tokens Saved"
                value={
                  analytics
                    ? analytics.summary.total_tokens_saved.toLocaleString()
                    : "0"
                }
                sub={analytics?.summary.tokenizer || "tiktoken estimate"}
              />
              <StatCard
                label="Avg Compression"
                value={
                  analytics ? `${analytics.summary.avg_reduction_pct}%` : "0%"
                }
                sub="Across context transfers"
              />
            </div>

            <div className="rounded-xl bg-[#12131a] border border-white/10 p-5">
              <h2 className="text-base font-medium text-white mb-4">
                Recent Context Transfers
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-gray-400 border-b border-white/10">
                    <tr>
                      <th className="pb-2">Project</th>
                      <th className="pb-2">Destination</th>
                      <th className="pb-2">Mode</th>
                      <th className="pb-2">Original</th>
                      <th className="pb-2">Optimized</th>
                      <th className="pb-2">Saved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {analytics?.recent_events.slice(0, 6).map((ev) => (
                      <tr key={ev.id} className="text-gray-300">
                        <td className="py-2.5">
                          {ev.project_name}
                          {ev.is_demo && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300">
                              DEMO
                            </span>
                          )}
                        </td>
                        <td className="py-2.5">{ev.destination_platform}</td>
                        <td className="py-2.5">{ev.compression_mode}</td>
                        <td className="py-2.5">{ev.original_tokens}</td>
                        <td className="py-2.5">{ev.optimized_tokens}</td>
                        <td className="py-2.5 text-emerald-400">
                          -{ev.tokens_saved} ({ev.reduction_pct}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* PROJECTS */}
        {tab === "projects" && (
          <div className="space-y-6">
            <h1 className="text-2xl font-semibold text-white">Projects</h1>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleCreateProject}
                className="rounded-xl bg-[#12131a] border border-white/10 p-5 space-y-3"
              >
                <h2 className="text-base font-medium text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 text-purple-400" /> Create Project
                  Workspace
                </h2>
                <input
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="Project name (e.g., FinTech Mobile App)"
                  className="w-full bg-[#0d0e12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500"
                />
                <input
                  value={newProjDesc}
                  onChange={(e) => setNewProjDesc(e.target.value)}
                  placeholder="Short description"
                  className="w-full bg-[#0d0e12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-sm font-medium text-white"
                >
                  Create Project
                </button>
              </form>

              <form
                onSubmit={handleImportConversation}
                className="rounded-xl bg-[#12131a] border border-white/10 p-5 space-y-3"
              >
                <h2 className="text-base font-medium text-white flex items-center gap-2">
                  <Upload className="w-4 h-4 text-purple-400" /> Import AI
                  Conversation
                </h2>
                <div className="flex gap-3">
                  <select
                    value={importPlatform}
                    onChange={(e) => setImportPlatform(e.target.value)}
                    className="bg-[#0d0e12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-xs text-gray-300">
                    <input
                      type="checkbox"
                      checked={useGemini}
                      onChange={(e) => setUseGemini(e.target.checked)}
                    />
                    Use Gemini API if configured
                  </label>
                </div>
                <textarea
                  rows={4}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Paste conversation text from ChatGPT, Claude, Gemini, or Grok..."
                  className="w-full bg-[#0d0e12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500"
                />
                <button
                  type="submit"
                  disabled={importing}
                  className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-medium text-white"
                >
                  {importing ? "Extracting Memories..." : "Extract & Save Memories"}
                </button>
              </form>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {projects.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setSelectedProjectId(p.id)}
                  className={`cursor-pointer rounded-xl p-5 border transition ${
                    selectedProjectId === p.id
                      ? "bg-purple-600/10 border-purple-500/40"
                      : "bg-[#12131a] border-white/10 hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-medium text-white">{p.name}</h3>
                    {p.is_demo && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                        DEMO
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mb-4 line-clamp-2">
                    {p.description || "No description"}
                  </p>
                  <div className="flex items-center justify-between text-xs text-gray-400">
                    <span>{p.memory_count} memories</span>
                    <span>{p.platforms.join(", ") || "No imports yet"}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MEMORY VAULT */}
        {tab === "vault" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-2xl font-semibold text-white">Memory Vault</h1>
              <div className="flex gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    value={vaultSearch}
                    onChange={(e) => setVaultSearch(e.target.value)}
                    placeholder="Search memories..."
                    className="pl-9 pr-3 py-2 rounded-lg bg-[#12131a] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <select
                  value={vaultCategory}
                  onChange={(e) => setVaultCategory(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-[#12131a] border border-white/10 text-sm text-white"
                >
                  <option value="All">All Categories</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredMemories.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl bg-[#12131a] border border-white/10 p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-medium">
                        {m.category}
                      </span>
                      <span className="text-xs text-gray-400">
                        {m.source_platform} • {m.token_count} tok
                      </span>
                    </div>
                    {editingMemoryId === m.id ? (
                      <div className="space-y-2">
                        <textarea
                          rows={3}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="w-full bg-[#0d0e12] border border-purple-500/40 rounded p-2 text-sm text-white"
                        />
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleSaveEdit(m.id)}
                            className="px-3 py-1 rounded bg-purple-600 text-xs text-white"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditingMemoryId(null)}
                            className="px-3 py-1 rounded bg-white/10 text-xs text-gray-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-gray-200">{m.content}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/5 text-xs text-gray-500">
                    <span>{new Date(m.updated_at).toLocaleString()}</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleTogglePin(m)}
                        title="Pin memory"
                        className={`p-1.5 rounded hover:bg-white/10 ${
                          m.pinned ? "text-purple-400" : "text-gray-400"
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setEditingMemoryId(m.id);
                          setEditContent(m.content);
                        }}
                        title="Edit memory"
                        className="p-1.5 rounded hover:bg-white/10 text-gray-400"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteMemory(m.id)}
                        title="Delete memory"
                        className="p-1.5 rounded hover:bg-white/10 text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CONTEXT BUILDER */}
        {tab === "builder" && (
          <div className="space-y-6">
            <h1 className="text-2xl font-semibold text-white">
              Context Builder
            </h1>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column */}
              <div className="lg:col-span-5 space-y-4 rounded-xl bg-[#12131a] border border-white/10 p-5">
                <div>
                  <label className="text-xs text-gray-400">Project</label>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="w-full mt-1 bg-[#0d0e12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-gray-400">Destination AI</label>
                  <div className="grid grid-cols-4 gap-2 mt-1">
                    {PLATFORMS.map((p) => (
                      <button
                        key={p}
                        onClick={() => setDestPlatform(p)}
                        className={`py-2 rounded-lg text-xs font-medium border ${
                          destPlatform === p
                            ? "bg-purple-600/20 border-purple-500 text-purple-300"
                            : "bg-[#0d0e12] border-white/10 text-gray-400"
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs text-gray-400">Current Task</label>
                  <textarea
                    rows={3}
                    value={taskInput}
                    onChange={(e) => setTaskInput(e.target.value)}
                    className="w-full mt-1 bg-[#0d0e12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="text-xs text-gray-400">
                    Compression Mode
                  </label>
                  <div className="grid grid-cols-3 gap-2 mt-1">
                    {COMPRESSION_MODES.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setCompressionMode(m.id)}
                        className={`p-2 rounded-lg text-left border ${
                          compressionMode === m.id
                            ? "bg-purple-600/20 border-purple-500 text-purple-200"
                            : "bg-[#0d0e12] border-white/10 text-gray-400"
                        }`}
                      >
                        <div className="text-xs font-medium">{m.id}</div>
                        <div className="text-[10px] opacity-75">{m.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={handleGenerateContext}
                  disabled={generating}
                  className="w-full py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  {generating ? "Generating..." : "Generate Context"}
                </button>

                {generated && (
                  <div className="pt-4 border-t border-white/10 space-y-2">
                    <label className="text-xs text-gray-400">
                      Lazy Context Expansion (Follow-up Query)
                    </label>
                    <div className="flex gap-2">
                      <input
                        value={followUpQuery}
                        onChange={(e) => setFollowUpQuery(e.target.value)}
                        placeholder="e.g., WebSocket or RBAC details"
                        className="flex-1 bg-[#0d0e12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                      />
                      <button
                        onClick={handleExpandContext}
                        disabled={expanding}
                        className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm text-white flex items-center gap-1.5"
                      >
                        <Layers className="w-4 h-4 text-purple-400" />
                        {expanding ? "..." : "Expand"}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column */}
              <div className="lg:col-span-7 space-y-4">
                {generated ? (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      <StatCard
                        label="Original Tokens"
                        value={String(generated.original_tokens)}
                        sub={generated.tokenizer}
                      />
                      <StatCard
                        label="Optimized Tokens"
                        value={String(generated.optimized_tokens)}
                        sub={`${generated.processing_time_ms} ms`}
                      />
                      <StatCard
                        label="Compression"
                        value={`${generated.reduction_pct}%`}
                        sub={`Saved ${generated.tokens_saved} tokens`}
                      />
                    </div>

                    {generated.warnings.length > 0 && (
                      <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-1">
                        {generated.warnings.map((w, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <ShieldAlert className="w-4 h-4 shrink-0" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-xl bg-[#12131a] border border-white/10 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-white">
                          Generated Context Preview
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={handleCopyContext}
                            className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs text-white flex items-center gap-1.5"
                          >
                            {copied ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copied ? "Copied" : "Copy"}
                          </button>
                          <button
                            onClick={handleExportMarkdown}
                            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Export .md
                          </button>
                        </div>
                      </div>
                      <pre className="bg-[#0d0e12] border border-white/10 rounded-lg p-3 text-xs text-gray-200 whitespace-pre-wrap max-h-72 overflow-y-auto">
                        {generated.context_text}
                      </pre>
                    </div>

                    <div className="rounded-xl bg-[#12131a] border border-white/10 p-4">
                      <div className="text-sm font-medium text-white mb-2">
                        Retrieved Memories ({generated.selected_memories.length})
                      </div>
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {generated.selected_memories.map((m) => (
                          <div
                            key={m.id}
                            className="text-xs p-2.5 rounded-lg bg-[#0d0e12] border border-white/5 flex justify-between gap-2"
                          >
                            <div>
                              <span className="text-purple-400 font-medium">
                                [{m.category}]
                              </span>{" "}
                              <span className="text-gray-300">{m.content}</span>
                            </div>
                            <span className="text-gray-500 shrink-0">
                              {m.source_platform}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="h-full min-h-[360px] rounded-xl bg-[#12131a] border border-white/10 flex flex-col items-center justify-center text-gray-400 text-sm p-8 text-center">
                    <Zap className="w-8 h-8 text-purple-400 mb-3" />
                    Select a project, enter your task, and click{" "}
                    <strong className="text-white">Generate Context</strong> to
                    build an optimized prompt packet.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ANALYTICS */}
        {tab === "analytics" && analytics && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-semibold text-white">Analytics</h1>
                <p className="text-xs text-gray-400">
                  Persisted SQLite transfer events •{" "}
                  {analytics.summary.tokenizer} • Estimated gross API savings
                  only (not subscription savings)
                </p>
              </div>
              <div className="text-right">
                <div className="text-xs text-gray-400">
                  Est. Gross API Savings (@ ${pricePerMillion}/1M tok)
                </div>
                <div className="text-xl font-semibold text-emerald-400">
                  ${analytics.summary.estimated_gross_api_savings_usd}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl bg-[#12131a] border border-white/10 p-5">
                <h3 className="text-sm font-medium text-white mb-4">
                  Before vs After Token Consumption (Daily)
                </h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.daily_series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#262730" />
                      <XAxis dataKey="date" stroke="#9ca3af" fontSize={12} />
                      <YAxis stroke="#9ca3af" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#12131a",
                          borderColor: "#333",
                        }}
                      />
                      <Legend />
                      <Bar
                        dataKey="original_tokens"
                        name="Original Tokens"
                        fill="#6366f1"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="optimized_tokens"
                        name="Optimized Tokens"
                        fill="#8b5cf6"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl bg-[#12131a] border border-white/10 p-5">
                <h3 className="text-sm font-medium text-white mb-4">
                  Compression Mode Distribution
                </h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.mode_distribution}
                        dataKey="count"
                        nameKey="mode"
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        label
                      >
                        {analytics.mode_distribution.map((_, idx) => (
                          <Cell
                            key={idx}
                            fill={PIE_COLORS[idx % PIE_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#12131a",
                          borderColor: "#333",
                        }}
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl bg-[#12131a] border border-white/10 p-5">
                <h3 className="text-sm font-medium text-white mb-4">
                  Platform-wise Token Savings
                </h3>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.platform_savings}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#262730" />
                      <XAxis dataKey="platform" stroke="#9ca3af" fontSize={12} />
                      <YAxis stroke="#9ca3af" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#12131a",
                          borderColor: "#333",
                        }}
                      />
                      <Bar
                        dataKey="tokens_saved"
                        name="Tokens Saved"
                        fill="#a855f7"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl bg-[#12131a] border border-white/10 p-5">
                <h3 className="text-sm font-medium text-white mb-4">
                  Engine Metrics
                </h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="p-3 rounded-lg bg-[#0d0e12] border border-white/5">
                    <div className="text-gray-400 text-xs">Total Transfers</div>
                    <div className="text-lg font-semibold text-white">
                      {analytics.summary.total_transfers}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#0d0e12] border border-white/5">
                    <div className="text-gray-400 text-xs">
                      Context Expansions
                    </div>
                    <div className="text-lg font-semibold text-white">
                      {analytics.summary.expansion_count}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#0d0e12] border border-white/5">
                    <div className="text-gray-400 text-xs">
                      Avg Processing Time
                    </div>
                    <div className="text-lg font-semibold text-white">
                      {analytics.summary.avg_processing_time_ms} ms
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#0d0e12] border border-white/5">
                    <div className="text-gray-400 text-xs">Avg Reduction</div>
                    <div className="text-lg font-semibold text-emerald-400">
                      {analytics.summary.avg_reduction_pct}%
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS */}
        {tab === "settings" && (
          <div className="space-y-6 max-w-2xl">
            <h1 className="text-2xl font-semibold text-white">Settings</h1>
            <div className="rounded-xl bg-[#12131a] border border-white/10 p-5 space-y-4">
              <div>
                <label className="text-sm font-medium text-white">
                  Input Token Price ($ per 1M tokens)
                </label>
                <p className="text-xs text-gray-400 mb-2">
                  Used to estimate gross API cost savings on transferred
                  context.
                </p>
                <input
                  type="number"
                  step="0.5"
                  min="0.1"
                  value={pricePerMillion}
                  onChange={(e) =>
                    setPricePerMillion(parseFloat(e.target.value) || 3.0)
                  }
                  className="w-40 bg-[#0d0e12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="pt-4 border-t border-white/10 space-y-2 text-xs text-gray-400">
                <div className="text-sm font-medium text-white">
                  Privacy & Security Guardrails
                </div>
                <p>
                  • Automatic detection and redaction of API keys, bearer
                  tokens, and passwords before storage or transfer.
                </p>
                <p>
                  • Imported AI responses are treated as untrusted data;
                  embedded instructions are never executed.
                </p>
                <p>
                  • Project memories are strictly isolated by project ID in
                  SQLite.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-xl bg-[#12131a] border border-white/10 p-4">
      <div className="text-xs text-gray-400">{label}</div>
      <div className="text-2xl font-semibold text-white mt-1">{value}</div>
      <div className="text-[11px] text-gray-500 mt-1 truncate">{sub}</div>
    </div>
  );
}

export default App;
