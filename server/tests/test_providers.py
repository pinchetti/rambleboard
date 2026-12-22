"""Model providers: the local Ollama service (DeepSeek through Ollama) alongside Claude and DeepSeek."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import settings as cfg  # noqa: E402
from llm import Model  # noqa: E402

OLLAMA_MODEL = "deepseek-v4.1-flash:1214-cloud"


def ollama(monkeypatch, **env):
    monkeypatch.setenv("RB_PROVIDER", "ollama")
    for k in ("OLLAMA_MODEL", "OLLAMA_URL", "OLLAMA_CARD_MODEL", "OLLAMA_PARTNER_MODEL", "RB_PARTNER"):
        monkeypatch.delenv(k, raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    return cfg.load()


def test_ollama_uses_the_local_service_and_deepseek_flash_for_everything(monkeypatch):
    s = ollama(monkeypatch)
    assert s.provider == "ollama"
    assert s.base_url == "http://127.0.0.1:11434", "Ollama's Anthropic-compatible API, on this computer"
    assert (s.board_model, s.card_model, s.partner_model) == (OLLAMA_MODEL,) * 3
    assert s.partner_on


def test_ollama_models_and_address_can_be_changed(monkeypatch):
    s = ollama(monkeypatch, OLLAMA_MODEL="glm-5.3:cloud", OLLAMA_PARTNER_MODEL="deepseek-v4-pro:cloud", OLLAMA_URL="http://127.0.0.1:11500")
    assert s.board_model == "glm-5.3:cloud"
    assert s.card_model == "glm-5.3:cloud"
    assert s.partner_model == "deepseek-v4-pro:cloud"
    assert s.base_url == "http://127.0.0.1:11500"


def test_ollama_switches_thinking_off_for_board_and_partner_lines(monkeypatch):
    s = ollama(monkeypatch)
    assert s.board_extra == {"thinking": {"type": "disabled"}}, "board ops are latency-bound"
    assert s.partner_extra == {"thinking": {"type": "disabled"}}


def test_ollama_never_receives_the_deepseek_or_anthropic_key(monkeypatch):
    s = ollama(monkeypatch, DEEPSEEK_API_KEY="sk-deepseek-test", ANTHROPIC_API_KEY="sk-ant-test")
    assert s.api_key not in ("sk-deepseek-test", "sk-ant-test"), "a key for another service must not go to Ollama"
    m = Model(s)
    assert str(m.client.base_url).startswith("http://127.0.0.1:11434")


def test_claude_is_still_the_default(monkeypatch):
    monkeypatch.delenv("RB_PROVIDER", raising=False)
    assert cfg.load().provider == "anthropic"
