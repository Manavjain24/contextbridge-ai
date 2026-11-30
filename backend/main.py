import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from db import get_conn, init_db
from engines import (
    build_context_packet,
    compress_text_item,
    extract_memories_deterministic,
    extract_memories_with_gemini,
    rank_memories_tfidf,
)
from privacy import scan_and_redact
from tokenizer import TOKENIZER_NAME, count_tokens

load_dotenv()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="ContextBridge AI API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = ""


class ConversationImport(BaseModel):
    project_id: str
    source_platform: str = "ChatGPT"
    raw_text: str = Field(..., min_length=5)
    use_gemini: bool = False


class MemoryUpdate(BaseModel):
    content: Optional[str] = None
    category: Optional[str] = None
    pinned: Optional[bool] = None


class ContextGenerateRequest(BaseModel):
    project_id: str
    task: str = Field(..., min_length=1)
    destination_platform: str = "Claude"
    compression_mode: str = "Balanced"


class ContextExpandRequest(BaseModel):
    project_id: str
    follow_up_query: str = Field(..., min_length=1)
    existing_context: str = ""
    included_memory_ids: List[str] = []
    destination_platform: str = "Claude"
    compression_mode: str = "Balanced"


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "ContextBridge AI",
        "tokenizer": TOKENIZER_NAME,
    }


