import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from llm import ModelError, extract_html, extract_json, offline_ops, offline_style  # noqa: E402
from prompts import board_user_message  # noqa: E402
from stt import SR, Segmenter, clean  # noqa: E402

rng = np.random.default_rng(1)


def noise(seconds, level=0.002):
    return (rng.normal(0, level, int(SR * seconds)) * 32768).astype(np.int16)


def tone(seconds, level=0.2, hz=220):
    t = np.arange(int(SR * seconds)) / SR
    return (np.sin(2 * np.pi * hz * t) * level * 32768).astype(np.int16)


def feed_all(seg, pcm, chunk=1600):
    out = []
    for i in range(0, len(pcm), chunk):
        out += seg.feed(pcm[i:i + chunk])
    return out


def test_splits_at_pauses():
    pcm = np.concatenate([noise(1.0), tone(1.5), noise(1.2), tone(2.0), noise(1.2)])
    phrases = feed_all(Segmenter(), pcm)
    assert len(phrases) == 2
    # Starts include the 300 ms pre-roll; ends include the trailing pause.
    assert phrases[0].start == pytest.approx(0.7, abs=0.1)
    assert phrases[1].start == pytest.approx(3.4, abs=0.1)
    assert phrases[1].end - phrases[1].start == pytest.approx(3.1, abs=0.2)


def test_ignores_short_clicks_and_steady_noise():
    pcm = np.concatenate([noise(1.0), tone(0.1), noise(2.0), noise(3.0, level=0.01)])
    assert feed_all(Segmenter(), pcm) == []


def test_caps_long_phrases():
    phrases = feed_all(Segmenter(), np.concatenate([noise(0.5), tone(30.0)]))
    assert len(phrases) >= 2
    assert all(p.end - p.start <= 12.1 for p in phrases)


def test_push_to_talk_keeps_preroll_and_quiet():
    seg = Segmenter()
    seg.manual = True
    feed_all(seg, noise(1.0))
    seg.begin()
    feed_all(seg, np.concatenate([tone(0.5), noise(2.0), tone(0.5)]))  # a long pause stays in
    p = seg.end()
    assert p is not None
    assert p.end - p.start == pytest.approx(3.3, abs=0.1)


def test_clean_drops_whisper_hallucinations():
    assert clean(" Thank you. ") == ""
    assert clean("Chasing   invoices") == "Chasing invoices"


def test_extract_html():
    assert extract_html("```html\n<!doctype html><html><body>x</body></html>\n```") == "<!doctype html><html><body>x</body></html>"
    assert extract_html("Sure!\n<html><b>y</b></html> trailing").endswith("</html>")
    with pytest.raises(ModelError):
        extract_html("no html here")


def test_offline_ops_never_removes():
    lines = offline_ops("room", "I get too many newsletters every single day. Ok.", [])
    assert lines == ['add "I get too many newsletters every single day"']
    assert offline_ops("shapes", "and then add users over here", ["S3"]) == ['label S3 "Over here"']


def test_user_message_layout():
    m = board_user_message("shapes", "#1 [Email] A", "", "users here", shapes_text="S1 box")
    assert m.index("MODE: shapes") < m.index("CURRENT BOARD") < m.index("SHAPES TO LABEL") < m.index("NEW SPEECH")


def test_voice_goes_into_the_board_message():
    msg = board_user_message("room", "", "", "hello", voice="Plain words, no jargon.")
    assert "BRAND VOICE" in msg and "Plain words, no jargon." in msg
    assert "BRAND VOICE" not in board_user_message("room", "", "", "hello")


def test_style_json_is_found_and_named():
    out = extract_json('Here you go: {"name": "X", "colors": {"paper": "#ffffff"}} done', "Clinic")
    assert out["name"] == "Clinic" and out["colors"]["paper"] == "#ffffff"
    with pytest.raises(ModelError):
        extract_json("no json here")


def test_offline_style_reads_colours_by_lightness():
    guide = "Paper #f2efe9, ink #1c2622, pine #1f3a33, coral #cf4329, white #ffffff"
    out = offline_style(guide, "Clinic")
    assert out["name"] == "Clinic"
    assert out["colors"]["paper"] == "#ffffff" and out["colors"]["ink"] == "#1c2622"
    assert out["colors"]["accent"] == "#cf4329"
