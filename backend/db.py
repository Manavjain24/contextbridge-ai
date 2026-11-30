import sqlite3
import os
import uuid
from datetime import datetime, timedelta, timezone

DB_PATH = os.path.join(os.path.dirname(__file__), "contextbridge.db")


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            is_demo INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS conversations (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            source_platform TEXT NOT NULL,
            raw_text TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS memories (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            category TEXT NOT NULL,
            content TEXT NOT NULL,
            source_platform TEXT NOT NULL,
            pinned INTEGER DEFAULT 0,
            token_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS analytics_events (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            project_name TEXT NOT NULL,
            destination_platform TEXT NOT NULL,
            compression_mode TEXT NOT NULL,
            original_tokens INTEGER NOT NULL,
            optimized_tokens INTEGER NOT NULL,
            tokens_saved INTEGER NOT NULL,
            reduction_pct REAL NOT NULL,
            processing_time_ms REAL NOT NULL,
            is_expansion INTEGER DEFAULT 0,
            is_demo INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
        """
    )
    conn.commit()
    seed_demo_data(conn)
    conn.close()


def seed_demo_data(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    existing = cur.execute("SELECT id FROM projects WHERE is_demo = 1").fetchone()
    if existing:
        return

    now = datetime.now(timezone.utc)
    project_id = "demo-healthcare-platform"
    cur.execute(
        """
        INSERT INTO projects (id, name, description, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
        """,
        (
            project_id,
            "AI-Powered Healthcare Platform",
            "Sample demo project: HIPAA-compliant triage & patient intake assistant across ChatGPT, Claude, and Gemini.",
            (now - timedelta(days=3)).isoformat(),
            now.isoformat(),
        ),
    )

    demo_memories = [
        ("Project goals", "Build an AI-powered patient triage and clinical intake platform that reduces nurse intake time by 40%.", "ChatGPT", 1, 22),
        ("Project goals", "Support real-time symptom summarization and structured EHR export via FHIR R4.", "Claude", 0, 17),
        ("Requirements", "Must be HIPAA-compliant with end-to-end encryption at rest (AES-256) and in transit (TLS 1.3).", "ChatGPT", 1, 23),
        ("Requirements", "Audit logging required for every PHI access event with immutable timestamps and user IDs.", "Claude", 1, 18),
        ("Requirements", "Response latency for triage suggestions must stay under 1.8 seconds at p95.", "Gemini", 0, 16),
        ("Technical decisions", "Use PostgreSQL 16 with pgvector for clinical guideline retrieval and structured patient records.", "ChatGPT", 1, 17),
        ("Technical decisions", "Adopt OAuth 2.0 + OIDC with SMART on FHIR for clinician single sign-on.", "Claude", 0, 18),
        ("Technical decisions", "Deploy backend services on AWS ECS Fargate in us-east-1 with private VPC subnets.", "Gemini", 0, 19),
        ("Technology stack", "Frontend: Next.js 15, TypeScript, Tailwind CSS. Backend: Python FastAPI, Pydantic v2.", "ChatGPT", 1, 18),
        ("Technology stack", "AI orchestration: Gemini 2.5 Flash for fast intake summarization, Claude 3.5 Sonnet for clinical note drafting.", "Claude", 0, 22),
        ("User preferences", "Prefer concise, type-safe APIs with explicit error codes and zero silent fallbacks.", "Gemini", 0, 16),
        ("Pending tasks", "Implement FHIR R4 Observation and Condition resource mappers in backend/services/fhir.py.", "Claude", 0, 18),
        ("Pending tasks", "Add role-based access control (RBAC) middleware for Nurse, Physician, and Admin roles.", "ChatGPT", 0, 18),
        ("Important facts", "Pilot clinic has 12,000 active patients and averages 340 daily intake sessions.", "Gemini", 0, 16),
        ("Known issues", "Safari 17 WebSocket reconnection drops after 60s idle; needs heartbeat ping every 25s.", "ChatGPT", 0, 19),
    ]

    for idx, (cat, content, src, pinned, tok) in enumerate(demo_memories):
        ts = (now - timedelta(hours=48 - idx * 2)).isoformat()
        cur.execute(
            """
            INSERT INTO memories (id, project_id, category, content, source_platform, pinned, token_count, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), project_id, cat, content, src, pinned, tok, ts, ts),
        )

    demo_events = [
        ("Claude", "Balanced", 1420, 410, 1010, 71.1, 14.2, 0, 2),
        ("Gemini", "Aggressive", 1680, 245, 1435, 85.4, 11.8, 0, 1),
        ("ChatGPT", "High Fidelity", 1150, 740, 410, 35.7, 9.5, 0, 0),
    ]
    for dest, mode, orig, opt, saved, pct, ms, exp, days_ago in demo_events:
        ts = (now - timedelta(days=days_ago, hours=3)).isoformat()
        cur.execute(
            """
            INSERT INTO analytics_events (
                id, project_id, project_name, destination_platform, compression_mode,
                original_tokens, optimized_tokens, tokens_saved, reduction_pct,
                processing_time_ms, is_expansion, is_demo, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (
                str(uuid.uuid4()),
                project_id,
                "AI-Powered Healthcare Platform",
                dest,
                mode,
                orig,
                opt,
                saved,
                pct,
                ms,
                exp,
                ts,
            ),
        )

    conn.commit()
