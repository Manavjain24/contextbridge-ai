import tiktoken

try:
    _ENCODING = tiktoken.get_encoding("cl100k_base")
    TOKENIZER_NAME = "tiktoken (cl100k_base estimate)"
except Exception:
    _ENCODING = None
    TOKENIZER_NAME = "whitespace/char estimate"


def count_tokens(text: str) -> int:
    if not text:
        return 0
    if _ENCODING is not None:
        return len(_ENCODING.encode(text))
    return max(1, len(text) // 4)
