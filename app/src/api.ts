/** Calls to the local service. */

export interface OpsRequest {
  mode: 'room' | 'presenter' | 'directed' | 'shapes'
  board: string
  earlier?: string
  speech?: string
  instruction?: string
  shapes?: string
  shape_ids?: string[]
  /** The board's brand voice (slice 11): how new labels are worded. */
  voice?: string
}

/** A call to the thinking partner (slice 12): the whole deck, the conversation, and either an instruction or a pause. */
export interface PartnerRequest {
  trigger: 'directed' | 'pause'
  deck: string
  earlier: string
  instruction?: string
  voice?: string
}

/** Streams the partner's reply, like streamOps. */
export async function streamPartner(req: PartnerRequest, onText: (chunk: string) => void, signal?: AbortSignal): Promise<void> {
  const r = await fetch('/api/partner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal })
  if (!r.ok || !r.body) throw new Error(`partner call failed (${r.status})`)
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    onText(dec.decode(value, { stream: true }))
  }
}

/** Streams the model's reply; onText gets each chunk as it arrives. */
export async function streamOps(req: OpsRequest, onText: (chunk: string) => void, signal?: AbortSignal): Promise<void> {
  const r = await fetch('/api/ops', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal })
  if (!r.ok || !r.body) throw new Error(`model call failed (${r.status})`)
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    onText(dec.decode(value, { stream: true }))
  }
}

export async function makeCard(prompt: string, style = ''): Promise<string> {
  const r = await fetch('/api/card', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, style }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.html) throw new Error(j.error || `card failed (${r.status})`)
  return j.html as string
}

export async function cardLibrary(): Promise<{ name: string; file: string }[]> {
  try {
    const r = await fetch('/api/cards')
    return r.ok ? await r.json() : []
  } catch {
    return []
  }
}

export async function cardFile(file: string): Promise<string> {
  const r = await fetch(`/api/cards/${encodeURIComponent(file)}`)
  if (!r.ok) throw new Error('card not found')
  return r.text()
}

export interface Health {
  stt: { ready: boolean; model: string; error: string | null }
  model: { provider: string; board: string; card: string; partner?: string | null }
}

export async function health(): Promise<Health | null> {
  try {
    const r = await fetch('/api/health')
    return r.ok ? await r.json() : null
  } catch {
    return null
  }
}

export async function usage(): Promise<{ calls: number; cost: number; cost_per_hour: number | null; input: number; output: number } | null> {
  try {
    const r = await fetch('/api/usage')
    return r.ok ? await r.json() : null
  } catch {
    return null
  }
}

/** A written style guide turned into a style by the model (slice 11). Check it with validTheme. */
export async function styleFromGuide(text: string, name = ''): Promise<unknown> {
  const r = await fetch('/api/style', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, name }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error(j.error || `style import failed (${r.status})`)
  return j
}
