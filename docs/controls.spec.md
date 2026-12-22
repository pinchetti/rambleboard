# Spec: Controls that match the style (slice 16)

**Tier:** 2
**Status:** accepted (Anouk's brief and four reference pictures, 23 Dec 2026)
**Last updated:** 2026-12-23

## 1. Summary

The buttons and menus round the board were plain white in every style. Each style gets controls
that belong to it, and every button that can have an icon has one.

## 2. Requirements

| ID | Statement |
|---|---|
| REQ-001 | Every toolbar, sidebar and input button shall show an icon beside its words, and every toolbar menu too. The words stay, so nothing has to be guessed, and icon and words are one button. |
| REQ-002 | In Chalkboard, buttons shall be sticks of chalk lying on a wooden ledge: different colours, lit from above and darker towards the bottom edge so they look round, one end worn or broken, no two alike. |
| REQ-003 | In Cyberpunk, a button with an icon shall be a glowing diamond with the words beside it between two lines; other controls shall be frames with the top right and bottom left corners cut off. Pink marks what is on, green saves and exports, red empties. |
| REQ-004 | In the Offload Clinic style (corkboard), controls shall be a mid-century brass panel: round buttons with the words beside them; the one that is on is lit. |
| REQ-005 | Rambleboard shall use speech bubbles, Leather notebook stitched leather tags with gold for on, Clean flat controls. Any other style shall use its own colours. |
| REQ-006 | The controls shall follow from the look a style already has, so saved decks and imported styles get them; a style file may choose with `look.controls`. |
| REQ-007 | Words on controls shall have a contrast of at least 4.5 to 1. |
| REQ-008 | Keyboard focus shall be visible in every style. What a button does, its tooltip and its shortcut shall not change. |
| REQ-009 | Exports shall not carry the controls: they have none. |

## 3. How it is kept

`Look.controls?: 'plain' | 'bubble' | 'clean' | 'chalk' | 'neon' | 'leather' | 'panel'`.
`controls.ts` picks the set (`controlsOf`) and puts icons on buttons (`dress`); `controls.css` draws
the sets under `body[data-controls=…]`.

## 4. Definition of Done

- [x] Tests (`app/tests/controls.test.ts`), type check and build pass; each style looked at in the browser.
      Contrast is tested for chalk; the other sets were checked by eye.
- [ ] Anouk is happy with each style's controls.
