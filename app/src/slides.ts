/**
 * Slides (spec slice 6): save the current view as a slide, then export the slides as a deck:
 * one self-contained HTML file, presented with the arrow keys and printed one slide per page.
 */
import { sandboxed } from './cards'
import { esc, standaloneSvg } from './exporter'
import { CANVAS_H, CANVAS_W } from './geometry'
import type { Board, NewSlide, Slide } from './types'
import { deckPlayer } from './deckPlayer'
import { DEFAULT_THEME, backdropCss, fontFaces, themedSvg, themeVars, type Theme } from './theme'

/** Slides are stored this wide; the height follows the view's shape. */
export const SLIDE_W = 1600

/**
 * A slide's cards as fractions of its picture, where they float on screen: over the drawing when
 * there is one, else over the map (slice 15). Only the picture's shape (vw : vh) matters.
 */
export function cardBoxes(board: Board, view: 'map' | 'canvas', vw: number, vh: number): Slide['cards'] {
  if (view !== (board.shapes.length ? 'canvas' : 'map')) return []
  const k = Math.min(vw / CANVAS_W, vh / CANVAS_H)
  const left = (vw - CANVAS_W * k) / 2, top = (vh - CANVAS_H * k) / 2
  return board.cards
    .filter((c) => c.status === 'ready')
    .map((c) => ({ x: (left + c.x * k) / vw, y: (top + c.y * k) / vh, w: (c.w * k) / vw, h: (c.h * k) / vh, html: c.html }))
}

/** The cards for a picture already taken. */
export const cardsFor = (board: Board, s: Slide): Slide['cards'] => cardBoxes(board, s.view, s.w, s.h)

/** A frozen copy of an on-screen view. Settle its animations first so nothing is half drawn. */
export function snapshot(svgEl: SVGSVGElement, view: 'map' | 'canvas', title: string, board: Board): NewSlide {
  const vb = svgEl.viewBox.baseVal
  const vw = vb && vb.width ? vb.width : 1600, vh = vb && vb.height ? vb.height : 900
  const w = SLIDE_W, h = Math.round((SLIDE_W * vh) / vw)
  const cards = cardBoxes(board, view, vw, vh)
  // The "just added" highlight is for the live board, not for a slide.
  const svg = standaloneSvg(svgEl, w, h).replace(/(class="[^"]*?)\s*\bfresh\b/g, '$1')
  return { title, view, svg, w, h, cards, links: linkBoxes(svgEl, vb?.x ?? 0, vb?.y ?? 0, vw, vh) }
}

/** Where each linked label sits on the picture (fractions), so PowerPoint can make it clickable. */
function linkBoxes(svgEl: SVGSVGElement, x0: number, y0: number, vw: number, vh: number): NonNullable<Slide['links']> {
  const out: NonNullable<Slide['links']> = []
  const toRoot = svgEl.getScreenCTM?.()?.inverse()
  if (!toRoot) return out
  for (const el of svgEl.querySelectorAll<SVGGraphicsElement>('[data-link]')) {
    const m = el.getScreenCTM?.()
    if (!m || el.closest('.unplaced')) continue
    const b = el.getBBox()
    const k = toRoot.multiply(m)
    const pts = [[b.x, b.y], [b.x + b.width, b.y + b.height]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(k))
    const [a, c] = pts
    const box = { x: (Math.min(a.x, c.x) - x0) / vw, y: (Math.min(a.y, c.y) - y0) / vh, w: Math.abs(c.x - a.x) / vw, h: Math.abs(c.y - a.y) / vh }
    if (box.w > 0 && box.h > 0) out.push({ ...box, page: el.getAttribute('data-link')! })
  }
  return out
}

/** A slide's picture as an image URL (keeps each slide's styles to itself). */
export function slideImage(s: Pick<Slide, 'svg'>): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.svg)}`
}

const pct = (f: number) => `${(f * 100).toFixed(3)}%`

/** JSON that is safe inside a <script> element. */
const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

/**
 * The deck: one HTML file, no network. Each slide draws itself in as it opens, like the live
 * board (deckPlayer.ts); arrow keys / space / click move on (the first press finishes a slide
 * that is still drawing), R replays it. Print for a PDF: every slide prints finished.
 */
export function deckHtml(title: string, slides: Slide[], theme?: Theme): string {
  const sections = slides
    .map((s, i) => {
      const cards = s.cards
        .map(
          (c) =>
            // At the size it was made for, scaled with the slide (see the script), so it never squashes.
            `<iframe sandbox="allow-scripts" style="left:${pct(c.x)};top:${pct(c.y)};width:${Math.round(c.w * s.w)}px;height:${Math.round(c.h * s.h)}px" srcdoc="${esc(sandboxed(c.html))}"></iframe>`,
        )
        .join('')
      return `<section class="slide" id="s${i + 1}"${s.page ? ` data-page="${esc(s.page)}"` : ''} aria-label="Slide ${i + 1}: ${esc(s.title)}">
