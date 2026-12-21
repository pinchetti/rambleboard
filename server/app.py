"""Rambleboard's local service: speech-to-text over a WebSocket, model calls over HTTP, and the
built app. Binds to 127.0.0.1 only; the API key never reaches the browser.

Run:  server/.venv/Scripts/python server/app.py
"""

from __future__ import annotations

import asyncio
import json
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
import uvicorn  # noqa: E402
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel  # noqa: E402

import settings as cfg  # noqa: E402
from llm import Model, ModelError  # noqa: E402
from prompts import board_user_message, check_partner, partner_user_message  # noqa: E402
from stt import Segmenter, Transcriber  # noqa: E402

S = cfg.load()
model = Model(S)
app = FastAPI(title="Rambleboard")
CARDS = cfg.ROOT / "cards"
DIST = cfg.ROOT / "app" / "dist"

# One worker thread for Whisper: CPU-bound, and the model isn't meant for parallel calls.
stt_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="whisper")
stt_state: dict = {"ready": False, "error": None, "model": S.whisper_model, "transcriber": None}


def _load_stt() -> None:
    try:
        stt_state["transcriber"] = Transcriber(S.whisper_model)
        stt_state["ready"] = True
    except Exception as e:  # reported by /api/health; the board still works by typing
        stt_state["error"] = f"{type(e).__name__}: {e}"


threading.Thread(target=_load_stt, daemon=True).start()


# ── health + usage ───────────────────────────────────────────────────

@app.get("/api/health")
def health() -> dict:
    return {
        "ok": True,
        "stt": {"ready": stt_state["ready"], "model": stt_state["model"], "error": stt_state["error"]},
        "model": {"provider": S.provider, "board": S.board_model, "card": S.card_model,
                  "partner": S.partner_model if S.partner_on else None},
    }


@app.get("/api/usage")
def usage() -> dict:
    return model.usage()


# ── board operations ─────────────────────────────────────────────────

class OpsRequest(BaseModel):
    mode: str  # room | presenter | directed | shapes
    board: str = ""
    earlier: str = ""
    speech: str = ""
    instruction: str | None = None
    shapes: str | None = None
    shape_ids: list[str] = []
    voice: str = ""


@app.post("/api/ops")
async def ops(req: OpsRequest):
    if req.mode not in {"room", "presenter", "directed", "shapes"}:
        raise HTTPException(400, "unknown mode")
    msg = board_user_message(req.mode, req.board, req.earlier, req.speech, req.instruction, req.shapes, req.voice[:800])

    async def gen():
        try:
            async for chunk in model.board_ops(msg, req.mode, req.speech, req.shape_ids):
                yield chunk
        except ModelError as e:
            yield f"\n# error: {e}\n"
        except Exception as e:  # network, auth, rate limit: tell the client in-band
            yield f"\n# error: {type(e).__name__}: {str(e)[:200]}\n"

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-store"})


# ── the thinking partner (slice 12) ──────────────────────────────────

class PartnerRequest(BaseModel):
    trigger: str  # directed | pause
    deck: str = ""
    earlier: str = ""
    instruction: str | None = None
    voice: str = ""


@app.post("/api/partner")
async def partner(req: PartnerRequest):
    if not S.partner_on:
        raise HTTPException(503, "the partner is off")
    problem = check_partner(req.trigger, req.instruction)
    if problem:
        raise HTTPException(400, problem)
    msg = partner_user_message(req.trigger, req.deck[:16000], req.earlier[-4000:], req.instruction, req.voice[:800])

    async def gen():
        try:
            async for chunk in model.partner_ops(msg, req.trigger):
                yield chunk
        except ModelError as e:
            yield f"\n# error: {e}\n"
        except Exception as e:
            yield f"\n# error: {type(e).__name__}: {str(e)[:200]}\n"

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-store"})


# ── cards ────────────────────────────────────────────────────────────

class CardRequest(BaseModel):
    prompt: str
    style: str = ""


@app.post("/api/card")
async def card(req: CardRequest):
    prompt = req.prompt.strip()[:2000]  # partner cards carry their data
    if not prompt:
        raise HTTPException(400, "empty prompt")
    try:
        html = await model.card(prompt, req.style.strip()[:1200])
    except ModelError as e:
        return JSONResponse({"error": str(e)}, status_code=502)
    except Exception as e:
        return JSONResponse({"error": f"{type(e).__name__}: {str(e)[:200]}"}, status_code=502)
    return {"html": html}


