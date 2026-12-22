# Spec: Clearer cards, and dragging things about (slice 15)

**Tier:** 3
**Status:** accepted (Anouk, 23 Dec 2026)
**Owner:** Anouk
**Last updated:** 2026-12-23

## 1. Summary

Two things people expected and didn't get. **Cards**: asking for one in plain words often made a
list item instead, the new card was blank for about 20 seconds, it was lost if you changed slide
meanwhile, and it threw you onto the white Canvas page. **Arranging**: apart from cards and canvas
shapes, nothing could be moved by hand. This slice fixes the first and adds dragging for map items,
headings and list rows.

## 2. Goals & non-goals

- **Goals:** ask for a card in ordinary words and see it being made; have it arrive on the slide it
  was asked for; move and resize it by its edges; put items and headings where they make sense.
- **Non-goals:** dragging the title; dragging several things at once; the model moving anything;
  dragging headings in the column and step layouts (reorder them in the list); changing how the
  Hierarchy lays itself out.

## 3. Requirements (EARS)

### Asking for a card

| ID | Statement |
|---|---|
| REQ-001 | When someone says "Board," then create/make/add/draw/build/generate/new/show me + "card" + about/on/for/of/showing/explaining/how…, the system shall make a card of what follows. |
| REQ-002 | When someone says "Board, animate X", or asks to create/make/draw/build/generate an animation or explainer of X, the system shall make a card of it. |
| REQ-003 | When someone says "Board, new card" (or create/make/add a card) with no subject, the system shall open the card box. |
| REQ-004 | When a person types "Board, …" (with the comma), the system shall treat it as said to the board, without needing ">". |
| REQ-005 | When a person types, or says with push-to-talk, a request that names a card outright ("create a card explaining X"), the system shall make the card even without "Board,". In room mode it shall stay talk. |
| REQ-006 | Phrases that only contain the word card ("add a card reader", "Board meeting notes", "Board: too many meetings") shall not make a card or be taken as said to the board. |
| REQ-007 | The **Card…** button shall open a box with a field, example requests and the ready-made cards. |

### While it is made, and where it goes

| ID | Statement |
|---|---|
| REQ-010 | While a card is being made, it shall show "drawing…" and the seconds so far, from the first frame. |
| REQ-011 | When a card is ready or has failed, the system shall deliver it to the slide it was asked from, open or not, and to that slide's picture in the deck. |
| REQ-012 | Undo and redo shall never bring back a card that is still "drawing" when its result has arrived; a card taken off meanwhile shall stay off. |
| REQ-013 | If the page was reloaded while a card was being made, the card shall say so and offer **Try again**. |
| REQ-014 | Cards shall show over the Map as well as the Canvas. Asking for one from the List shall open the Map; from the Map or Canvas the view shall not change. |
| REQ-015 | While cards are on the Map, the map shall fit itself into the space they leave, when that is at least a third of the view. |
| REQ-016 | A new, empty slide shall open in the Map view. |
| REQ-017 | In the deck, cards shall sit on the slide's drawing when it has one, and otherwise on its map. |

### Moving and resizing cards

| ID | Statement |
|---|---|
| REQ-020 | When a person drags any edge or corner of a card, the system shall resize it from that side (at least 240 x 160); the opposite side shall stay put. |
| REQ-021 | When a person drags a card's title bar, the system shall move it; part of the bar shall always stay within reach. |
| REQ-022 | A drag shall keep working when the pointer passes over the card's own contents. |

### Dragging on the map

| ID | Statement |
|---|---|
| REQ-030 | When a person drags an item in the Mind map, Graph or Hierarchy and drops it in open space, it shall stay there relative to its heading, with what sits under it. |
| REQ-031 | When a person drags a heading there, it shall stay where it is dropped and its items shall come along, on the outer side of it. |
| REQ-032 | When an item is dropped in a heading's column (Mind map) or on another heading, the system shall file it there at that place in the order. While dragging, a line or outline shall show where it would go. |
| REQ-033 | In the column layouts an item shall go to the nearest column and place; in Process and Timeline, to the nearest step. |
| REQ-034 | A placement shall survive new items, reloads and the deck file, and be kept per layout. Items nobody moved shall not jump because of it. |
| REQ-035 | Every drag shall be one undo step. Right-click shall offer **Put it back** on a moved label and **Tidy the map** when anything has been moved. |
| REQ-036 | A press without movement shall still only select. |
| REQ-037 | If the model tries to place or reorder anything, the system shall refuse. |
| REQ-038 | While something is being dragged, changes arriving on the board shall not move it or the view. |

### Dragging in the list

| ID | Statement |
|---|---|
| REQ-040 | When a person drags a list row, the system shall put the item, and what is under it, before the row it is dropped above, at that row's level, or last under the heading. |
| REQ-041 | When a person drags a heading in the list, the system shall reorder the headings. |
| REQ-042 | If an item is dropped inside its own branch, or would go deeper than 5 levels, then nothing shall change. |

## 4. How it is kept

`Board.pins[layout][ref]`: a heading's place on the map, or an item's place relative to its
heading. Order is the order of `Board.items` and `Board.categories`, as before. New ops, people
only and never parsed from text: `pin`, `tidy`, `order`, `catorder`.

## 5. Definition of Done

- [x] Every REQ covered in `arrange.traceability.md`, all tests green, type check and build clean.
- [x] Checked in the browser: a card made and delivered to a slide that was left; edges dragged;
      items and headings dragged on the map and in the list.
- [ ] Anouk has tried it.
