# Traceability: graph boards (slice 14)

| Req ID  | Requirement (short) | Test level | Test file | Test name | Status |
|---------|---------------------|------------|-----------|-----------|--------|
| REQ-001 | link #A -> #B "label" makes a relation; aliases; exact text | unit | app/tests/graph.test.ts | links two items with a label…; accepts aliases…; accepts an item named by its exact text… | green |
| REQ-002 | Refuse self, item↔shape, unknown, repeats; B→A differs; label later | unit | app/tests/graph.test.ts | refuses self-links…; keeps labels short; refuses a text that several items share | green |
| REQ-003 | also #A in "Cat": extra membership, refuse duplicates, max 8 | unit | app/tests/graph.test.ts | adds a membership…; refuses a category…; stops at eight…; parses also… | green |
| REQ-004 | Only people remove relations and memberships | unit | app/tests/graph.test.ts | the model is refused; a person can remove both | green |
| REQ-005 | Remove / merge / move / heading rename keep them consistent | unit | app/tests/graph.test.ts | removing an item…; merging hands…; moving into an extra category…; renaming a heading… | green |
| REQ-006 | Map: item drawn once, nothing jumps | jsdom | app/tests/graphRender.test.ts | draws a shared item once…; draws a relation…moves nothing | green |
| REQ-007 | Membership: dashed line in the heading's colour | jsdom + browser | app/tests/graphRender.test.ts | draws a shared item once, with a dashed line… (colour checked in the browser) | green |
| REQ-008 | Relation: curve, arrowhead, label pill | jsdom + browser | app/tests/graphRender.test.ts | draws a relation as a curve with an arrow and its label… | green |
| REQ-009 | Graph template: menu, wire, voice | unit + jsdom | app/tests/graph.test.ts, app/tests/graphRender.test.ts | is a template you can pick or ask for; lays the board out as a graph… | green |
| REQ-010 | Deterministic, no overlaps, shared members between their groups | unit | app/tests/graph.test.ts | is the same every time; keeps boxes apart; puts an item in two blocs between them… | green |
| REQ-011 | Adding one item moves others ≤ 120 | unit | app/tests/graph.test.ts | moves what is already there only a little… | green |
| REQ-012 | Scribe and partner see memberships and relations | unit | app/tests/graph.test.ts | in the board text the scribe gets; in the deck text the partner gets… | green |
| REQ-013 | Both prompts teach link and also | unit + live | server/tests/test_graph.py, server/tests/test_partner.py | both prompts teach…; the scribe links only what was said; only people remove relations; scribe prompt hash (changed on purpose) | green (live check: Ollama, 3 speeches + 1 partner instruction) |
| REQ-014 | List: item under each heading, one tick, relations under source | jsdom | app/tests/graphRender.test.ts | shows a shared item under each heading… | green |
| REQ-015 | Export and slides carry them | unit + browser | app/tests/graph.test.ts | the export lists a shared item under each heading… (slide pictures are the map SVG) | green |
| REQ-016 | Old boards open unchanged | unit | app/tests/graph.test.ts | open with no relations or memberships | green |
| REQ-017 | Canvas links untouched | unit | app/tests/graph.test.ts, app/tests/canvas.test.ts | link S1 -> S2 still makes a canvas link…; canvas suite | green |
| NFR     | Graph layout of 80 nodes < 60 ms | perf (best of 3) | app/tests/graph.test.ts | lays out 80 nodes in under 60 ms (≈ 9 ms alone) | green |
| DOD-4   | Anouk tries it in the dry run | manual | docs/dry-run.md | Connections (slice 14) | not-run |
