"""Configuration, read from the repo's .env (git-ignored) and the environment."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

# US$ per million tokens (input, output), for the cost log. Unknown models log tokens only.
PRICES: dict[str, tuple[float, float]] = {
    "claude-haiku-5-5": (0.10, 0.50),
    "claude-sonnet-5-5": (2.00, 10.00),
    "claude-opus-5-5": (4.00, 20.00),
}


@dataclass
class Settings:
    provider: str  # "anthropic" | "deepseek" | "offline"
    base_url: str | None
    api_key: str | None
    board_model: str
    card_model: str
    whisper_model: str
    port: int
    # Extra request fields per call type; only sent to providers that accept them.
    board_extra: dict = field(default_factory=dict)
    card_extra: dict = field(default_factory=dict)
    card_fallbacks: bool = False


def load() -> Settings:
    provider = os.getenv("RB_PROVIDER", "anthropic").strip().lower()
    whisper = os.getenv("WHISPER_MODEL", "small.en")
    port = int(os.getenv("RB_PORT", "8790"))

    if provider == "deepseek":
        # DeepSeek's Anthropic-compatible endpoint: same SDK, same code path. Handy for testing.
        board = os.getenv("BOARD_MODEL_DEEPSEEK", "deepseek-flash")
        return Settings(
            provider="deepseek",
            base_url="https://api.deepseek.com/anthropic",
            api_key=os.getenv("DEEPSEEK_API_KEY"),
            board_model=board,
            card_model=os.getenv("CARD_MODEL_DEEPSEEK", board),
            whisper_model=whisper,
            port=port,
        )
    if provider == "offline":
        return Settings("offline", None, None, "offline", "offline", whisper, port)

    # Claude. The base URL is explicit on purpose: an ANTHROPIC_BASE_URL left in the environment
    # by other tools must not silently redirect the board's traffic.
    return Settings(
        provider="anthropic",
        base_url=os.getenv("RB_ANTHROPIC_BASE_URL", "https://api.anthropic.com"),
        api_key=os.getenv("ANTHROPIC_API_KEY") or None,  # None: the SDK falls back to `ant auth login`
        board_model=os.getenv("BOARD_MODEL", "claude-haiku-5-5"),
        card_model=os.getenv("CARD_MODEL", "claude-sonnet-5-5"),
        whisper_model=whisper,
        port=port,
        # Board operations are short and latency-bound: no thinking, low effort.
        board_extra={"thinking": {"type": "disabled"}, "output_config": {"effort": "low"}},
        card_extra={"output_config": {"effort": "medium"}},
        card_fallbacks=True,
    )
