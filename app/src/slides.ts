/**
 * Slides (spec slice 6): save the current view as a slide, then export the slides as a deck:
 * one self-contained HTML file, presented with the arrow keys and printed one slide per page.
 */
import { sandboxed } from './cards'
import { esc, standaloneSvg } from './exporter'
import type { Board, NewSlide, Slide } from './types'

/** Slides are stored this wide; the height follows the view's shape. */
export const SLIDE_W = 1600

/** A frozen copy of an on-screen view. Settle its animations first so nothing is half drawn. */
export function snapshot(svgEl: SVGSVGElement, view: 'map' | 'canvas', title: string, board: Board): NewSlide {
  const vb = svgEl.viewBox.baseVal
  const vw = vb && vb.width ? vb.width : 1600, vh = vb && vb.height ? vb.height : 900
  const w = SLIDE_W, h = Math.round((SLIDE_W * vh) / vw)
  const cards =
    view === 'canvas'
      ? board.cards
          .filter((c) => c.status === 'ready')
          // Canvas units to fractions of the view, so the deck can place them over the picture.
          .map((c) => ({ x: (c.x - (vb?.x ?? 0)) / vw, y: (c.y - (vb?.y ?? 0)) / vh, w: c.w / vw, h: c.h / vh, html: c.html }))
      : []
  // The "just added" highlight is for the live board, not for a slide.
  const svg = standaloneSvg(svgEl, w, h).replace(/(class="[^"]*?)\s*\bfresh\b/g, '$1')
  return { title, view, svg, w, h, cards }
}

/** A slide's picture as an image URL (keeps each slide's styles to itself). */
export function slideImage(s: Pick<Slide, 'svg'>): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.svg)}`
}

const pct = (f: number) => `${(f * 100).toFixed(3)}%`

/** The deck: one HTML file, no network. Arrow keys / space / click to move; print for a PDF. */
export function deckHtml(title: string, slides: Slide[]): string {
  const sections = slides
    .map((s, i) => {
      const cards = s.cards
        .map(
          (c) =>
            // At the size it was made for, scaled with the slide (see the script), so it never squashes.
            `<iframe sandbox="allow-scripts" style="left:${pct(c.x)};top:${pct(c.y)};width:${Math.round(c.w * s.w)}px;height:${Math.round(c.h * s.h)}px" srcdoc="${esc(sandboxed(c.html))}"></iframe>`,
        )
        .join('')
      return `<section class="slide" id="s${i + 1}" aria-label="Slide ${i + 1}: ${esc(s.title)}">
<h2>${esc(s.title)}</h2>
<div class="frame" data-w="${s.w}" style="aspect-ratio:${s.w}/${s.h};width:min(94vw,calc(80vh * ${(s.w / s.h).toFixed(4)}))"><img alt="${esc(s.title)}" src="${slideImage(s)}">${cards}</div>
<div class="num">${i + 1} / ${slides.length}</div>
</section>`
    })
    .join('\n')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--paper:#f5f0e6;--ink:#1f2a2e;--muted:#6b7370;--cat:#1f5c45}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:var(--paper);color:var(--ink);font-family:'Segoe UI',system-ui,sans-serif}
.slide{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;padding:2.5vh 3vw;gap:1.5vh}
.slide.on{display:flex}
.slide h2{margin:0;font-family:'Segoe Print','Bradley Hand',cursive;font-size:clamp(18px,3.2vh,40px);color:var(--cat)}
.frame{position:relative;background:#fffdf8;border-radius:14px;box-shadow:0 2px 14px #0002;overflow:hidden}
.frame img{position:absolute;inset:0;width:100%;height:100%;display:block}
.frame iframe{position:absolute;border:2px solid var(--ink);border-radius:10px;background:#fff;transform-origin:0 0;transform:scale(var(--k,1))}
.num{color:var(--muted);font-size:13px}
.hint{position:fixed;right:14px;bottom:10px;color:var(--muted);font-size:12px}
@media print{
  @page{size:landscape;margin:10mm}
  html,body{height:auto}
  .slide{position:relative;display:flex;page-break-after:always;break-after:page;height:auto;padding:0}
  .frame{width:100%!important;box-shadow:none}
  .hint{display:none}
}
</style></head><body>
${sections}
<div class="hint">← → to move · F for full screen · print for PDF</div>
<script>
(function(){
  var s=[].slice.call(document.querySelectorAll('.slide')),i=0;
  var m=/^#s(\\d+)$/.exec(location.hash);if(m)i=Math.min(s.length-1,Math.max(0,m[1]-1));
  function show(n){if(!s.length)return;i=Math.max(0,Math.min(s.length-1,n));s.forEach(function(x,k){x.classList.toggle('on',k===i)});var f=s[i].querySelector('.frame');if(f)fit(f);history.replaceState(null,'','#s'+(i+1))}
  document.addEventListener('keydown',function(e){
    if(e.key==='ArrowRight'||e.key==='PageDown'||e.key===' ')show(i+1);
    else if(e.key==='ArrowLeft'||e.key==='PageUp')show(i-1);
    else if(e.key==='Home')show(0);else if(e.key==='End')show(s.length-1);
    else if(e.key==='f'||e.key==='F'){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen()}
    else return;e.preventDefault()});
  document.addEventListener('click',function(e){if(e.target.tagName!=='IFRAME')show(e.clientX<innerWidth/3?i-1:i+1)});
  show(i);
  // Cards keep their own size; scale them with the picture.
  function fit(f){f.style.setProperty('--k',String(f.clientWidth/Number(f.dataset.w||1600)))}
  var frames=[].slice.call(document.querySelectorAll('.frame'));
  if(window.ResizeObserver){var ro=new ResizeObserver(function(es){es.forEach(function(e){fit(e.target)})});frames.forEach(function(f){ro.observe(f)})}
  else{addEventListener('resize',function(){frames.forEach(fit)})}
  addEventListener('beforeprint',function(){frames.forEach(fit)});
})();
</script>
</body></html>`
}
