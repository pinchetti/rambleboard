"""Stream a WAV file to the running service as if it were live, print what it hears, and
optionally ask the model for board operations, the way the app does in room mode.

    python server/tools/stream_wav.py test-audio/intake-synthetic.wav --speed 4 --ops
"""

import argparse
import asyncio
import json
import time
import wave

import httpx
import numpy as np
import websockets


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("wav")
    ap.add_argument("--url", default="127.0.0.1:8790")
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--ops", action="store_true")
    a = ap.parse_args()

    with wave.open(a.wav) as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1 and w.getsampwidth() == 2, "need 16 kHz mono 16-bit"
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    # Pauses between sentences so the phrase splitter has something to find.
    finals = []
    async with websockets.connect(f"ws://{a.url}/ws/audio", max_size=None) as ws:
        await ws.send(json.dumps({"type": "start", "mode": "room"}))
        chunk = 1600  # 100 ms

        async def reader():
            async for raw in ws:
                m = json.loads(raw)
                if m["type"] == "final" and m["text"]:
                    finals.append(m)
                    print(f"[{m['start']:6.1f}-{m['end']:6.1f}s, {m['ms']} ms] {m['text']}")

        rt = asyncio.create_task(reader())
        t0 = time.perf_counter()
        for i in range(0, len(pcm), chunk):
            await ws.send(pcm[i:i + chunk].tobytes())
            due = (i + chunk) / 16000 / a.speed
            await asyncio.sleep(max(0, due - (time.perf_counter() - t0)))
        await ws.send(np.zeros(16000 * 2, dtype=np.int16).tobytes())
        await ws.send(json.dumps({"type": "stop"}))
        await asyncio.sleep(6)
        rt.cancel()

    print(f"\n{len(finals)} phrases from {len(pcm) / 16000:.1f} s of audio")
    if a.ops and finals:
        speech = "\n".join(f["text"] for f in finals)
        body = {"mode": "room", "board": "Title: What we're dealing with\n(no items yet)", "speech": speech}
        t = time.perf_counter()
        first = None
        async with httpx.AsyncClient(timeout=60) as c:
            async with c.stream("POST", f"http://{a.url}/api/ops", json=body) as r:
                buf = ""
                async for part in r.aiter_text():
                    if first is None:
                        first = time.perf_counter() - t
                    buf += part
        print(f"\nmodel: first text after {first:.2f} s, done after {time.perf_counter() - t:.2f} s")
        print(buf)


asyncio.run(main())
