import type {
  AnalyticsResponse,
  ContextExpandResponse,
  ContextGenerateResponse,
  Memory,
  Project,
} from "./types";

const BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

async function req<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  health: () => req<{ status: string; tokenizer: string }>("/health"),
  listProjects: () => req<Project[]>("/projects"),
  createProject: (name: string, description: string) =>
    req<Project>("/projects", {
      method: "POST",
      body: JSON.stringify({ name, description }),
    }),
  importConversation: (
    project_id: string,
    source_platform: string,
    raw_text: string,
    use_gemini = false
  ) =>
    req<{
      conversation_id: string;
      extraction_method: string;
      memories_created: number;
      memories: Memory[];
      privacy_warnings: string[];
    }>("/conversations/import", {
      method: "POST",
      body: JSON.stringify({ project_id, source_platform, raw_text, use_gemini }),
    }),
  listMemories: (projectId: string) =>
    req<Memory[]>(`/projects/${projectId}/memories`),
  updateMemory: (
    memoryId: string,
    patch: { content?: string; category?: string; pinned?: boolean }
  ) =>
    req<Memory>(`/memories/${memoryId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteMemory: (memoryId: string) =>
    req<{ deleted: boolean }>(`/memories/${memoryId}`, { method: "DELETE" }),
  generateContext: (
    project_id: string,
    task: string,
    destination_platform: string,
    compression_mode: string
  ) =>
    req<ContextGenerateResponse>("/context/generate", {
      method: "POST",
      body: JSON.stringify({
        project_id,
        task,
        destination_platform,
        compression_mode,
      }),
    }),
  expandContext: (
    project_id: string,
    follow_up_query: string,
    existing_context: string,
    included_memory_ids: string[],
    destination_platform: string,
    compression_mode: string
  ) =>
    req<ContextExpandResponse>("/context/expand", {
      method: "POST",
      body: JSON.stringify({
        project_id,
        follow_up_query,
        existing_context,
        included_memory_ids,
        destination_platform,
        compression_mode,
      }),
    }),
  getAnalytics: (pricePerMillion = 3.0) =>
    req<AnalyticsResponse>(`/analytics?price_per_million=${pricePerMillion}`),
};
