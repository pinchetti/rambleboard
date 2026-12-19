# Rambleboard

Live speech (+ pen) to an animated whiteboard. The spec in `docs/spec.md` is the source of truth; read it first.

- **Public, MIT repo.** Never commit secrets, real meeting audio or transcripts, participant names or other personal data. `.env`, `test-audio/` and `transcripts/` are git-ignored.
- **First target:** the 14 Jan 2027 clinic session (spec section 2 and the build order in section 10). Cut cards before anything else if time runs short.
- **Invariants:** the model never deletes (only people do); stale ids are refused, not guessed; one operation per line, applied as it arrives; nothing already on the board jumps.
- **Animation timings** (spec section 3) are product requirements, not polish.
- **Don't copy TalkToFlow code here** (it's private); reimplement patterns.
- Runs locally: a TypeScript browser app + a Python service (faster-whisper + model proxy) bound to 127.0.0.1. The API key stays in the service.
