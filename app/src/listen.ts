import { AudioPipe } from './audio'

export type ListenMode = 'off' | 'room' | 'ptt' | 'file'

export interface Phrase {
  text: string
  /** Performance-clock ms. */
  start: number
  end: number
}

/** The speech connection: sends audio to the local service, gets phrases back. */
export class Listener {
  private ws?: WebSocket
  private pipe = new AudioPipe()
  private t0 = 0
  mode: ListenMode = 'off'
  onPartial: (p: Phrase) => void = () => {}
  onFinal: (p: Phrase & { ms: number }) => void = () => {}
  onStatus: (s: string) => void = () => {}

  get level(): number {
    return this.pipe.level
  }

  private connect(serverMode: 'room' | 'ptt'): Promise<void> {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      const ws = new WebSocket(`${proto}://${location.host}/ws/audio`)
      ws.binaryType = 'arraybuffer'
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'start', mode: serverMode }))
        this.t0 = 0
        resolve()
      }
      ws.onerror = () => reject(new Error('cannot reach the speech service (is server/app.py running?)'))
      ws.onclose = () => {
        if (this.ws === ws && this.mode !== 'off') this.onStatus('speech connection closed')
      }
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data as string)
        const map = (s: number) => this.t0 + s * 1000
        if (m.type === 'final' && m.text) this.onFinal({ text: m.text, start: map(m.start), end: map(m.end), ms: m.ms })
        else if (m.type === 'partial') this.onPartial({ text: m.text, start: map(m.start), end: map(m.end) })
        else if (m.type === 'error') this.onStatus(m.text)
      }
      this.ws = ws
    })
  }

  private wire(): void {
    this.pipe.onChunk = (pcm) => {
      // Stream clock: the first chunk's first sample.
      if (!this.t0) this.t0 = performance.now() - (pcm.length / 16000) * 1000
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(pcm)
    }
  }

  async start(mode: 'room' | 'ptt', withSystem: boolean): Promise<{ system: boolean }> {
    await this.stop()
    await this.connect(mode === 'room' ? 'room' : 'ptt')
    this.wire()
    const r = await this.pipe.start(mode === 'room' && withSystem)
    this.mode = mode
    return { system: r.system }
  }

  async playFile(file: File, speed = 1, onEnd?: () => void): Promise<number> {
    await this.stop()
    await this.connect('room')
    this.wire()
    this.mode = 'file'
    return this.pipe.playFile(file, () => {
      this.ws?.send(JSON.stringify({ type: 'stop' }))
      this.mode = 'off'
      onEnd?.()
    }, speed)
  }

  pttDown(): void {
    if (this.mode === 'ptt') this.ws?.send(JSON.stringify({ type: 'ptt', down: true }))
  }

  pttUp(): void {
    if (this.mode === 'ptt') this.ws?.send(JSON.stringify({ type: 'ptt', down: false }))
  }

  async stop(): Promise<void> {
    this.mode = 'off'
    this.pipe.stop()
    if (this.ws) {
      try {
        this.ws.send(JSON.stringify({ type: 'stop' }))
      } catch {
        /* already closed */
      }
      const ws = this.ws
      this.ws = undefined
      window.setTimeout(() => ws.close(), 3000) // let the last phrase come back
    }
  }
}