@app.get("/projects")
def list_projects():
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT p.*,
               COUNT(m.id) AS memory_count,
               GROUP_CONCAT(DISTINCT m.source_platform) AS platforms
        FROM projects p
        LEFT JOIN memories m ON m.project_id = p.id
        GROUP BY p.id
        ORDER BY p.updated_at DESC
        """
    ).fetchall()
    conn.close()
    result = []
    for r in rows:
        platforms = [p for p in (r["platforms"] or "").split(",") if p]
        result.append(
            {
                "id": r["id"],
                "name": r["name"],
                "description": r["description"],
                "is_demo": bool(r["is_demo"]),
                "memory_count": r["memory_count"],
                "platforms": platforms,
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
        )
    return result


@app.post("/projects")
def create_project(payload: ProjectCreate):
    conn = get_conn()
    now = datetime.now(timezone.utc).isoformat()
    pid = str(uuid.uuid4())
    conn.execute(
        "INSERT INTO projects (id, name, description, is_demo, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)",
        (pid, payload.name.strip(), payload.description.strip(), now, now),
    )
    conn.commit()
    conn.close()
    return {
        "id": pid,
        "name": payload.name.strip(),
        "description": payload.description.strip(),
        "is_demo": False,
        "memory_count": 0,
        "platforms": [],
        "created_at": now,
        "updated_at": now,
    }


@app.post("/conversations/import")
def import_conversation(payload: ConversationImport):
    conn = get_conn()
    proj = conn.execute("SELECT id FROM projects WHERE id = ?", (payload.project_id,)).fetchone()
    if not proj:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found")

    redacted_text, privacy_warnings = scan_and_redact(payload.raw_text)
    now = datetime.now(timezone.utc).isoformat()
    conv_id = str(uuid.uuid4())
    conn.execute(
        "INSERT INTO conversations (id, project_id, source_platform, raw_text, created_at) VALUES (?, ?, ?, ?, ?)",
        (conv_id, payload.project_id, payload.source_platform, redacted_text, now),
    )

    extracted = None
    extraction_method = "deterministic"
    if payload.use_gemini:
        extracted = extract_memories_with_gemini(redacted_text)
        if extracted:
            extraction_method = "gemini"

    if not extracted:
        extracted = extract_memories_deterministic(redacted_text)

    created_memories = []
    for item in extracted:
        mid = str(uuid.uuid4())
        tok = count_tokens(item["content"])
        conn.execute(
            """
            INSERT INTO memories (id, project_id, category, content, source_platform, pinned, token_count, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)
            """,
            (mid, payload.project_id, item["category"], item["content"], payload.source_platform, tok, now, now),
        )
        created_memories.append(
            {
                "id": mid,
                "project_id": payload.project_id,
                "category": item["category"],
                "content": item["content"],
                "source_platform": payload.source_platform,
                "pinned": False,
                "token_count": tok,
                "created_at": now,
                "updated_at": now,
            }
        )

    conn.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, payload.project_id))
    conn.commit()
    conn.close()

    return {
        "conversation_id": conv_id,
        "extraction_method": extraction_method,
        "memories_created": len(created_memories),
        "memories": created_memories,
        "privacy_warnings": privacy_warnings,
    }


@app.get("/projects/{project_id}/memories")
def get_project_memories(project_id: str):
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM memories WHERE project_id = ? ORDER BY pinned DESC, updated_at DESC",
        (project_id,),
    ).fetchall()
    conn.close()
    return [
        {
            "id": r["id"],
            "project_id": r["project_id"],
            "category": r["category"],
            "content": r["content"],
            "source_platform": r["source_platform"],
            "pinned": bool(r["pinned"]),
            "token_count": r["token_count"],
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }
        for r in rows
    ]


@app.patch("/memories/{memory_id}")
def update_memory(memory_id: str, payload: MemoryUpdate):
    conn = get_conn()
    row = conn.execute("SELECT * FROM memories WHERE id = ?", (memory_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Memory not found")

    new_content = payload.content.strip() if payload.content is not None else row["content"]
    new_category = payload.category if payload.category is not None else row["category"]
    new_pinned = int(payload.pinned) if payload.pinned is not None else row["pinned"]
    new_tokens = count_tokens(new_content)
    now = datetime.now(timezone.utc).isoformat()

    conn.execute(
        "UPDATE memories SET content = ?, category = ?, pinned = ?, token_count = ?, updated_at = ? WHERE id = ?",
        (new_content, new_category, new_pinned, new_tokens, now, memory_id),
    )
    conn.commit()
    conn.close()
    return {
        "id": memory_id,
        "project_id": row["project_id"],
        "category": new_category,
        "content": new_content,
        "source_platform": row["source_platform"],
        "pinned": bool(new_pinned),
        "token_count": new_tokens,
        "created_at": row["created_at"],
        "updated_at": now,
    }


@app.delete("/memories/{memory_id}")
def delete_memory(memory_id: str):
    conn = get_conn()
    cur = conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
    conn.commit()
    conn.close()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Memory not found")
    return {"deleted": True, "id": memory_id}


@app.post("/context/generate")
def generate_context(payload: ContextGenerateRequest):
    t0 = time.perf_counter()
    conn = get_conn()
    proj = conn.execute("SELECT * FROM projects WHERE id = ?", (payload.project_id,)).fetchone()
    if not proj:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found")

    rows = conn.execute("SELECT * FROM memories WHERE project_id = ?", (payload.project_id,)).fetchall()
    memories = [dict(r) for r in rows]

    packet = build_context_packet(
        project_name=proj["name"],
        task=payload.task,
        destination_platform=payload.destination_platform,
        compression_mode=payload.compression_mode,
        all_memories=memories,
    )
    redacted_ctx, privacy_warnings = scan_and_redact(packet["context_text"])
    packet["context_text"] = redacted_ctx
    packet["warnings"].extend(privacy_warnings)

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO analytics_events (
            id, project_id, project_name, destination_platform, compression_mode,
            original_tokens, optimized_tokens, tokens_saved, reduction_pct,
            processing_time_ms, is_expansion, is_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
        """,
        (
            str(uuid.uuid4()),
            proj["id"],
            proj["name"],
            payload.destination_platform,
            payload.compression_mode,
            packet["original_tokens"],
            packet["optimized_tokens"],
            packet["tokens_saved"],
            packet["reduction_pct"],
            elapsed_ms,
            proj["is_demo"],
            now,
        ),
    )
    conn.commit()
    conn.close()

    return {
        **packet,
        "processing_time_ms": elapsed_ms,
        "tokenizer": TOKENIZER_NAME,
    }


