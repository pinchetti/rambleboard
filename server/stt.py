"""Speech-to-text: split a live 16 kHz stream into phrases at pauses, then transcribe each phrase
locally with faster-whisper. Nothing is written to disk."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass

import numpy as np

SR = 16000
FRAME = SR * 30 // 1000  # 30 ms

# Things Whisper says when it hears silence or noise. Dropped rather than put on the board.
HALLUCINATIONS = {
    "", "you", "thank you", "thank you.", "thanks for watching", "thanks for watching!",
    "thank you for watching", "bye", "bye.", "okay", "ok", "so", "um", "uh", "hmm", "mm",
    "[music]", "(music)", "[blank_audio]", "[silence]",
}


@dataclass
class Phrase:
    start: float  # seconds since the stream started
    end: float
    audio: np.ndarray  # float32, -1..1


class Segmenter:
    """Energy-based phrase splitter with an adaptive noise floor.

    Room mode: a phrase ends after `end_silence_ms` of quiet, or at `max_ms`.
    Manual mode (push-to-talk): everything between begin() and end() is one phrase.
    """

    def __init__(self, end_silence_ms: int = 800, max_ms: int = 12000, min_ms: int = 400,
                 preroll_ms: int = 300, margin_db: float = 10.0, min_db: float = -50.0):
        self.end_frames = end_silence_ms // 30
        self.max_frames = max_ms // 30
        self.min_frames = min_ms // 30
        self.preroll = preroll_ms // 30
        self.margin_db = margin_db
        self.min_db = min_db
        self.floor_db = -60.0
        self.samples = 0  # total samples seen
        self._carry = np.zeros(0, dtype=np.int16)
        self._recent: list[np.ndarray] = []  # pre-roll frames
        self._phrase: list[np.ndarray] = []
        self._phrase_start = 0
        self._speech_frames = 0
        self._quiet = 0
        self.manual = False
        self._manual_on = False

    # ── manual (push-to-talk) ─────────────────────────────────────────

    def begin(self) -> None:
        self.manual = True
        self._manual_on = True
        # Keep the pre-roll: the first word often starts before the key is fully down.
        self._phrase = list(self._recent)
        self._phrase_start = self.samples - sum(len(f) for f in self._phrase)
        self._speech_frames = 1

    def end(self) -> Phrase | None:
        self._manual_on = False
        p = self._emit(force=True)
        return p

    # ── streaming ─────────────────────────────────────────────────────

    @property
    def in_phrase(self) -> bool:
        return bool(self._phrase)

    def current(self) -> Phrase | None:
        if not self._phrase:
            return None
        audio = np.concatenate(self._phrase).astype(np.float32) / 32768.0
        return Phrase(self._phrase_start / SR, self.samples / SR, audio)

    def feed(self, pcm: np.ndarray) -> list[Phrase]:
        out: list[Phrase] = []
        data = np.concatenate([self._carry, pcm.astype(np.int16)])
        n = len(data) // FRAME
        self._carry = data[n * FRAME:]
        for i in range(n):
            frame = data[i * FRAME:(i + 1) * FRAME]
            p = self._frame(frame)
            if p:
                out.append(p)
        return out

    def _frame(self, frame: np.ndarray) -> Phrase | None:
        self.samples += len(frame)
        rms = float(np.sqrt(np.mean((frame.astype(np.float32) / 32768.0) ** 2)) + 1e-9)
        db = 20 * np.log10(rms)
        speech = db > max(self.floor_db + self.margin_db, self.min_db)
        # Noise floor: drops fast, rises slowly, and only learns from quiet frames.
        if not speech:
            self.floor_db = db if db < self.floor_db else self.floor_db + 0.02 * (db - self.floor_db)

        if self.manual:
            if self._manual_on:
                self._phrase.append(frame)
                if len(self._phrase) >= 30000 // 30:  # 30 s safety cap
                    return self._emit(force=True, keep_manual=True)
            else:
                self._remember(frame)
            return None

        if self._phrase:
            self._phrase.append(frame)
            if speech:
                self._speech_frames += 1
                self._quiet = 0
            else:
                self._quiet += 1
            if self._quiet >= self.end_frames or len(self._phrase) >= self.max_frames:
                return self._emit()
            return None

        if speech:
            self._phrase = list(self._recent) + [frame]
            self._phrase_start = self.samples - sum(len(f) for f in self._phrase)
            self._speech_frames = 1
            self._quiet = 0
            self._recent = []
        else:
            self._remember(frame)
        return None

    def _remember(self, frame: np.ndarray) -> None:
        self._recent.append(frame)
        if len(self._recent) > self.preroll:
            self._recent.pop(0)

    def _emit(self, force: bool = False, keep_manual: bool = False) -> Phrase | None:
        frames, start = self._phrase, self._phrase_start
        enough = self._speech_frames >= self.min_frames
        self._phrase, self._speech_frames, self._quiet = [], 0, 0
        if keep_manual:
            self._phrase_start = self.samples
        if not frames or (not force and not enough):
            return None
        audio = np.concatenate(frames).astype(np.float32) / 32768.0
        end = start + sum(len(f) for f in frames)
        return Phrase(start / SR, end / SR, audio)

    def flush(self) -> Phrase | None:
        return self._emit()


def clean(text: str) -> str:
    t = re.sub(r"\s+", " ", text).strip()
    if t.lower().strip(" .!?,") in {h.strip(" .!?,") for h in HALLUCINATIONS}:
        return ""
    return t


class Transcriber:
    """faster-whisper on the CPU. Load once; call transcribe() from one worker thread."""

    def __init__(self, model_name: str = "small.en"):
        from faster_whisper import WhisperModel

        try:
            os.environ.setdefault("HF_HUB_OFFLINE", "1")
            self.model = WhisperModel(model_name, device="cpu", compute_type="int8")
        except Exception:
            # Not cached yet: allow one download.
            os.environ["HF_HUB_OFFLINE"] = "0"
            self.model = WhisperModel(model_name, device="cpu", compute_type="int8")
        self.name = model_name

    def transcribe(self, audio: np.ndarray, prompt: str | None = None) -> str:
        if len(audio) < SR * 0.25:
            return ""
        segments, _ = self.model.transcribe(
            audio,
            language="en" if self.name.endswith(".en") else None,
            beam_size=1,
            vad_filter=True,
            condition_on_previous_text=False,
            without_timestamps=True,
            initial_prompt=prompt,
        )
        return clean(" ".join(s.text.strip() for s in segments))