<h2>${esc(s.title)}</h2>
<div class="frame" data-w="${s.w}" style="aspect-ratio:${s.w}/${s.h};width:min(94vw,calc(80vh * ${(s.w / s.h).toFixed(4)}))"><div class="pic" role="img" aria-label="${esc(s.title)}"></div>${cards}</div>
<div class="num">${i + 1} / ${slides.length}</div>
</section>`
    })
    .join('\n')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--paper:#f5f0e6;--card:#fffdf8;--ink:#1f2a2e;--muted:#6b7370;--cat:#23805a;--head:'Segoe Print','Bradley Hand',cursive;--ui:'Segoe UI',system-ui,sans-serif}
${theme ? themeVars(theme) + fontFaces(theme) : ''}${backdropCss(theme ?? DEFAULT_THEME)}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:var(--paper);color:var(--ink);font-family:var(--ui)}
.slide{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;padding:2.5vh 3vw;gap:1.5vh}
.slide.on{display:flex}
.slide h2{margin:0;font-family:var(--head);font-size:clamp(18px,3.2vh,40px);color:var(--cat)}
.frame{position:relative;background:var(--card);border-radius:14px;box-shadow:0 2px 14px #0002;overflow:hidden}
.frame .pic{position:absolute;inset:0}
.frame iframe{transition:opacity .4s}
.frame.drawing iframe{opacity:0}
.frame iframe{position:absolute;border:2px solid var(--ink);border-radius:10px;background:#fff;transform-origin:0 0;transform:scale(var(--k,1))}
.num{color:var(--muted);font-size:13px}
[data-link]{cursor:pointer}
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
<div class="hint">← → to move · R to replay · F for full screen · print for PDF</div>
<script type="application/json" id="rb-pics">${scriptJson(slides.map((s) => themedSvg(s.svg, theme)))}</script>
<script>
var RB_PLAYER=(${deckPlayer.toString()})();
(function(){
  var s=[].slice.call(document.querySelectorAll('.slide')),i=0;
  var m=/^#s(\\d+)$/.exec(location.hash);if(m)i=Math.min(s.length-1,Math.max(0,m[1]-1));
  var P=RB_PLAYER,reduce=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  var raf=window.requestAnimationFrame||function(f){return setTimeout(function(){f(Date.now())},16)};
  var now=function(){return window.performance?performance.now():Date.now()};
  // Each picture goes in its own shadow root, so one slide's styles never touch another's.
  var pics=JSON.parse(document.getElementById('rb-pics').textContent);
  var parts=s.map(function(sec,k){
    var host=sec.querySelector('.pic'),frame=sec.querySelector('.frame'),steps=[];
    try{
      var doc=new DOMParser().parseFromString(pics[k],'image/svg+xml'),svg=document.importNode(doc.documentElement,true);
      [].forEach.call(svg.querySelectorAll('style'),function(st){st.textContent=st.textContent.replace(/:root\\b/g,':host')});svg.style.width='100%';svg.style.height='100%';svg.style.display='block';
      (host.attachShadow?host.attachShadow({mode:'open'}):host).appendChild(svg);
      steps=P.schedule(svg);
    }catch(err){}
    return {frame:frame,steps:steps,run:0};
  });
  // A label that opens another slide (slice 10) goes to that slide's first picture; Back returns.
  var firstOf={};s.forEach(function(sec,k){var p=sec.getAttribute('data-page');if(p&&!(p in firstOf))firstOf[p]=k});
  s.forEach(function(sec){var svg=(sec.querySelector('.pic').shadowRoot||sec.querySelector('.pic')).querySelector('svg');if(!svg)return;
    svg.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('[data-link]');if(!a)return;var k=firstOf[a.getAttribute('data-link')];if(k==null)return;
      e.stopPropagation();try{history.pushState(null,'','#s'+(k+1))}catch(err){}show(k,true)})});
  addEventListener('popstate',function(){var m=/^#s(\d+)$/.exec(location.hash);if(m)show(m[1]-1,false)});
  var playing=-1;
  function finish(k){var p=parts[k];if(!p)return;p.run++;P.at(p.steps,Infinity);p.frame.classList.remove('drawing');if(playing===k)playing=-1}
  function play(k){
    var p=parts[k];if(!p)return;
    if(reduce||!p.steps.length){finish(k);return}
    var run=++p.run,t0=now(),end=P.length(p.steps);
    playing=k;p.frame.classList.add('drawing');P.at(p.steps,0);
    (function tick(){if(run!==p.run)return;var t=now()-t0;if(t>=end){finish(k);return}P.at(p.steps,t);raf(tick)})();
  }
  function show(n,animate){if(!s.length)return;n=Math.max(0,Math.min(s.length-1,n));if(playing>=0&&playing!==n)finish(playing);i=n;s.forEach(function(x,k){x.classList.toggle('on',k===i)});var f=s[i].querySelector('.frame');if(f)fit(f);try{history.replaceState(null,'','#s'+(i+1))}catch(err){}if(animate)play(i);else finish(i)}
  function next(){if(playing===i)finish(i);else if(i<s.length-1)show(i+1,true)}
  document.addEventListener('keydown',function(e){
    if(e.key==='ArrowRight'||e.key==='PageDown'||e.key===' ')next();
    else if(e.key==='r'||e.key==='R')play(i);
    else if(e.key==='ArrowLeft'||e.key==='PageUp')show(i-1,false);
    else if(e.key==='Home')show(0,true);else if(e.key==='End')show(s.length-1,true);
    else if(e.key==='f'||e.key==='F'){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen()}
    else return;e.preventDefault()});
  document.addEventListener('click',function(e){if(e.target.tagName==='IFRAME')return;if(e.clientX<innerWidth/3)show(i-1,false);else next()});
  parts.forEach(function(p,k){if(k!==i)finish(k)});
  show(i,true);
  window.rbDeck={show:show,next:next,replay:function(){play(i)},get playing(){return playing},get at(){return i}};
  // Cards keep their own size; scale them with the picture.
  function fit(f){f.style.setProperty('--k',String(f.clientWidth/Number(f.dataset.w||1600)))}
  var frames=[].slice.call(document.querySelectorAll('.frame'));
  if(window.ResizeObserver){var ro=new ResizeObserver(function(es){es.forEach(function(e){fit(e.target)})});frames.forEach(function(f){ro.observe(f)})}
  else{addEventListener('resize',function(){frames.forEach(fit)})}
  addEventListener('beforeprint',function(){parts.forEach(function(p,k){finish(k)});frames.forEach(fit)});
})();
</script>
</body></html>`
}
