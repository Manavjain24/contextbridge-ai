export interface Project {
  id: string;
  name: string;
  description: string;
  is_demo: boolean;
  memory_count: number;
  platforms: string[];
  created_at: string;
  updated_at: string;
}

export interface Memory {
  id: string;
  project_id: string;
  category: string;
  content: string;
  source_platform: string;
  pinned: boolean;
  token_count: number;
  created_at: string;
  updated_at: string;
  relevance_score?: number;
}

export interface ContextGenerateResponse {
  context_text: string;
  original_tokens: number;
  optimized_tokens: number;
  tokens_saved: number;
  reduction_pct: number;
  target_budget: number;
  selected_memories: Memory[];
  warnings: string[];
  processing_time_ms: number;
  tokenizer: string;
}

export interface ContextExpandResponse {
  context_text: string;
  newly_added_memories: Memory[];
  cumulative_tokens: number;
  processing_time_ms: number;
  warnings: string[];
  tokenizer: string;
}

export interface AnalyticsResponse {
  summary: {
    total_transfers: number;
    total_original_tokens: number;
    total_optimized_tokens: number;
    total_tokens_saved: number;
    avg_reduction_pct: number;
    expansion_count: number;
    avg_processing_time_ms: number;
    estimated_gross_api_savings_usd: number;
    price_per_million_usd: number;
    tokenizer: string;
  };
  platform_savings: { platform: string; tokens_saved: number }[];
  mode_distribution: { mode: string; count: number }[];
  project_savings: { project: string; tokens_saved: number }[];
  daily_series: {
    date: string;
    original_tokens: number;
    optimized_tokens: number;
    tokens_saved: number;
  }[];
  recent_events: {
    id: string;
    project_name: string;
    destination_platform: string;
    compression_mode: string;
    original_tokens: number;
    optimized_tokens: number;
    tokens_saved: number;
    reduction_pct: number;
    is_expansion: boolean;
    is_demo: boolean;
    created_at: string;
  }[];
}