# ── styles (slice 11) ────────────────────────────────────────────────

class StyleRequest(BaseModel):
    text: str
    name: str = ""


@app.post("/api/style")
async def style(req: StyleRequest):
    """A written style guide (brand guide, design notes, CSS) turned into a board style."""
    text = req.text.strip()[:20000]
    if not text:
        raise HTTPException(400, "empty style guide")
    try:
        return await model.style(text, req.name.strip()[:60])
    except ModelError as e:
        return JSONResponse({"error": str(e)}, status_code=502)
    except Exception as e:
        return JSONResponse({"error": f"{type(e).__name__}: {str(e)[:200]}"}, status_code=502)


@app.get("/api/cards")
def card_library() -> list[dict]:
    if not CARDS.is_dir():
        return []
    return [{"name": p.stem.replace("-", " "), "file": p.name} for p in sorted(CARDS.glob("*.html"))]


@app.get("/api/cards/{file}")
def card_file(file: str):
    p = (CARDS / file).resolve()
    if p.parent != CARDS.resolve() or p.suffix != ".html" or not p.is_file():
        raise HTTPException(404)
    return FileResponse(p, media_type="text/html")


# ── speech-to-text ───────────────────────────────────────────────────

@app.websocket("/ws/audio")
async def audio(ws: WebSocket):
    """Client sends JSON control messages and binary 16 kHz mono int16 audio.

    {"type": "start", "mode": "room" | "ptt"}   resets the stream clock
    {"type": "ptt", "down": true | false}        push-to-talk key
    {"type": "stop"}                              flush the current phrase
    Server sends {"type": "partial" | "final", "text", "start", "end"} (seconds since start).
    """
    await ws.accept()
    loop = asyncio.get_running_loop()
    seg = Segmenter()
    mode = "room"
    jobs: asyncio.Queue = asyncio.Queue()
    context = {"last": "", "busy": False}
    last_partial = 0.0

    async def worker():
        while True:
            kind, phrase = await jobs.get()
            tr: Transcriber | None = stt_state["transcriber"]
            if tr is None:
                if kind == "final":
                    await ws.send_json({"type": "error", "text": "speech-to-text is still loading"})
                continue
            t0 = time.perf_counter()
            context["busy"] = True
            try:
                text = await loop.run_in_executor(stt_pool, tr.transcribe, phrase.audio, context["last"][-200:] or None)
            finally:
                context["busy"] = False
            ms = round((time.perf_counter() - t0) * 1000)
            if kind == "final":
                if text:
                    context["last"] = (context["last"] + " " + text)[-400:]
                await ws.send_json({"type": "final", "text": text, "start": phrase.start, "end": phrase.end, "ms": ms})
            elif text:
                await ws.send_json({"type": "partial", "text": text, "start": phrase.start, "end": phrase.end})

    task = asyncio.create_task(worker())
    try:
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            if msg.get("bytes") is not None:
                pcm = np.frombuffer(msg["bytes"], dtype=np.int16)
                for p in seg.feed(pcm):
                    await jobs.put(("final", p))
                # A partial now and then, only when the worker is idle so finals never wait.
                now = time.monotonic()
                if mode == "room" and seg.in_phrase and jobs.empty() and not context["busy"] and now - last_partial > 1.2:
                    cur = seg.current()
                    if cur is not None and cur.end - cur.start > 1.0:
                        last_partial = now
                        await jobs.put(("partial", cur))
            elif msg.get("text"):
                ctl = json.loads(msg["text"])
                t = ctl.get("type")
                if t == "start":
                    mode = ctl.get("mode", "room")
                    seg = Segmenter()
                    seg.manual = mode == "ptt"
                elif t == "ptt":
                    if ctl.get("down"):
                        seg.begin()
                    else:
                        p = seg.end()
                        if p is not None:
                            await jobs.put(("final", p))
                elif t == "stop":
                    p = seg.flush()
                    if p is not None:
                        await jobs.put(("final", p))
    except WebSocketDisconnect:
        pass
    finally:
        task.cancel()


# ── the app itself (after `npm run build`) ───────────────────────────

if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="app")


if __name__ == "__main__":
    print(f"Rambleboard service on http://127.0.0.1:{S.port}  (model: {S.provider}/{S.board_model}, "
          f"speech: {S.whisper_model})")
    uvicorn.run(app, host="127.0.0.1", port=S.port, log_level="warning")