@app.post("/context/expand")
def expand_context(payload: ContextExpandRequest):
    t0 = time.perf_counter()
    conn = get_conn()
    proj = conn.execute("SELECT * FROM projects WHERE id = ?", (payload.project_id,)).fetchone()
    if not proj:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found")

    rows = conn.execute("SELECT * FROM memories WHERE project_id = ?", (payload.project_id,)).fetchall()
    exclude = set(payload.included_memory_ids)
    remaining = [dict(r) for r in rows if r["id"] not in exclude]

    ranked = rank_memories_tfidf(payload.follow_up_query, remaining)
    newly_added = []
    added_lines = []
    for m, score in ranked[:4]:
        compressed = compress_text_item(m["content"], payload.compression_mode)
        added_lines.append(f"- [{m['category']}] {compressed}")
        newly_added.append({**m, "relevance_score": score})

    if added_lines:
        expanded_text = (
            payload.existing_context.rstrip()
            + f"\n\n## Expanded Context (Query: {payload.follow_up_query})\n"
            + "\n".join(added_lines)
        )
    else:
        expanded_text = payload.existing_context

    redacted_ctx, privacy_warnings = scan_and_redact(expanded_text)
    cumulative_tokens = count_tokens(redacted_ctx)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)

    if newly_added:
        now = datetime.now(timezone.utc).isoformat()
        added_orig = sum(m["token_count"] for m in newly_added)
        added_opt = count_tokens("\n".join(added_lines))
        saved = max(0, added_orig - added_opt)
        pct = round((saved / added_orig) * 100, 1) if added_orig > 0 else 0.0
        conn.execute(
            """
            INSERT INTO analytics_events (
                id, project_id, project_name, destination_platform, compression_mode,
                original_tokens, optimized_tokens, tokens_saved, reduction_pct,
                processing_time_ms, is_expansion, is_demo, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                proj["id"],
                proj["name"],
                payload.destination_platform,
                payload.compression_mode,
                added_orig,
                added_opt,
                saved,
                pct,
                elapsed_ms,
                proj["is_demo"],
                now,
            ),
        )
        conn.commit()
    conn.close()

    return {
        "context_text": redacted_ctx,
        "newly_added_memories": newly_added,
        "cumulative_tokens": cumulative_tokens,
        "processing_time_ms": elapsed_ms,
        "warnings": privacy_warnings,
        "tokenizer": TOKENIZER_NAME,
    }


@app.get("/analytics")
def get_analytics(price_per_million: float = 3.0):
    conn = get_conn()
    events = conn.execute("SELECT * FROM analytics_events ORDER BY created_at DESC").fetchall()
    conn.close()

    total_orig = sum(e["original_tokens"] for e in events)
    total_opt = sum(e["optimized_tokens"] for e in events)
    total_saved = sum(e["tokens_saved"] for e in events)
    avg_reduction = round((total_saved / total_orig) * 100, 1) if total_orig > 0 else 0.0
    expansions = sum(1 for e in events if e["is_expansion"])
    avg_ms = round(sum(e["processing_time_ms"] for e in events) / len(events), 2) if events else 0.0
    est_cost_saved = round((total_saved / 1_000_000) * price_per_million, 4)

    by_platform = {}
    by_mode = {}
    by_project = {}
    by_day = {}

    for e in events:
        plat = e["destination_platform"]
        by_platform[plat] = by_platform.get(plat, 0) + e["tokens_saved"]

        mode = e["compression_mode"]
        by_mode[mode] = by_mode.get(mode, 0) + 1

        proj = e["project_name"]
        by_project[proj] = by_project.get(proj, 0) + e["tokens_saved"]

        day = e["created_at"][:10]
        if day not in by_day:
            by_day[day] = {"date": day, "original_tokens": 0, "optimized_tokens": 0, "tokens_saved": 0}
        by_day[day]["original_tokens"] += e["original_tokens"]
        by_day[day]["optimized_tokens"] += e["optimized_tokens"]
        by_day[day]["tokens_saved"] += e["tokens_saved"]

    return {
        "summary": {
            "total_transfers": len(events),
            "total_original_tokens": total_orig,
            "total_optimized_tokens": total_opt,
            "total_tokens_saved": total_saved,
            "avg_reduction_pct": avg_reduction,
            "expansion_count": expansions,
            "avg_processing_time_ms": avg_ms,
            "estimated_gross_api_savings_usd": est_cost_saved,
            "price_per_million_usd": price_per_million,
            "tokenizer": TOKENIZER_NAME,
        },
        "platform_savings": [{"platform": k, "tokens_saved": v} for k, v in by_platform.items()],
        "mode_distribution": [{"mode": k, "count": v} for k, v in by_mode.items()],
        "project_savings": [{"project": k, "tokens_saved": v} for k, v in by_project.items()],
        "daily_series": sorted(by_day.values(), key=lambda x: x["date"]),
        "recent_events": [
            {
                "id": e["id"],
                "project_name": e["project_name"],
                "destination_platform": e["destination_platform"],
                "compression_mode": e["compression_mode"],
                "original_tokens": e["original_tokens"],
                "optimized_tokens": e["optimized_tokens"],
                "tokens_saved": e["tokens_saved"],
                "reduction_pct": e["reduction_pct"],
                "is_expansion": bool(e["is_expansion"]),
                "is_demo": bool(e["is_demo"]),
                "created_at": e["created_at"],
            }
            for e in events[:15]
        ],
    }
