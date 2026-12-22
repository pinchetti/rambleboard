"""The thinking partner (slice 12): settings, prompt, request checks and the model call boundary."""

import asyncio
import hashlib
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import settings as cfg  # noqa: E402
from llm import Model  # noqa: E402
from prompts import BOARD_SYSTEM, PARTNER_SYSTEM, check_partner, partner_user_message  # noqa: E402


# ── a stand-in for the Anthropic client: records what it was asked, streams a fixed reply ──

class FakeStream:
    def __init__(self, reply: str):
        self.reply = reply

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    @property
    async def text_stream(self):
        for line in self.reply.splitlines(keepends=True):
            yield line

    async def get_final_message(self):
        return SimpleNamespace(usage=SimpleNamespace(input_tokens=10, output_tokens=5), stop_reason="end_turn", content=[])


class FakeClient:
    def __init__(self, reply: str):
        self.calls: list[dict] = []
        self.reply = reply
        self.messages = SimpleNamespace(stream=self._stream)

    def _stream(self, **kw):
        self.calls.append(kw)
        return FakeStream(self.reply)


def model_with(reply: str, monkeypatch, **env) -> tuple[Model, FakeClient]:
    monkeypatch.setenv("RB_PROVIDER", "anthropic")
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    m = Model(cfg.load())
    fake = FakeClient(reply)
    m.client = fake
    return m, fake


async def collect(gen) -> str:
    return "".join([c async for c in gen])


# ── settings ──

def test_partner_model_defaults_to_sonnet_and_is_configurable(monkeypatch):
    monkeypatch.setenv("RB_PROVIDER", "anthropic")
    monkeypatch.delenv("PARTNER_MODEL", raising=False)
    monkeypatch.delenv("RB_PARTNER", raising=False)
    s = cfg.load()
    assert s.partner_model == "claude-sonnet-5-5", "REQ-002: partner defaults to Sonnet"
    assert s.board_model == "claude-haiku-5-5", "REQ-001: scribe stays on Haiku"
    assert s.partner_on
    monkeypatch.setenv("PARTNER_MODEL", "claude-opus-5-5")
    assert cfg.load().partner_model == "claude-opus-5-5"


def test_partner_can_be_switched_off(monkeypatch):
    monkeypatch.setenv("RB_PROVIDER", "anthropic")
    monkeypatch.setenv("RB_PARTNER", "off")
    assert cfg.load().partner_on is False, "REQ-021"
    monkeypatch.setenv("RB_PROVIDER", "offline")
    monkeypatch.delenv("RB_PARTNER")
    assert cfg.load().partner_on is False, "offline has no partner: directed goes to the scribe"


# ── the scribe changes only on purpose (REQ-001) ──
# Changed deliberately in slice 14 (docs/graph.spec.md REQ-013): relations, memberships, the graph template.

def test_scribe_prompt_is_unchanged():
    assert hashlib.sha256(BOARD_SYSTEM.encode()).hexdigest() == "517264a2b526b8a98c02594cea96535d686caf49ebf5cc583b281c531e425baa", \
        "REQ-001: the scribe's system prompt must not change (the clinic depends on it)"


def test_scribe_call_still_uses_the_board_model_and_1500_tokens(monkeypatch):
    m, fake = model_with('add "x" in "Y"\n', monkeypatch)
    out = asyncio.run(collect(m.board_ops("msg", "room", "x", [])))
    assert out == 'add "x" in "Y"\n'
    kw = fake.calls[0]
    assert kw["model"] == "claude-haiku-5-5" and kw["max_tokens"] == 1500
    assert "tools" not in kw


# ── the partner call (REQ-002, REQ-020, REQ-022) ──

def test_partner_call_uses_partner_model_no_tools_and_streams(monkeypatch):
    m, fake = model_with('slide "Themes"\ninsight "A" in "T"\n', monkeypatch)
    out = asyncio.run(collect(m.partner_ops("msg", "directed")))
    assert out == 'slide "Themes"\ninsight "A" in "T"\n'
    kw = fake.calls[0]
    assert kw["model"] == "claude-sonnet-5-5"
    assert kw["max_tokens"] >= 4000, "REQ-002: enough room for analysis"
    assert "tools" not in kw, "REQ-020: the partner gets no tools"
    assert kw["system"][0]["text"] == PARTNER_SYSTEM
    assert m.totals["calls"] == 1, "REQ-022: partner usage is counted"


def test_partner_usage_is_logged_as_partner(monkeypatch, tmp_path):
    import llm
    monkeypatch.setattr(llm, "LOG_DIR", tmp_path)
    m, _ = model_with("", monkeypatch)
    asyncio.run(collect(m.partner_ops("msg", "pause")))
    assert '"kind": "partner"' in (tmp_path / "usage.jsonl").read_text()


# ── prompt and request ──

def test_partner_prompt_teaches_the_new_verbs_and_keeps_the_rules():
    for verb in ("slide ", "copy ", "rename category", "insight ", "lens ", "suggest ", "card "):
        assert verb in PARTNER_SYSTEM, f"partner prompt should teach `{verb.strip()}`"
    assert "Never remove" in PARTNER_SYSTEM
    assert "P1#3" in PARTNER_SYSTEM, "the prompt explains qualified refs"


def test_partner_message_carries_deck_conversation_and_instruction():
    m = partner_user_message("directed", "Slide 1 (P1): Ideas", "we talked", "compare slide 1", "Plain words.")
    assert m.index("TRIGGER: directed") < m.index("DECK") < m.index("CONVERSATION SO FAR") < m.index("INSTRUCTION FROM THE HOST")
    assert "Slide 1 (P1): Ideas" in m and "compare slide 1" in m and "Plain words." in m
    p = partner_user_message("pause", "deck", "speech", None)
    assert "INSTRUCTION" not in p
    assert "at most one suggest" in p.lower()


def test_check_partner_request():
    assert check_partner("directed", "compare") is None
    assert check_partner("pause", None) is None
    assert check_partner("directed", "  ") is not None
    assert check_partner("sideways", "x") is not None


def test_offline_partner_says_nothing(monkeypatch):
    monkeypatch.setenv("RB_PROVIDER", "offline")
    m = Model(cfg.load())
    assert asyncio.run(collect(m.partner_ops("msg", "directed"))) == ""


# ── cards (docs/arrange.spec.md REQ-056) ──

def test_card_cut_off_is_an_error_not_half_a_page(monkeypatch):
    import llm

    m, _ = model_with("", monkeypatch)

    class Cut:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get_final_message(self):
            return SimpleNamespace(usage=None, stop_reason="max_tokens", content=[])

    m.client = SimpleNamespace(messages=SimpleNamespace(stream=lambda **k: Cut()),
                               beta=SimpleNamespace(messages=SimpleNamespace(stream=lambda **k: Cut())))
    monkeypatch.setattr(m, "_log", lambda *a: None)
    with pytest.raises(llm.ModelError, match="cut off"):
        asyncio.run(m.card("money down a pyramid"))


def test_partner_offers_choices_as_answers_and_animations_as_cards():
    assert 'suggest "question" "answer 1" "answer 2"' in PARTNER_SYSTEM
    assert "is ONE card line and nothing else" in PARTNER_SYSTEM
