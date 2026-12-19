/**
 * Audio in, 16 kHz mono int16 out, in 100 ms chunks. Sources: the microphone, optionally the
 * computer's own audio (Zoom's output = everyone else), or a file played as if live.
 */

const RATE = 16000
const CHUNK = 1600

const WORKLET = `
class RbTap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (ch) this.port.postMessage(ch.slice(0))
    return true
  }
}
registerProcessor('rb-tap', RbTap)
`

export class AudioPipe {
  private ctx?: AudioContext
  private node?: AudioWorkletNode
  private streams: MediaStream[] = []
  private buf = new Float32Array(0)
  private fileTimer?: number
  onChunk: (pcm: Int16Array<ArrayBuffer>) => void = () => {}
  /** Rough input level 0..1, for the meter. */
  level = 0

  private async context(): Promise<AudioContext> {
    if (this.ctx) return this.ctx
    const ctx = new AudioContext({ sampleRate: RATE })
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
    await ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    const node = new AudioWorkletNode(ctx, 'rb-tap')
    node.port.onmessage = (e) => this.push(e.data as Float32Array)
    // The tap must reach the destination to run; a muted gain keeps it silent.
    const mute = ctx.createGain()
    mute.gain.value = 0
    node.connect(mute).connect(ctx.destination)
    this.ctx = ctx
    this.node = node
    return ctx
  }

  private push(f: Float32Array): void {
    let peak = 0
    for (let i = 0; i < f.length; i++) peak = Math.max(peak, Math.abs(f[i]))
    this.level = this.level * 0.8 + peak * 0.2
    const merged = new Float32Array(this.buf.length + f.length)
    merged.set(this.buf)
    merged.set(f, this.buf.length)
    let off = 0
    while (merged.length - off >= CHUNK) {
      const out = new Int16Array(CHUNK)
      for (let i = 0; i < CHUNK; i++) out[i] = Math.max(-1, Math.min(1, merged[off + i])) * 32767
      this.onChunk(out)
      off += CHUNK
    }
    this.buf = merged.slice(off)
  }

  /** Microphone, plus the computer's audio if asked (the browser shows a share dialog). */
  async start(withSystem: boolean): Promise<{ mic: boolean; system: boolean }> {
    const ctx = await this.context()
    await ctx.resume()
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    })
    this.streams.push(mic)
    ctx.createMediaStreamSource(mic).connect(this.node!)
    let system = false
    if (withSystem) {
      try {
        // Chrome/Edge on Windows: pick "Entire screen" and tick "Share system audio".
        const disp = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
          // @ts-expect-error: Chrome-only hint
          systemAudio: 'include',
        })
        this.streams.push(disp)
        for (const v of disp.getVideoTracks()) v.enabled = false
        if (disp.getAudioTracks().length) {
          ctx.createMediaStreamSource(new MediaStream(disp.getAudioTracks())).connect(this.node!)
          system = true
        }
      } catch {
        system = false // cancelled: carry on with the mic alone
      }
    }
    return { mic: true, system }
  }

  /** Play a recording through the pipeline in real time (for rehearsals and tests). */
  async playFile(file: File, onEnd: () => void, speed = 1): Promise<number> {
    const raw = await file.arrayBuffer()
    const decoded = await new AudioContext().decodeAudioData(raw)
    const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * RATE), RATE)
    const src = off.createBufferSource()
    src.buffer = decoded
    src.connect(off.destination)
    src.start()
    const pcm = (await off.startRendering()).getChannelData(0)
    let i = 0
    const t0 = performance.now()
    const tick = () => {
      const due = Math.min(pcm.length, Math.floor(((performance.now() - t0) / 1000) * RATE * speed))
      if (due > i) {
        this.push(pcm.subarray(i, due))
        i = due
      }
      if (i >= pcm.length) {
        this.stopFile()
        onEnd()
      }
    }
    this.fileTimer = window.setInterval(tick, 50)
    return decoded.duration
  }

  private stopFile(): void {
    if (this.fileTimer) window.clearInterval(this.fileTimer)
    this.fileTimer = undefined
  }

  stop(): void {
    this.stopFile()
    for (const s of this.streams) for (const t of s.getTracks()) t.stop()
    this.streams = []
    void this.ctx?.close()
    this.ctx = undefined
    this.node = undefined
    this.buf = new Float32Array(0)
    this.level = 0
  }
}
