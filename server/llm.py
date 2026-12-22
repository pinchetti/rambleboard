"""Model calls: board operations (streamed, line by line) and free-form HTML cards."""

from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import AsyncIterator

from anthropic import AsyncAnthropic

from prompts import BOARD_SYSTEM, CARD_SYSTEM, PARTNER_SYSTEM, STYLE_SYSTEM
from settings import PRICES, ROOT, Settings

LOG_DIR = ROOT / "server" / "logs"


class ModelError(Exception):
    pass


class Model:
    def __init__(self, s: Settings):
        self.s = s
        self.client = None if s.provider == "offline" else AsyncAnthropic(api_key=s.api_key, base_url=s.base_url)
        self.started = time.time()
        self.totals = {"calls": 0, "input": 0, "output": 0, "cache_read": 0, "cost": 0.0}
        LOG_DIR.mkdir(parents=True, exist_ok=True)

    # ── usage ────────────────────────────────────────────────────────

    def _log(self, kind: str, model: str, usage, ms: float, stop: str | None) -> None:
        inp = getattr(usage, "input_tokens", 0) or 0
        out = getattr(usage, "output_tokens", 0) or 0
        cache_read = getattr(usage, "cache_read_input_tokens", 0) or 0
        cache_write = getattr(usage, "cache_creation_input_tokens", 0) or 0
        price = PRICES.get(model)
        cost = 0.0
        if price:
            # Cache reads bill at a tenth of input; writes at 1.25x (5-minute cache).
            cost = (inp * price[0] + cache_read * price[0] * 0.1 + cache_write * price[0] * 1.25 + out * price[1]) / 1e6
        self.totals["calls"] += 1
        self.totals["input"] += inp + cache_read + cache_write
        self.totals["output"] += out
        self.totals["cache_read"] += cache_read
        self.totals["cost"] += cost
        rec = {"t": round(time.time(), 1), "kind": kind, "model": model, "in": inp, "cache_read": cache_read,
               "cache_write": cache_write, "out": out, "ms": round(ms), "stop": stop, "usd": round(cost, 6)}
        with (LOG_DIR / "usage.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec) + "\n")

    def usage(self) -> dict:
        hours = max(1e-6, (time.time() - self.started) / 3600)
        priced = self.s.board_model in PRICES
        return {**self.totals, "cost": round(self.totals["cost"], 5), "hours": round(hours, 3),
                "cost_per_hour": round(self.totals["cost"] / hours, 4) if priced else None,
                "provider": self.s.provider, "board_model": self.s.board_model}

    # ── board operations ─────────────────────────────────────────────

    async def board_ops(self, user_msg: str, mode: str, speech: str, shapes: list[str]) -> AsyncIterator[str]:
        if self.client is None:
            for line in offline_ops(mode, speech, shapes):
                yield line + "\n"
            return
        t0 = time.perf_counter()
        async with self.client.messages.stream(
            model=self.s.board_model,
            max_tokens=1500,
            system=[{"type": "text", "text": BOARD_SYSTEM, "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": user_msg}],
            **self.s.board_extra,
        ) as stream:
            async for text in stream.text_stream:
                yield text
            final = await stream.get_final_message()
        self._log("board", self.s.board_model, final.usage, (time.perf_counter() - t0) * 1000, final.stop_reason)
        if final.stop_reason == "refusal":
            raise ModelError("the model declined this request")

    # ── the thinking partner (slice 12) ──────────────────────────────

    async def partner_ops(self, user_msg: str, trigger: str) -> AsyncIterator[str]:
        """The partner's ops, streamed. No tools: its only outputs are op lines (and, through
        `card`, a request for a sandboxed card)."""
        if self.client is None:
            return
        t0 = time.perf_counter()
        async with self.client.messages.stream(
            model=self.s.partner_model,
            max_tokens=4000 if trigger == "directed" else 400,
            system=[{"type": "text", "text": PARTNER_SYSTEM, "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": user_msg}],
            **self.s.partner_extra,
        ) as stream:
            async for text in stream.text_stream:
                yield text
            final = await stream.get_final_message()
        self._log("partner", self.s.partner_model, final.usage, (time.perf_counter() - t0) * 1000, final.stop_reason)
        if final.stop_reason == "refusal":
            raise ModelError("the model declined this request")

    # ── cards ────────────────────────────────────────────────────────

    async def card(self, prompt: str, style: str = "") -> str:
        if self.client is None:
            return offline_card(prompt)
        ask = f"Make this: {prompt}"
        if style:
            ask += f"\n\nMatch the board's style:\n{style}"
        t0 = time.perf_counter()
        kwargs = dict(
            model=self.s.card_model,
            max_tokens=32000,  # an animation has used 15,900, thinking included
            system=CARD_SYSTEM,
            messages=[{"role": "user", "content": ask}],
            **self.s.card_extra,
        )
        if self.s.card_fallbacks:
            # If the model declines (a safety false positive), the API retries on a fallback model.
            async with self.client.beta.messages.stream(
                betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs
            ) as stream:
                final = await stream.get_final_message()
        else:
            async with self.client.messages.stream(**kwargs) as stream:
                final = await stream.get_final_message()
        self._log("card", self.s.card_model, final.usage, (time.perf_counter() - t0) * 1000, final.stop_reason)
        if final.stop_reason == "refusal":
            raise ModelError("the model declined to make this card")
        if final.stop_reason == "max_tokens":
            raise ModelError("it ran too long and was cut off")
        text = "".join(getattr(b, "text", "") for b in final.content if getattr(b, "type", "") == "text")
        return extract_html(text)


    # ── styles ───────────────────────────────────────────────────────

    async def style(self, guide: str, name: str = "") -> dict:
        if self.client is None:
            return offline_style(guide, name)
        t0 = time.perf_counter()
        ask = f"Name: {name}\n\n" if name else ""
        async with self.client.messages.stream(
            model=self.s.board_model,
            max_tokens=1500,
            system=STYLE_SYSTEM,
            messages=[{"role": "user", "content": f"{ask}STYLE GUIDE\n{guide}"}],
            **self.s.board_extra,
        ) as stream:
            final = await stream.get_final_message()
        self._log("style", self.s.board_model, final.usage, (time.perf_counter() - t0) * 1000, final.stop_reason)
        if final.stop_reason == "refusal":
            raise ModelError("the model declined this request")
        text = "".join(getattr(b, "text", "") for b in final.content if getattr(b, "type", "") == "text")
        return extract_json(text, name)


def extract_json(text: str, name: str = "") -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ModelError("the model did not return a style")
    try:
        out = json.loads(m.group(0))
    except json.JSONDecodeError as e:
        raise ModelError(f"the model's style was not valid JSON: {e}") from e
    if not isinstance(out, dict):
        raise ModelError("the model did not return a style")
    if name:
        out["name"] = name
    return out


def extract_html(text: str) -> str:
    t = text.strip()
    m = re.search(r"```(?:html)?\s*(.*?)```", t, re.S | re.I)
    if m:
        t = m.group(1).strip()
    start = re.search(r"<!doctype html|<html", t, re.I)
    if not start:
        raise ModelError("the model did not return an HTML document")
    t = t[start.start():]
    end = t.lower().rfind("</html>")
    return t[: end + 7] if end >= 0 else t


# ── offline fallback: keeps the board usable with no model at all ───

def offline_ops(mode: str, speech: str, shapes: list[str]) -> list[str]:
    speech = speech.strip()
    if not speech:
        return []
    if mode == "shapes":
        words = re.findall(r"[A-Za-z][A-Za-z'-]+", speech)
        label = " ".join(words[-2:]).capitalize() if words else ""
        return [f'label {sid} "{label}"' for sid in shapes[:1]] if label else []
    if mode in ("room", "presenter"):
        out = []
        for sentence in re.split(r"(?<=[.!?])\s+", speech):
            words = sentence.strip(" .!?").split()
            if len(words) >= 3:
                text = " ".join(words[:8]).replace('"', "'")
                out.append(f'add "{text[0].upper() + text[1:]}"')
        return out
    return []


def offline_card(prompt: str) -> str:
    safe = re.sub(r"[<>&\"]", "", prompt)[:120]
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
body{{margin:0;height:100vh;display:grid;place-items:center;background:#f5f0e6;color:#1f2a2e;font:18px 'Segoe Print',cursive;text-align:center}}
</style></head><body><div><p>No model connected.</p><p style="color:#1f5c45">{safe}</p></div></body></html>"""


HEX = re.compile(r"#[0-9a-fA-F]{6}\b")


def offline_style(guide: str, name: str = "") -> dict:
    """No model: take the guide's colours by lightness. Rough, but the board changes."""
    seen: list[str] = []
    for h in HEX.findall(guide):
        if h.lower() not in seen:
            seen.append(h.lower())

    def lum(h: str) -> float:
        r, g, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b

    def sat(h: str) -> float:
        r, g, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
        return max(r, g, b) - min(r, g, b)

    colors: dict = {}
    if seen:
        light = sorted(seen, key=lum, reverse=True)
        dark = sorted(seen, key=lum)
        colors = {"paper": light[0], "ink": dark[0]}
        if len(light) > 1:
            colors["card"] = light[1] if lum(light[1]) > 0.85 else "#ffffff"
        vivid = sorted((h for h in seen if 0.15 < lum(h) < 0.75), key=sat, reverse=True)
        if vivid:
            colors["accent"] = vivid[0]
        mids = [h for h in dark if 0.03 < lum(h) < 0.4 and h != colors["ink"]]
        if mids:
            colors["heading"] = mids[0]
    return {"name": name or "Imported style", "colors": colors, "fonts": {}, "voice": ""}
