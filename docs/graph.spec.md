# Spec: Graph boards (slice 14)

**Tier:** 3
**Status:** accepted (Anouk, 22 Dec 2026)
**Owner:** Anouk
**Last updated:** 2026-12-22

## 1. Summary

Today the mind map is a tree: every item sits in one category, under at most one other item. Real
thinking is a graph. Concepts relate to each other in named ways ("the API **uses** the cache",
"Manager **inherits** from Person"), and things belong to several groups at once (Germany is in the
EU, NATO and the UN). This slice lets the board hold both: **relations** (labelled, directed lines
between any two items) and **memberships** (an item in more than one category, drawn once). The
mind map and every other map layout draw them on top of their usual layout, and a new **Graph**
view lays the board out like Obsidian's graph, so clusters and shared members show.

## 2. Goals & non-goals

- **Goals**
  - Say or type that two items are related, with a label, and see the line appear.
  - Say or type that an item also belongs to another category, and see it joined to that heading too.
  - A Graph view that shows the board's structure as a network, items with several memberships
    sitting between their groups.
  - The scribe and the partner pick relations and memberships up from talk; people can type them.
- **Non-goals**
  - Relations between items on different slides.
  - Relations between a map item and a canvas shape (the canvas keeps its own links).
  - Dragging nodes about in the Graph view. (Added later, in slice 15: [arrange.spec.md](arrange.spec.md).)
  - Relation types with meaning (the label is text; "inherits" has no special drawing).

## 3. Users

The host (Anouk) running the Offload Clinic on Zoom, and members whose topics are networks: tools
that use each other, people in several groups, countries in several blocs.

## 4. Scenarios

1. Room mode. A member says "the newsletter uses the same mailing list as the shop". The scribe
   adds both items if they're new, then `link #4 -> #6 "uses"`. A curved line with an arrow and the
   word "uses" draws in between them on the mind map.
2. Typed. Anouk types `also #3 in "NATO"`. Germany stays where it is under EU; a thin dashed line in
   NATO's colour draws from Germany to the NATO heading. The list shows Germany under both.
3. Anouk says "Board, show this as a graph". The board relays itself out: headings spread apart,
   members cluster round them, and Germany, in three blocs, sits between EU, NATO and UN.
4. Anouk adds one more item in the Graph view. It appears near its heading; everything else
   shifts only a little.
5. The scribe hears "Manager inherits from Person" when both are on the board:
   `link #8 -> #2 "inherits from"`.
6. Anouk removes a wrong relation by typing `remove R2`, and a wrong membership with
   `remove #3 from "UN"`. The model cannot do either.

## 5. Requirements (EARS)

