# Spec: Visual styling (slice 13)

**Tier:** 3
**Status:** accepted (Anouk's brief, 22 Dec 2026)
**Owner:** Anouk
**Last updated:** 2026-12-22

## 1. Summary

Make each built-in style look like one coherent thing, and give the board pictures as well as words.
Headings become post-it notes. Every style except Leather notebook (which already has its ruled
page) gets a quiet two-shade abstract pattern behind the board. Cyberpunk drops everything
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
  - Changing the Leather notebook look (Anouk likes it as it is).

## 3. Users

The host at the clinic (Anouk) and the group watching the shared screen on Zoom.

## 4. Scenarios

1. Anouk says "Board, make this a SWOT". The four headings appear as four post-it notes in
   different colours, each a narrow strip, slightly tilted, with a shadow and a curled corner.
2. Anouk switches to Clean. The page behind the board shows soft facets in two shades of grey-white;
   labels are as easy to read as before.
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
| REQ-001 | ubiquitous  | Headings (categories) on the map shall be drawn as post-it notes: a filled strip at least twice as wide as it is tall, tilted by at most 2.5° (the same every time for the same heading), with a drop shadow and a curled bottom-right corner. |
| REQ-002 | ubiquitous  | Post-it headings shall take their colours from a set of at least four, in heading order, so the four SWOT headings are four different colours; their text shall be dark enough to read on the note in every style. |
| REQ-003 | state       | While the style is circuit (Cyberpunk), headings shall be drawn as clean chamfered frames instead of post-its. |
| REQ-004 | ubiquitous  | Post-its and the background pattern shall appear in slide pictures, the HTML deck, PNG and the HTML export, as they do on screen. |
| REQ-005 | ubiquitous  | Every style without a ruled page shall show an abstract background pattern in two shades of its paper colour: Rambleboard and any imported style soft blobs, Clean facets, Chalkboard chalk smudges, Cyberpunk a skyline. |
| REQ-006 | ubiquitous  | Pattern shades shall stay within 10 (on a 0–255 scale, per channel) of the paper colour, so labels keep their contrast. |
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

## 6. Contract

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
