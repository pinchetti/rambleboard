# Spec: the thinking partner (slice 12)

**Tier:** 3 (several modules, a new UI surface, a new model path)
**Status:** built, awaiting a live-model check (22 Dec 2026)
**Owner:** Anouk
**Last updated:** 2026-12-22

## 1. Summary

On 22 Dec Rambleboard was tried for a strategy session. It took dictation well, but it was not a thinking partner: it could not reorganise a long list or compare ideas across slides. The scribe model sees only the open slide, is told "never invent", and has no slide or suggestion operations. This slice adds a second path, the **partner**: a stronger model that sees the whole deck, may write marked synthesis (themes, comparisons, lenses), can make slides and copy items to them, and proposes restructures as **suggestion chips** that change nothing until a person accepts. The scribe path (room, presenter, shapes) stays as it is, because the 14 Jan clinic depends on it.

## 2. Goals and non-goals

**Goals**
- "Board, compare the ideas on slide 1: common themes and differences" gives real themes and differences, on a new or the current slide.
- Rambling something with a clear shape (pros and cons, a SWOT, a long list) brings up a chip such as "Looks like pros and cons. Restructure?"; the board doesn't move until someone accepts.
- Every partner change is validated, marked as the model's where it is the model's own thinking, and undoable.
- Room-mode capture behaves exactly as before.

**Non-goals**
- No change to the scribe prompt, model, token limit or room batching.
- No local file, shell or tool access for any model. No web search in this slice (see 13).
- The model still never removes anything.
- No ghost-item suggestions (`suggest "Invoices" in "Admin"` from spec section 4 stays after 14 Jan).

## 3. Users

- **Anouk, presenting or thinking alone:** talks or types, says "Board, …" to ask for analysis, clicks or says yes to chips.
- **Clinic members (room mode):** never see the board move because of the partner unless the host asked or accepted.

## 4. Scenarios

1. **Compare across slides.** Slide 1 has eight ideas. On slide 2 Anouk says "Board, compare the ideas on slide 1: common themes and differences". The partner, seeing the whole deck, writes `category "Common themes"`, three `insight` lines, `category "Differences"`, three more. They write themselves in, italic with a ✦ marker. `Z` takes them out one at a time.
2. **New slide.** "Board, put the money ideas on their own slide." The partner writes `slide Pnew1 "Money ideas"` then `copy P1#2 P1#5 to Pnew1`. A new slide opens after slide 1 with copies of the two items. Undo removes the copies, then the empty slide, and goes back.
3. **Lenses.** "Board, look at the newsletter idea through a few lenses." The partner writes `lens #4 "swot"`, insights filed in Strengths/Weaknesses/…, then `lens #4 "proscons"` and its insights. Each lens is its own slide, made from item #4 (which links to the first).
4. **Proactive chip.** Anouk types or rambles "the upside is it's cheap… the downside is the time… another plus…". After a pause, a chip appears: "Looks like pros and cons. Restructure?" Nothing else changes. She clicks it (or says "Board, yes"); the partner switches the template and files the items. × dismisses it.
5. **Explainer from data.** "Board, show the three options as a comparison chart." The partner writes `card "Bar chart: Option A 3 days, B 5 days, C 2 days…"`; the usual sandboxed card appears.
6. **Clinic intake (unhappy path guard).** Room mode, ten minutes of intake. Room batches go to the scribe exactly as before; a proactive partner look runs in its own lane and can only add chips. A member saying "yes" accepts nothing.

## 5. Requirements (EARS)