| ID      | Type        | Statement |
|---------|-------------|-----------|
| REQ-001 | event       | When a line `link #A -> #B "label"` names two items on the board (by id, by an alias created earlier in the same reply, or by their exact text in quotes when exactly one item has it), the system shall add a relation `R<n>` from A to B with the label (optional, at most 30 characters). The label may be left out. |
| REQ-002 | unwanted    | If a relation would join an item to itself, join an item to a canvas shape, or repeat an existing A→B relation that already has a label, then the system shall refuse it and change nothing. Repeating an unlabelled A→B with a label adds the label. B→A is a different relation. |
| REQ-003 | event       | When a line `also #A in "Category"` names an item, the system shall make the item a member of that category as well (creating the heading if needed), keeping its own category, place and children. If the item is already in that category, the system shall refuse and change nothing. An item may be in at most 8 categories. |
| REQ-004 | unwanted    | If the model tries to remove a relation (`remove R2`) or a membership (`remove #3 from "UN"`), then the system shall refuse; people can do both. |
| REQ-005 | ubiquitous  | Relations and memberships shall follow their items: removing an item removes its relations (their ids then refused as gone); merging an item hands its relations and memberships to the item it merges into (dropping any that would join that item to itself or repeat one it has); moving an item into one of its extra categories makes that its own category and drops the duplicate membership; renaming a heading keeps the memberships. |
| REQ-006 | state       | While the board is shown as a mind map or any other map layout (templates, hierarchy), each item shall be drawn once, in its own category's place, and nothing already on the map shall move because a relation or membership was added. |
| REQ-007 | ubiquitous  | On the map, a membership shall be drawn as a thin dashed line from the item to the extra heading, in that heading's colour. |
| REQ-008 | ubiquitous  | On the map, a relation shall be drawn as a curved line with an arrowhead at its target and its label at its middle on a paper-coloured pill, in a style distinct from the tree's lines. It draws in once both its items are on the map. |
| REQ-009 | event       | When the board's template is set to **Graph** (menu, `template "graph"`, or "Board, show this as a graph"), the map shall lay the board out as a force-directed graph: the title, headings and items as nodes; lines for membership (own and extra categories), nesting and relations. |
| REQ-010 | ubiquitous  | The Graph layout shall be deterministic (the same board gives the same picture), keep boxes from overlapping, and place an item with several memberships closer to its headings than to any heading it is not in. |
| REQ-011 | event       | When one item is added in the Graph view, no node already there shall move more than 120 units (about one box width). |
| REQ-012 | ubiquitous  | The board shown to the scribe and the partner shall list each item's extra categories and every relation with its id, so they can use and avoid repeating them. |
| REQ-013 | ubiquitous  | The scribe's and the partner's instructions shall include `link #A -> #B "label"` and `also #A in "Category"`, with the rule that they are used only when the speech says so (scribe) or the board's content shows it (partner). |
| REQ-014 | ubiquitous  | The list view shall show an item under each heading it belongs to (marked "also" under the extra ones) as the same item: ticking it in one place ticks it everywhere. Each relation shall show under its source item as "label → target text". |
| REQ-015 | ubiquitous  | The HTML export, the text the deck carries and the slide pictures shall include relations and memberships. |
| REQ-016 | ubiquitous  | Boards and decks saved before this slice shall open unchanged, with no relations or memberships. |
| REQ-017 | ubiquitous  | Canvas links (`link S1 -> S2`) shall work exactly as before and never appear on the map; relations never appear on the canvas. |

## 6. Contract

- `Item.also?: string[]`: extra category keys (never the item's own `category`).
- `Board.relations: Relation[]` with `{ id: 'R<n>', from: '#a', to: '#b', label: string, createdBy }`
  and `Board.nextRelation`. `upgradeBoard` fills both for old boards.
- Wire format: `link #A -> #B ["label"]` (the `link` verb already exists for shapes; item refs make
  it a relation), `also #A in "Category"`. Person only: `remove R2`, `remove #3 from "Category"`.
- Templates gain `graph` (shape `graph`); `graphLayout(board, previous?)` is pure: given the same
  board and previous positions it returns the same positions.
- Model view (`boardText`): `#3 [EU; also NATO, UN] Germany` and a `Relations:` block with
  `R1 #3 -> #5 "uses"`.

## 7. Architecture

`board.ts` applies the new ops and keeps relations and memberships consistent through remove,
merge, move and heading renames. `render.ts` draws membership and relation lines in their own layer
between the tree's lines and the nodes, for every map layout, and asks `graphLayout` for positions
when the template is `graph`. The Graph layout runs a fixed number of steps of a spring model
(repulsion between all nodes, springs along lines, a gentle pull to the centre, then overlap
removal), seeded from the previous positions so additions don't scramble the picture. The list,
export and model text read the same fields.

## 9. Non-functional

- Performance: the Graph layout of 80 nodes takes under 60 ms; frame times as before (slice 0 budget).
- Readability on Zoom: relation labels at least 13 px, on a pill so lines never cross the words.
- Safety: the model still never removes; relations to stale ids are refused.

## 10. Risks

- Busy maps: many relations make a mind map hard to read. Mitigation: relations are thin, dashed
  memberships fainter still, and the Graph view exists for link-heavy boards.
- Three weeks before the clinic. Mitigation: built on a branch; merged only after the dry run.
- The scribe over-linking. Mitigation: the prompt says link only when the speech says how two
  things connect; anything wrong is one `remove R2` away.

## 11. Definition of Done

- [x] All REQ-* covered by tests (looks checked in the browser).
- [x] `npm test`, `tsc`, the build and the server tests pass; the scribe prompt hash updated on purpose.
- [x] README, CONTEXT and `docs/dry-run.md` describe relations, memberships and the Graph view.
- [ ] Anouk has tried it in the dry run.

## 13. Out of scope / follow-ups

- Relations across slides; relations to canvas shapes.
- Clicking a node in the Graph view to highlight its neighbours.
- PowerPoint: relations appear in the slide picture; editable native connectors later.
