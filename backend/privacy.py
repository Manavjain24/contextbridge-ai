import re
from typing import List, Tuple

SENSITIVE_PATTERNS = [
    ("OpenAI/API Key", re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b")),
    ("Google/Gemini API Key", re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b")),
    ("Bearer Token", re.compile(r"Bearer\s+[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE)),
    ("AWS Access Key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("Password/Secret Assignment", re.compile(r"(?i)(password|passwd|secret|api_key|token)\s*[:=]\s*['\"]?([^\s'\"]{6,})['\"]?")),
]


def scan_and_redact(text: str) -> Tuple[str, List[str]]:
    """Detect common secrets and redact them before storage or transfer."""
    warnings: List[str] = []
    redacted = text

    for label, pattern in SENSITIVE_PATTERNS:
        matches = pattern.findall(redacted)
        if matches:
            warnings.append(f"Redacted {len(matches)} potential {label}(s)")
            if label == "Password/Secret Assignment":
                redacted = pattern.sub(r"\1=[REDACTED]", redacted)
            elif label == "Bearer Token":
                redacted = pattern.sub("Bearer [REDACTED]", redacted)
            else:
                redacted = pattern.sub("[REDACTED_SECRET]", redacted)

    return redacted, warnings
