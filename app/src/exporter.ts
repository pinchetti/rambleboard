import css from './style.css?raw'
import type { Board, Item } from './types'
import { sandboxed } from './cards'
import { alsoIn, itemsInOrder } from './board'

export function download(name: string, blob: Blob): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
}

/** A standalone copy of an on-screen SVG, with the board's styles inlined. */
export function standaloneSvg(src: SVGSVGElement, width: number, height: number, extraCss = ''): string {
  const clone = src.cloneNode(true) as SVGSVGElement
  // Keep layout classes (e.g. "flat" for templates); drop the one that hides the view.
  clone.classList.remove('off')
  clone.removeAttribute('style')
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  clone.querySelectorAll('.measure, .pen').forEach((n) => n.remove())
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
  style.textContent = css + extraCss
  clone.insertBefore(style, clone.firstChild)
  return new XMLSerializer().serializeToString(clone)
}

/** The visible board as a PNG, at 2x for sharp text. */
/** extraCss: the board's style (slice 11), so the picture looks like the screen. */
export async function exportPng(svgEl: SVGSVGElement, name = 'board', extraCss = ''): Promise<void> {
  const box = svgEl.getBoundingClientRect()
  const w = Math.max(800, Math.round(box.width)), h = Math.max(450, Math.round(box.height))
  const markup = standaloneSvg(svgEl, w, h, extraCss)
  const img = new Image()
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
  await new Promise<void>((res, rej) => {
    img.onload = () => res()
    img.onerror = () => rej(new Error('could not render the board'))
    img.src = url
  })
  const c = document.createElement('canvas')
  c.width = w * 2
  c.height = h * 2
  const g = c.getContext('2d')!
  g.fillStyle = getComputedStyle(document.body).backgroundColor || '#f5f0e6'
  g.fillRect(0, 0, c.width, c.height)
  g.scale(2, 2)
  g.drawImage(img, 0, 0, w, h)
  URL.revokeObjectURL(url)
  const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'))
  download(`rambleboard-${name}-${stamp()}.png`, blob)
}

/**
 * The checklist part of the export: each heading with its items (nested, ticked), items that
 * also belong to it marked "also", and each relation under the item it starts from (slice 14).
 */
export function listHtml(board: Board): string {
  const li = (i: Item, depth: number, also: boolean) =>
    `<li class="${i.ticked ? 'ticked' : ''}"${depth > 1 ? ` style="margin-left:${(depth - 1) * 28}px"` : ''}><span class="tickbox">${i.ticked ? '✓' : ''}</span><span class="text">${esc(i.text)}</span>${also ? '<span class="also">also</span>' : ''}</li>` +
    (also
      ? ''
      : (board.relations ?? [])
          .filter((r) => r.from === i.id)
          .map((r) => {
            const to = board.items.find((x) => x.id === r.to)
            return to ? `<li class="rel" style="margin-left:${depth * 28 + 4}px">${esc(r.label || 'relates to')} → ${esc(to.text)}</li>` : ''
          })
          .join(''))
  return board.categories
    .map((c) => {
      const own = itemsInOrder(board, c.key).map(({ item, depth }) => li(item, depth, false))
      const shared = alsoIn(board, c.key).map((item) => li(item, 1, true))
      return `<section><h2>${esc(c.name)}</h2><ul>${[...own, ...shared].join('')}</ul></section>`
    })
    .join('')
}

/** Everything in one file that opens offline: map, checklist, canvas, cards (sandboxed). */
export function exportHtml(board: Board, mapSvg: SVGSVGElement, canvasSvg: SVGSVGElement, extraCss = ''): void {
  const list = listHtml(board)
  const hasCanvas = board.shapes.length > 0
  const cards = board.cards
    .filter((c) => c.status === 'ready')
    .map((c) => `<figure class="x-card"><figcaption>${esc(c.prompt)}</figcaption><iframe sandbox="allow-scripts" srcdoc="${esc(sandboxed(c.html))}"></iframe></figure>`)
    .join('')
  const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(board.title)}</title>
<style>${css}${extraCss}
body{display:block;overflow:auto;padding:24px 32px;height:auto}
.x-wrap{max-width:1200px;margin:0 auto}
.x-wrap h1{font-family:var(--hand);font-size:32px;margin:0 0 4px}
.x-wrap .x-meta{color:var(--muted);font-size:13px;margin-bottom:20px}
.x-svg{background:#fff6;border-radius:14px;margin:12px 0 28px}
.x-svg svg{width:100%;height:auto;display:block}
.x-list{columns:2 320px;column-gap:40px}
.x-list h2{font-family:var(--hand);color:var(--cat);font-size:20px;margin:0 0 6px}
.x-list section{break-inside:avoid;margin-bottom:18px}
.x-list ul{list-style:none;padding:0;margin:0}
.x-list li{display:flex;gap:10px;align-items:center;font-family:var(--hand);font-size:17px;padding:4px}
.x-list .tickbox{width:22px;height:22px;border:2px solid var(--ink);border-radius:5px;display:inline-grid;place-items:center;color:var(--tick);font-weight:800}
.x-list li.ticked .text{color:var(--muted)}
.x-card{margin:0 0 24px}.x-card iframe{width:100%;max-width:800px;aspect-ratio:16/10;border:2px solid var(--ink);border-radius:12px;background:#fff}
.x-card figcaption{font-family:var(--hand);color:var(--cat);margin-bottom:6px}
h3{font-family:var(--hand);font-size:22px;margin:24px 0 8px}
</style></head><body><div class="x-wrap">
<h1>${esc(board.title)}</h1><div class="x-meta">${new Date().toLocaleString()} · ${board.items.length} items · made with Rambleboard</div>
<h3>Mind map</h3><div class="x-svg">${standaloneSvg(mapSvg, 1200, 675, extraCss)}</div>
<h3>Checklist</h3><div class="x-list">${list}</div>
${hasCanvas ? `<h3>Drawing</h3><div class="x-svg">${standaloneSvg(canvasSvg, 1200, 675, extraCss)}</div>` : ''}
${cards ? `<h3>Cards</h3>${cards}` : ''}
</div></body></html>`
  download(`rambleboard-${stamp()}.html`, new Blob([doc], { type: 'text/html' }))
}
