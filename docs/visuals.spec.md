# Spec: Visual styling (slice 13)

**Tier:** 3
**Status:** accepted (Anouk's brief, 22 Dec 2026)
**Owner:** Anouk
**Last updated:** 2026-12-22 (round 2: headings and backgrounds per style, launcher)

## 1. Summary

Make each built-in style look like one coherent thing, and give the board pictures as well as words.
Each style draws its headings its own way: post-it notes are the Offload Clinic's hallmark,
Leather notebook outlines them in highlighter, Rambleboard puts them in comic speech bubbles, and
the rest keep plain boxes. Each style gets a background that suits it: speech bubbles saying
"Ramble" and "Blah blah" for Rambleboard, a corkboard for the Offload Clinic, one plain colour for
Clean, chalk smudges for Chalkboard, and nothing extra on Leather's ruled page. Cyberpunk drops everything
hand-drawn: blocky retro computer letters, clean straight outlines, lines between ideas routed like
circuit-board traces, and a dark night skyline behind it all. An **Icons** switch swaps words for
emoji where one fits ("happy path" becomes 😊), so a busy board reads at a glance.

## 2. Goals & non-goals

- **Goals**
  - Headings stand out as the main structure of a board (SWOT's four quadrants read as four notes).
  - Each style feels deliberate: fonts, lines, headings and background agree with each other.
  - Cyberpunk reads as a computer screen, not a sketchbook.
  - A person can switch words to icons and back with one click or "Board, icons on".
- **Non-goals**
  - Changing what is on the board. Icons are a way of showing it; the board, the list, the model's
    view of the deck and undo all keep the words.
  - The model choosing icons, custom icon sets or uploaded pictures (later, if the clinic wants it).
  - Animated backgrounds.
  - Changing the Leather notebook look beyond its highlighted headings (Anouk likes it as it is).

## 3. Users

The host at the clinic (Anouk) and the group watching the shared screen on Zoom.

## 4. Scenarios

1. In the Offload Clinic style Anouk says "Board, make this a SWOT". The four headings appear as
   four post-it notes in different colours, pinned to a corkboard, each a narrow strip, slightly
   tilted, with a shadow and a curled corner.
2. Anouk switches to Clean. The page behind the board is one plain colour and the headings are
   plain rounded boxes.
6. In Rambleboard the headings are speech bubbles whose tail points back to the title, and
   faint overlapping bubbles saying "Ramble", "Blah blah" and "Blah blah blah" fill the page.
7. In Leather notebook each heading is ringed with a highlighter pen, a different colour each.
8. Anouk double-clicks the Rambleboard icon on her desktop (a speech bubble with an R). The
   service and the app start, and the board opens in her browser.
3. Anouk switches to Cyberpunk. Letters turn blocky, boxes become clean chamfered rectangles, lines
   from the title to headings run straight with sharp 90° turns like circuit traces, and a dark
   skyline with a few faintly lit windows sits behind the board.
4. The group has rambled for twenty minutes. Anouk clicks **Icons**: "happy path" shows as 😊,
   "sad path" as 😠, "email the client" as "📧 the 🧑‍💼". She clicks again and the words are back.
   Nothing was added to undo.
5. Anouk imports the Offload Clinic style. Its headings are post-its, and its oat paper gets the
   two-shade pattern in its own colours.

## 5. Requirements (EARS)

| ID      | Type        | Statement |
|---------|-------------|-----------|
| REQ-001 | optional    | Where the style asks for post-it headings (`look.heading: 'postit'`, the Offload Clinic), headings (categories) on the map shall be drawn as post-it notes: a filled strip at least twice as wide as it is tall, tilted by at most 2.5° (the same every time for the same heading), with a drop shadow and a curled bottom-right corner. |
| REQ-002 | ubiquitous  | Post-it headings shall take their colours from a set of at least four, in heading order, so the four SWOT headings are four different colours; their text shall be dark enough to read on the note in every style. |
| REQ-003 | state       | While the style is circuit (Cyberpunk), headings shall be drawn as clean chamfered frames instead of post-its. |
| REQ-004 | ubiquitous  | Post-its and the background pattern shall appear in slide pictures, the HTML deck, PNG and the HTML export, as they do on screen. |
| REQ-005 | ubiquitous  | Each style shall show the background that suits it: Rambleboard speech bubbles (REQ-019), any imported style without a pattern soft blobs, Clean one plain colour, Chalkboard chalk smudges, Cyberpunk a skyline, a style asking for `pattern: 'cork'` a corkboard (REQ-020), and Leather notebook only its ruled page. |
| REQ-006 | ubiquitous  | Pattern shades shall stay within 10 (on a 0–255 scale, per channel) of the paper colour, so labels keep their contrast. The corkboard is the exception: it is cork-coloured, and items sit on it as pale cards (REQ-020). |
| REQ-007 | state       | While the style is circuit, boxes shall be exact rectangles with chamfered corners and ovals exact ellipses: no wobble and no overshoot. |
| REQ-008 | state       | While the style is circuit, a line between two ideas (map connectors, process arrows and canvas arrows) shall run only horizontally and vertically, turning through 90° corners of radius at most 8, with a small pad at each end of map connectors. |
| REQ-009 | state       | While the style is circuit, labels, headings and the title shall use Rambleboard's own blocky pixel font (bundled, MIT), falling back to a monospace font. |
| REQ-010 | ubiquitous  | The Cyberpunk background shall be a night skyline: near-black buildings in two depths on a very dark blue, with windows faintly lit in the style's own colours at no more than 35% opacity, the same each time. |
| REQ-011 | event       | When the person clicks **Icons** (or says "Board, icons on" / "Board, icons off" / "Board, words"), the board shall switch between words and icons and remember the choice in this browser. |
| REQ-012 | state       | While icons are on, the map and canvas shall show each word or phrase found in the icon dictionary as its icon (an item's words replaced; a heading keeps its word after the icon). Matching shall be case-insensitive, whole words only, longest phrase first, and shall accept plurals. |
| REQ-013 | ubiquitous  | Switching icons shall not change the board: no op, nothing on the undo stack, and the list view, the model's view of the deck and exported text keep the words. |
| REQ-014 | ubiquitous  | The icon dictionary shall include at least: happy path → 😊, sad / unhappy path → 😠, and the SWOT and pros & cons headings. |
| REQ-016 | state       | While the style is crisp (Clean, and any style file that asks for it), boxes shall be exact rounded rectangles and ovals exact ellipses, the same every time, while connectors stay smooth curves. |
| REQ-015 | ubiquitous  | The scribe's prompt and room-mode capture shall be unchanged by this slice. |
| REQ-017 | ubiquitous  | A style that does not ask for a heading look shall draw headings as plain boxes in the line mode's outline: no post-it, highlighter or bubble. |
| REQ-018 | optional    | Where the style asks for highlighted headings (`look.heading: 'highlight'`, Leather notebook), each heading shall be ringed by a translucent highlighter stroke (at least 8 px wide, at most 60% opacity) round its box, in a highlighter colour from a set of at least four, in heading order. |
| REQ-019 | optional    | Where the style asks for bubble headings (`look.heading: 'bubble'`, Rambleboard), each heading shall be drawn as a comic speech bubble: a rounded rectangle with a curved tail pointing towards the title. Rambleboard's background shall be overlapping comic speech bubbles of various sizes filled with a shade half as far from the paper as other patterns' (they are busier), their outlines and words in the usual darker pattern shade, saying "Ramble", "Blah blah" or "Blah blah blah" (the last nearly square, its three words stacked). |
| REQ-020 | optional    | Where the style asks for `pattern: 'cork'`, the background shall be a corkboard: a cork-brown base with darker and lighter grains, the same every time, and items shall have a pale card fill so they read on it. |
| REQ-023 | optional    | Where the style asks for underlined headings (`look.heading: 'underline'`, Chalkboard), each heading shall be its bold word with a chalk line under it the width of the word: no box. |
| REQ-024 | optional    | Where the style asks for boxless items (`look.boxless`, Chalkboard), items shall have no outline round them, except while selected. |
| REQ-021 | ubiquitous  | The app's favicon shall be a speech bubble with the letter R in it. |
| REQ-022 | event       | When Anouk opens the Rambleboard shortcut on the desktop (icon: the R speech bubble), the service and the app shall start if they are not already running, and the board shall open in the browser. |

## 6. Contract

- `Look.heading?: 'postit' | 'highlight' | 'bubble' | 'underline'` (unset: plain boxes), `Look.boxless?: true` and `pattern` adds
  `'bubbles'` and `'cork'`; `rough.ts` keeps the heading mode with `setHeadings` / `headingsFor(look)`.
- `scripts/start-rambleboard.ps1` starts what is not running and opens the board;
  `scripts/install-shortcut.ps1` puts the shortcut on the desktop with `app/public/rambleboard.ico`.
- `Look` gains `crisp?: true` (exact rounded boxes, curves kept), `circuit?: true` and `pattern?: 'blobs' | 'facets' | 'chalk' | 'skyline' | 'none'`; both
  go through `validTheme` like the other looks. A style file may set them.
- `backdropCss(theme)`: the background as CSS for `main` and the deck's `.frame`. Always emitted
  (the default style too), so imported styles get one.
- `rough.ts` line modes: `hand` (default), `sketch` (Leather), `circuit`. `connector()` and the
  shape paths follow the mode.
- `postIt(w, h, seed)`: the note's paper, curl and tilt.
- `iconize(text)` and `iconHeading(text)` in `iconWords.ts`.

## 9. Non-functional

- Readability: pattern shades within 10 of paper per channel (REQ-006); window glow ≤ 35% opacity.
- Performance: patterns are static CSS images; no extra frames are drawn.
- Licence: the pixel font is drawn for this project (no Commodore ROM or other font copied).

## 10. Risks

- A pixel font is harder to read from across a Zoom screen. Mitigation: the font is chunky
  (double-width strokes) and Cyberpunk is optional; the clinic style is Offload Clinic.
- Emoji depend on the computer's emoji font. Windows 11 and macOS both have one.

## 11. Definition of Done

- [x] All REQ-* covered by tests (REQ-004 and REQ-010's look checked by eye in the browser).
- [x] `npm test`, `tsc` and the server tests pass; the scribe prompt hash is unchanged.
- [x] README and `docs/dry-run.md` mention post-its, patterns and the Icons switch.
- [ ] Anouk has looked at each style and the Icons switch and is happy with them.

## 13. Out of scope / follow-ups

- The partner proposing an "icon pass" as a suggestion chip.
- Icons in the list view and in PowerPoint's editable text.
