# Traceability: Clearer cards, and dragging things about (slice 15)

Tests: `app/tests/arrange.test.ts` (A), `app/tests/arrangeRender.test.ts` (R). "Browser": tried with a real mouse and the live model, 23 Dec 2026.

| Req | Verified by | Status |
|---|---|---|
| REQ-001..REQ-006 | A "asking for a card"; browser (typed request) | green |
| REQ-007 | Browser | green |
| REQ-010 | R "says it is drawing"; browser | green |
| REQ-011 | A "delivering a card"; browser (slide left while drawing) | green |
| REQ-012, REQ-013 | A "delivering a card" | green |
| REQ-014, REQ-016 | Browser | green |
| REQ-015 | A "room for cards"; browser | green |
| REQ-017 | A "cards in the deck"; browser (picture updated) | green |
| REQ-020, REQ-021 | A "card edges", R "resizes from an edge"; browser | green |
| REQ-022 | R (class set while dragging); browser (computed style only: the test tool can't release over a frame) | green |
| REQ-030, REQ-031, REQ-034 | A "places that stay", R "dragging on the map"; browser (after a reload too) | green |
| REQ-032, REQ-033 | A "where a drop goes", R "reorders in the column"; browser (mind map) | green |
| REQ-035 | A (undo, tidy), R (undo); browser (right-click entries) | green |
| REQ-036, REQ-037, REQ-038 | A, R | green |
| REQ-040, REQ-041 | A "reordering", R "dragging in the list"; browser | green |
| REQ-042 | A "refuses a loop" | green |
| REQ-050 | V (`visualAsk.test.ts`) "said in several breaths"; browser with the live model (phrases fed in, not a microphone) | green |
| REQ-051 | V "knowing an animation is wanted"; browser with the live model | green |
| REQ-052 | V "suggestions with a choice"; browser (clicked) | green |
| REQ-053 | V "long steps wrap"; ticks and labels: browser only | green |
| REQ-054 | V "every colour", "a numbered repeat"; browser | green |
| REQ-055 | V "an animation mentioned" | green |
| REQ-056 | V "cannot stretch a card", server `test_card_cut_off`; browser | green |
| DoD: Anouk has tried it | Anouk, 23 Dec 2026 | green |
