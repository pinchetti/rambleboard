# Traceability: visual styling (slice 13)

| Req ID  | Requirement (short) | Test level | Test file | Test name | Status |
|---------|---------------------|------------|-----------|-----------|--------|
| REQ-001 | Post-it headings where the style asks: strip, tilt ≤ 2.5°, shadow, curl | unit + jsdom | app/tests/visuals.test.ts, app/tests/visualsRender.test.ts | are a narrow strip, filled, slightly tilted…; tilt differently…; draws each SWOT heading as a note… | green |
| REQ-002 | ≥ 4 note colours in heading order, dark text | unit + jsdom | same | come in at least four colours…; draws each SWOT heading as a note, four colours… | green |
| REQ-003 | Circuit look: headings are frames | jsdom | app/tests/visualsRender.test.ts | in the circuit look draws headings as frames, not notes | green |
| REQ-004 | Post-its and patterns in exports | manual + browser | — | checked in the browser: deckHtml carries the pattern, post-its and pixel font | green (manual) |
| REQ-005 | A background per style: bubbles, blobs, plain, chalk, skyline, cork, ruled | unit | app/tests/visuals.test.ts | %s gets a two-shade pattern…; patterns differ…; an imported style gets blobs…; leaves the leather notebook alone; a style file can choose a pattern… | green |
| REQ-006 | Pattern shades within 10 of paper | unit | app/tests/visuals.test.ts | %s gets a two-shade pattern close to its paper | green |
| REQ-007 | Circuit: exact chamfered boxes, exact ellipses | unit | app/tests/visuals.test.ts | draws boxes as exact chamfered rectangles…; draws ovals as exact closed ellipses | green |
| REQ-008 | Circuit: H/V traces, corners r ≤ 8, pads | unit + jsdom | app/tests/visuals.test.ts, app/tests/visualsRender.test.ts | routes connectors like circuit traces…; runs a level connector…; leaves the hand-drawn styles their curves; puts pads on map connectors…; defines the via pad… | green |
| REQ-009 | Circuit: bundled pixel font | unit | app/tests/visuals.test.ts | is a circuit look on a very dark blue, with a skyline and its own pixel font | green |
| REQ-010 | Night skyline, two depths, windows ≤ 35% | unit + browser | app/tests/visuals.test.ts | puts pads on map connectors and keeps windows faint | green |
| REQ-011 | Icons switch by click / voice, remembered | unit + browser | app/tests/visuals.test.ts | the Icons switch by voice (5 phrases); does not hear "icons" in ordinary talk | green |
| REQ-012 | Icons replace words on map and canvas | unit + jsdom | app/tests/visuals.test.ts, app/tests/visualsRender.test.ts | icons instead of words (3); shows icons while on and words while off… | green |
| REQ-013 | Switching never changes the board or undo | jsdom | app/tests/visualsRender.test.ts | shows icons while on and words while off, and never changes the board | green |
| REQ-014 | Dictionary covers paths, SWOT, pros & cons | unit | app/tests/visuals.test.ts | turns happy and sad paths into faces; keeps the word after the icon on headings | green |
| REQ-016 | Crisp: exact rounded boxes, curves kept | unit | app/tests/visuals.test.ts | crisp boxes for the tidy styles (4) | green |
| REQ-015 | Scribe prompt unchanged | unit | server/tests/test_partner.py | scribe prompt hash test | green |
| REQ-017 | Plain boxes where the style asks for nothing | unit + jsdom | app/tests/visuals.test.ts, app/tests/visualsRender.test.ts | post-its only where asked…; draws plain boxes where the style asks for nothing | green |
| REQ-018 | Leather: highlighter ring, ≥ 4 colours | unit + jsdom | same | rings a heading in highlighter…; rings headings in highlighter, four colours, in Leather | green |
| REQ-019 | Rambleboard: bubble headings, tail to the title; bubble background | unit + jsdom + browser | same | draws a speech bubble…; puts headings in speech bubbles…; points every bubble's tail at the title…; Rambleboard's page is overlapping speech bubbles… | green |
| REQ-020 | Cork background, pale cards on it | unit + browser | app/tests/visuals.test.ts | the cork is cork-brown with grain… | green |
| REQ-021 | Favicon: speech bubble with R | unit + browser | app/tests/visuals.test.ts | the page's favicon is a speech bubble with an R | green |
| REQ-022 | Desktop shortcut starts what's needed, opens the board | unit + manual | app/tests/visuals.test.ts | the launcher starts only what is not running, then opens the board | green |
| REQ-023 | Chalkboard: bold underlined headings, no box | unit + jsdom + browser | app/tests/visuals.test.ts, app/tests/visualsRender.test.ts | Chalkboard asks for both…; underlines headings in Chalkboard instead of boxing them | green |
| REQ-024 | Chalkboard: items without boxes, except selected | unit + browser | app/tests/visuals.test.ts | hides item outlines, but not while an item is selected | green |