| ID | Type | Statement |
|---|---|---|
| REQ-001 | ubiquitous | The scribe path (`/api/ops`, its prompt, model, token limit, room batching every ≥4 s) shall be unchanged. |
| REQ-002 | ubiquitous | The partner shall use its own model setting (`PARTNER_MODEL`, default `claude-sonnet-5-5`) and a token limit of at least 4000. |
| REQ-003 | event-driven | When a "Board, …" instruction is heard or typed and the partner is on, the system shall send it to the partner, with the whole deck as text and the recent conversation. |
| REQ-004 | ubiquitous | The deck text shall list every slide in order with its number, id, title and template, and each board slide's categories, items (with nesting, ticks and insight marks) and canvas labels; the open slide shall be marked and its items unqualified (`#3`), other slides' items qualified (`P1#3`). |
| REQ-005 | event-driven | When the partner writes `slide [PnewN] "Title"`, the system shall add a slide after the open one, titled, marked as made by the model, and open it; later lines apply to it. |
| REQ-006 | event-driven | When the partner writes `copy REF… [to P2] [in "Category"]`, the system shall open the target slide (default: the open one) and add a copy of each item there, through the Store. |
| REQ-007 | event-driven | When the partner writes `rename category "Old" "New"`, the system shall rename that heading on the open slide, keeping its items. |
| REQ-008 | event-driven | When the partner writes `insight "text" in "Category"` (or `under #N`), the system shall add an item marked as the model's synthesis; it shall be drawn italic with a ✦ marker in the map, list and exports. |
| REQ-009 | event-driven | When the partner writes `lens REF "template"`, the system shall add and open a slide titled "<item>: <template name>", laid out as that template, made from the item's slide; the item shall link to it if it links nowhere yet. |
| REQ-010 | event-driven | When the partner writes `suggest "text"`, the system shall show a chip with that text and change nothing else. |
| REQ-011 | event-driven | When a person clicks a chip or says "Board, yes" (or, in push-to-talk, a bare "yes"/"do it"/"go ahead"), the system shall send the partner "The host accepted: <text>. Do it now." and remove the chip. |
| REQ-012 | event-driven | When a person clicks a chip's × or says "Board, no", the system shall remove the newest chip and do nothing else. |
| REQ-013 | event-driven | When the partner writes `card "prompt"`, the system shall request a card through the existing sandboxed card path. |
| REQ-014 | ubiquitous | Every partner op that changes a board shall go on that board's undo stack; undoing past the start of an empty slide the model made shall remove that slide and open the slide it was made from. |
| REQ-015 | unwanted | If the partner writes `remove`, an unknown verb, or a stale or unknown id, then the system shall refuse that line, log it, and apply the rest. |
| REQ-016 | unwanted | If the scribe (Haiku) writes a partner-only verb (`slide`, `copy`, `insight`, `lens`, `suggest`, `card`, `rename category`), then the system shall refuse it. |
| REQ-017 | state-driven | While proactive suggestions are on, when at least 3 phrases have been heard since the partner last looked, 5 s have passed with no new speech and 45 s have passed since its last look and no chip is showing, the system shall ask the partner for a suggestion in its own lane, without delaying scribe calls. |
| REQ-018 | unwanted | If a proactive reply contains anything but `suggest` lines, then the system shall refuse those lines; at most one chip shall come from one proactive reply. |
| REQ-019 | event-driven | When a slide is opened, the system shall clear the chips. |
| REQ-020 | ubiquitous | The partner request shall carry no tools; the model's only outputs are op lines and, through `card`, sandboxed HTML. |
| REQ-021 | unwanted | If the partner is off (`RB_PARTNER=off`, or the service reports no partner), then "Board, …" instructions shall go to the scribe's directed mode as before. |
| REQ-023 | event-driven | When a person picks Partner or Scribe in the toolbar's Board menu, or says "Board, partner mode" / "Board, scribe mode", the system shall send later "Board, …" instructions to that model, stop proactive looks in scribe mode, and keep the choice in the browser. |
| REQ-022 | ubiquitous | The partner's usage shall be logged with the scribe's (kind `partner`) and counted in the cost per hour. |

## 6. Contract

**`POST /api/partner`** (local service)
- Body: `{ trigger: "directed" | "pause", deck: string, earlier: string, instruction?: string, voice?: string }`.
- Response: `text/plain` stream of op lines; errors in-band as `# error: …` (same as `/api/ops`).
- 400 for an unknown trigger or a directed call without an instruction.

**Partner wire format** (one per line, besides the scribe's `add`, `category`, `move`, `rename`, `merge`, `tick`, `untick`, `title`, `template`, `node`, `label`, `link`):
```
slide Pnew1 "Common themes"
copy P1#2 P1#5 to Pnew1 in "Money"
rename category "Misc" "Admin"
insight "Most ideas need volunteers' time" in "Common themes"
lens P1#4 "swot"
suggest "Looks like pros and cons. Restructure?"
card "Comparison matrix: ..."
```

## 7. Architecture

```
Brain ── room/presenter/shapes ──► /api/ops (scribe, Haiku)  ──► LineStream ──► Store
   └──── "Board, …" / accepted chip ─► /api/partner (Sonnet) ──► PartnerStream ─┬► Store (board ops, insights)
   └──── pause (own lane) ──────────► /api/partner (pause)    ──► chips only     ├► DeckSession (slide, copy, lens)
                                                                                 ├► Chips (suggest)
                                                                                 └► Cards (card)
```

- `deckText` (app) builds the deck text; `PartnerStream` (app) parses partner lines and routes them; `Chips` (app) holds the suggestions.
- `DeckSession` gains `addFromModel`, `undo` (which can remove an empty model slide) and a way to read any slide's board.

## 8. Data model

- `Item.synth?: true`: the model's own synthesis (insight).
- `Page.madeBy?: 'model'`.
- Chips are not saved; they live for the open slide.

## 9. Non-functional

- Scribe latency unchanged (room batch first line ≤ 1.6 s as measured in December).
- Partner directed call: first visible line ≤ 6 s typical.
- Proactive looks: at most one every 45 s; cost logged.
- Deck text capped at 16,000 characters (oldest slides summarised to titles first).

## 10. Risks

1. **Clinic regression.** Mitigated by REQ-001, REQ-016, the separate lane (REQ-017) and the switch to turn proactive suggestions off.
2. **Sonnet latency for simple directed commands** ("Board, tick invoices"). Acceptable; `RB_PARTNER=off` restores the old path for the clinic if the dry run says so.
3. **The model invents.** Insights are visibly marked and undoable; facts stay with the scribe's "never invent".
4. **Chip noise in a live room.** Proactive suggestions have a toolbar switch and a 45 s floor.

## 11. Definition of Done

- [x] REQ-001…023 covered by tests (`npm test` in `app/`, `pytest server/tests`), all green.
- [x] README, `docs/spec.md` (slice 12), `CONTEXT.md` and `docs/dry-run.md` updated.
- [ ] Manual: ramble a list on slide 1; on slide 2 "Board, compare the ideas on slide 1: common themes and differences" gives real themes; rambling pros and cons brings up a chip.
- [ ] `docs/dry-run.md` still passes.

## 12. Open questions

None blocking. Whether to keep the partner on for the clinic's directed commands is decided at the dry run (switch: `RB_PARTNER`).

## 13. Out of scope / follow-ups

- Web lookup through Anthropic's server-side web search tool.
- Background patterns for each built-in style (optional; only if time allows).
- Instant chip actions that skip the second model call.
