# Rambleboard: spec

*v0.2, 19 Dec 2026. Status: proposal. First live use: a small-business clinic on Zoom, Thursday 14 January 2027.*

**One line:** people talk, and a whiteboard draws itself: lists and mind maps from what the group says, an architecture diagram from what the presenter says and sketches, with every word and line animating in as if drawn by hand.

**The promise:** *ramble for ten minutes, leave with a clear map.*

---

## 1. Why

Live speech-to-diagram is still mostly prototypes and research (MindMesh, Tackly, MeetMap). Whiteboard tools such as Miro and Xmind turn notes into diagrams *after* the meeting. A big tool could add a live mode, so what we defend is the feel (animation, stability) and the draw-and-speak interaction, not "it's live".

Three ideas taken from the open-source voice agent **Freefall** (MIT), the copy of OpenAI's Skydive:

1. **Streaming replaces turn-taking.** The model writes one operation per line and each line is applied the moment it's complete, so the board moves while people are still talking.
2. **Common commands skip the model.** "Undo", "tick that", "switch to list" run instantly and cost nothing.
3. **Voice is cheap; video is expensive.** We send text (transcript + board state), never screen frames.

Rule kept from earlier work: the board only grows or tidies. **The model never deletes.**

---

## 2. The first job: the 14 January clinic

This session is the design target. If the board covers it, we've covered ~90% of what matters.

| Part of the session | What the board does |
|---|---|
| **1. Intake (~10 min).** Members say what they're dealing with. | Listens to **everyone** (presenter mic + Zoom output). Each issue becomes an item. Items group themselves under categories in a **mind map**, with a **list** view of the same items one key away. |
| **2. The overview.** The presenter explains the high-level picture. | **Architecture diagram**: models, the harness, files, the website, channels. Built from speech, and from **draw + speak**: the presenter sketches a box while saying "and if we add users over here", and the board writes "Users" in the box with a users icon. |
| **3. Working through the issues.** | Intake items get a **green tick** as they're covered, in both the list and the map. |
| **4. Anything off-template.** "Show me how the context window fills up." | A **free-form card**: the model writes a small self-contained HTML explainer or animation, shown in a sandboxed iframe on the board. Ready-made explainers can be dropped in from a folder too. |
| **5. After.** | Export the board (PNG + one self-contained HTML file) for the recap email. |

Slides, SWOT, pros & cons, process and hierarchy templates are still wanted, but they come **after** 14 Jan (section 10).

---

## 3. Look and motion

This is the feature people will remember, so it's specified exactly.

- **Words write themselves out**, letter by letter, **0.4 s per word** (per-letter time = 0.4 s / letters in the word), in a handwriting-style font.
- **Then the shape draws itself around the word**: box, circle or pill, stroke drawn over **0.4 s**, starting *after* the word is complete.
- **Connectors** (lines, arrows) draw from source to target over **0.4 s**, after both ends exist.
- **Ticks** draw as a green stroke over 0.3 s.
- **Icons** fade and scale in over 0.3 s, after the label.
- **Nothing that's already on the board moves** unless someone moves it, or a new category forces a local re-layout (then it glides over 0.4 s, never jumps).
- **Backlog rule:** animations queue in order. If the queue is more than 3 s behind, it plays at 2× until it catches up; above 8 s it snaps the oldest items in. The board never falls a minute behind a fast talker.
- A **reduced-motion** setting replaces all of this with simple fades.
- Hand-drawn feel: slightly irregular strokes (rough.js-style), clean readable text. Colours and fonts come from a theme file so a brand can restyle it.

---

## 4. Board model and wire format

```
Board  { id, title, view, items[], shapes[], links[], cards[], version }
Item   { id (#1…), text, category?, ticked, status: live|ghost|pinned, source: speech|drawing|typed|suggestion, saidAt }
Shape  { id (S1…), kind: box|circle|pill|freeform, bounds, label?, icon?, drawnAt }
Link   { id, from, to, label?, kind: line|arrow }
Card   { id, kind: html, prompt, html, bounds, status: generating|ready|failed }
```

One underlying item list feeds both the **mind map** and the **list** view, so switching never loses anything.

### Operations: one per line, applied as each line arrives

```
add #new1 "Too many email newsletters" in "Email"
category "Email"
move #4 to "Social media"
rename #2 "Instagram takes 2 hours a day"
merge #7 into #2
tick #3
untick #3
label S4 "Users" icon=users
link S2 -> S4 "signs up"
node #new2 "Claude" icon=model near S1
suggest "Invoices" in "Admin"
```

- Each line is parsed and applied when its newline arrives. A bad line is dropped and logged; the rest still apply.
- **Ids are checked before applying.** If `#5` was merged away since the model saw the board, `tick #5` is refused, not guessed.
- **No `remove` from the model.** Removing is a person's command only ("remove that", or the delete key). The model may merge (the old text stays as a note) and tick (reversible).
- Every operation, from people or the model, goes on one undo stack.

---

## 5. Listening

### Two modes

| Mode | Used for | Audio | When the model is called |
|---|---|---|---|
| **Room** | Intake | Presenter mic **+ Zoom's audio output** (everyone else) | Every pause ≥ 0.8 s, at most once every 4 s |
| **Presenter** | Overview, working session | Presenter mic only, **push-to-talk** (hold a key; mic opens 0.3 s early so first words aren't lost) | On key release |

Push-to-talk in presenter mode matters: in earlier voice-agent tests, a level-triggered mic clipped the start and end of sentences, and push-to-talk fixed it.

### Capturing everyone (recommended route)

On the presenter's laptop, the browser captures **system audio** (screen-share picker with "share system audio" in Chrome/Edge on Windows) for Zoom's output, and the **microphone** for the presenter, because Zoom doesn't play your own voice back to you. Both streams go to a local speech-to-text service. No Zoom app or bot needed; nothing is recorded to disk.

Speaker names aren't needed for intake and **aren't shown**: the board shows issues, not who said them.

### Speech-to-text

A small local service running **faster-whisper** (free, private, proven on Windows on CPU: 12 s of speech in ~2.2 s). It streams partial text to the app for the transcript strip and final text per phrase to the board. A streaming cloud speech-to-text service is the fallback if accuracy with mixed European accents isn't good enough. Test both on real session audio before choosing (section 9).

### Commands

1. **Instant** (no model, < 100 ms): *undo · redo · tick that* (ticks the most recently discussed item) · *switch to list / map* · *new board* · *stop listening*. Keys: `Z` undo, `T` tick selected, `L`/`M` list/map, `Space` push-to-talk, `Esc` cancels pending model calls.
2. **Directed**, with the wake word **"Board,"**: *"Board, group those under admin." "Board, tick invoices." "Board, what am I missing?" "Board, show me how a context window fills up."* Sent to the model flagged as an instruction, not content.
3. **Content**: everything else; the model decides what to add, if anything.

### Auto-ticks

In presenter mode, the model sees the open intake items with every call and may emit `tick #n` when an item has clearly been dealt with. Auto-ticks draw in a lighter green for 5 s; "undo" or a click removes them. Manual ticks (click, `T`, "tick that") are always available.

---

## 6. Draw + speak

The presenter can draw with a mouse, pen tablet or touchscreen (pointer events cover all three).

1. **Recognise the stroke** when the pen lifts: box, circle/ellipse, line, arrow or freeform, using simple geometry (closed? corners? straight?). Recognised shapes are tidied into clean hand-drawn versions; freeform strokes stay as drawn.
2. **Fuse with speech.** A shape without a label is matched to speech in a window from **3 s before to 4 s after** it was drawn. The model gets: *"Shape S4 (box) drawn at 12:03:41 right of S2. Speech in window: 'and then if we add users over here'"* and answers `label S4 "Users" icon=users`.
3. **Arrows between shapes become links**; speech in the window can label them ("signs up").
4. **Speech without drawing** can still place nodes: `node #new "Claude" icon=model near S1`.

### Icon set (v1)

users · person · model (AI) · harness/agent · file · folder · database · website · email · chat/WhatsApp · phone · calendar · money · settings · warning · lock · check. Inline SVG, one style, theme-coloured. Picked from Lucide (ISC licence) or drawn to match.

---

## 7. Free-form cards

- **Request:** "Board, show me…" or typing a prompt.
- **Generation:** a stronger model writes a **single self-contained HTML document** (inline CSS + JS, no network) for the request. This takes ~10–40 s, so a placeholder card ("drawing…") appears immediately where the presenter is pointing or at the next free spot.
- **Display:** `<iframe sandbox="allow-scripts" srcdoc="…">` with a strict Content-Security-Policy (no network, no parent access). Resizable, movable, closable.
- **Library:** any `.html` file dropped into `cards/` appears in a picker, so prepared explainers can go on the board in one click.
- Generated cards are saved with the board and included in the HTML export.

---

## 8. Architecture

```
┌──────────────── presenter's laptop ────────────────┐
│ browser app (TypeScript)                           │
│   canvas + animation engine + pen input            │
│   board state, reducer, undo, validator            │
│   audio capture (mic + system audio) ─┐            │
│                                       ▼            │
│ local service (Python)                             │
│   faster-whisper speech-to-text (streaming)        │
│   model proxy (holds the API key)                  │
│   serves the app on 127.0.0.1                      │
└──────────────┬─────────────────────────────────────┘
               ▼ text only
        model API (fast model for board ops,
        stronger model for cards + suggestions)
```

- Everything runs on one laptop; only text leaves it. The API key stays in a git-ignored `.env` and never reaches the browser.
- The service binds to `127.0.0.1` only.
- Model names live in config. Default: a fast, cheap Claude model for board operations, a stronger one for cards and "what am I missing?".
- **Latency target:** end of phrase to first visible change ≤ 2.5 s typical, ≤ 4 s worst (speech-to-text ≤ 0.6 s, model first line ≤ 1.2 s, apply ≤ 50 ms). Animation time comes on top and is deliberate.
- **Cost:** text only. Log the real cost per hour from the first test and put it in the README.

### Fallbacks for a live session

- **Typing always works:** a text box adds items, labels shapes and sends commands if speech-to-text or the network fails.
- If the model is unreachable, the board keeps working as a hand-drawn whiteboard with typed labels.
- Autosave to local storage every change; reload restores the board.

---

## 9. Acceptance criteria for 14 January

1. **Intake:** replaying 10 minutes of real multi-speaker meeting audio produces a mind map of grouped issues where **every item was actually said** (no inventions) and ≥ 80% of the distinct issues a person would list are captured.
2. **Animation:** words write at 0.4 s per word; the box starts after the word ends and takes 0.4 s; measured on screen at 60 fps with no dropped frames during a 50-item intake.
3. **Draw + speak:** sketching 5 boxes while naming them labels ≥ 4 of 5 correctly with a sensible icon.
4. **Ticks:** manual tick in < 100 ms; auto-ticks visibly lighter and undoable.
5. **Card:** "Board, show me…" shows a placeholder at once and a working sandboxed card within 40 s; the card cannot make network requests.
6. **Safety:** a model `remove` line is refused; a stale id is refused and logged.
7. **Endurance:** 90 minutes on the presenter's Windows laptop alongside Zoom screen sharing: no crash, CPU leaves Zoom smooth, cost per hour logged.
8. **Export:** PNG and a self-contained HTML file that opens offline.

---

## 10. Build order (19 Dec → 14 Jan, holidays in between)

| Slice | Target date | What | Proves |
|---|---|---|---|
| **0. Look** | 23 Dec | Canvas, animation engine, typed ops entered by hand, mind map + list views, ticks | Criterion 2; the feel is right before any AI |
| **1. Intake** | 30 Dec | Audio capture (mic + system), local faster-whisper, room mode, grouping | Criterion 1, tested on recorded session audio (kept local, never committed) |
| **2. Draw + speak** | 5 Jan | Stroke recognition, fusion window, icons, links, push-to-talk, auto-ticks | Criteria 3, 4 |
| **3. Cards** | 8 Jan | HTML card generation, sandbox, `cards/` library | Criterion 5 |
| **4. Dry run** | 10–12 Jan | Full 90-minute rehearsal with Zoom; export | Criteria 6–8 |

**Cut line if time runs out:** cards (slice 3) go first; the board works without them, and a prepared explainer can be shared from a browser tab instead.

Slices 0–4 were built by 19 Dec, so the "after" items moved forward as slices 5–8; slices 9–11 were asked for after that, for 14 Jan. Neither is needed on 14 Jan; both are opt-in and leave the mind map as the default.

| Slice | What | Done when |
|---|---|---|
| **5. Templates** | The same items laid out as a **priorities board** (Next · Need from you · Done), **pros & cons**, **SWOT** (2×2), a **process** (steps joined by arrows) or a **timeline**, besides the mind map. Switch by voice ("Board, make this a SWOT"), the toolbar, or the model's `template "swot"` line. A template's categories appear at once, even empty; items in other categories stay visible. The model is told the template and files new items into its categories. | Switching template re-lays the same items with the usual glide, nothing lost; undo switches back. |
| **6. Slides** | **Save view as slide** (`S`, or "Board, save this as a slide"): a frozen copy of the map or canvas, including its cards. A slide strip to look through, rename and delete them. **Deck export**: one self-contained HTML file, arrow keys to present, prints one slide per page for PDF. | Five slides saved during a session export as a deck that opens offline and prints to a 5-page PDF. |
| **7. Hierarchy** | Items can sit **under other items** (up to 5 levels): `add "text" under #3`, `move #4 under #2`. Every view shows it (indented in the map, list and export); the new **Hierarchy** template draws it as a tree read top to bottom like an org chart (title at the top, each level a row lower, parents over their children; four or more childless children stack as a list on a rake). Changed from left to right on 22 Dec 2026 at Anouk's request. Removing an item lifts what was under it; moving one takes its branch along; loops are refused. | A spoken breakdown ("under marketing that's Instagram and the newsletter") becomes a branch; switching to Hierarchy shows the tree with nothing lost. |
| **8. PowerPoint** | **PowerPoint** button in the slide strip: the saved slides as a 16:9 .pptx, each with its title as editable text, the view as a picture and a speaker note. Cards can't run in PowerPoint, so each becomes a labelled box where it sat, pointing to the HTML deck. The library loads only on export. | Five slides open in PowerPoint (and Google Slides) looking like the HTML deck, titles editable. |
| **9. Deck replay** | The exported deck **draws each slide in** as it opens, the way the live board did: labels write themselves, boxes draw round them, lines follow, node after node, with no pauses for speech (at most 7 s a slide; big slides play faster). The first press finishes a slide that is still drawing, the next moves on; going back shows a slide finished; `R` replays. Cards appear once the picture is drawn. Reduced motion and printing show every slide finished. Slides saved before this still replay, in a best-guess order. | At the clinic, each slide of the recap deck builds itself in front of the group. |
| **10. Slides are boards** | Every slide is **its own board**. **New slide** (`S`, or "Board, new slide") adds an empty slide after this one and opens it; the board you leave keeps its items, drawing and undo history. A **sidebar** on the left lists the slides as thumbnails: click to open one, double-click a title to rename, drag to reorder, × to delete (asks first). **Right-click any label** (an item, a heading or a canvas shape) for **New slide: "label"**: a slide titled with that label, placed after this one (and after earlier slides made from it, in the order they were made), and opened. The label is then underlined: double-click it, or right-click → Go to slide, to open its slide. In the exported deck the label is a **link** to that slide, and the browser's Back returns. A slide pictures its map, plus its drawing when it has one. Slides saved by slices 6–9 stay in the deck as pictures (presentable, not editable). | From the "What we're dealing with" overview, each topic opens its own slide, and the exported deck lets you click from the overview into each topic and back. |
| **11. Styles** | A **Style** menu: the board's colours, fonts and **brand voice**, for the whole deck, carried into the sidebar, the HTML deck, PowerPoint, PNG and the HTML export. Built in: Rambleboard, Clean, Chalkboard. **Import a style…** takes a style file (`.style.json`, which can carry its own font files so the deck looks right anywhere) or a written style guide (`.md`, `.txt`, `.css`, `.html`) that the model turns into colours, fonts and a voice; imported styles stay in the browser for every deck. Say "Board, use the Offload Clinic style" to switch. The voice goes with every model call, so new labels and cards are worded that way; cards also get the colours. **Brand voice…** edits it; **Save this style as a file** shares it. Picture slides from before slice 10 open in place, where the board is. In PowerPoint, labels that open a slide are clickable and jump to it. | Importing the clinic's style turns the board oat, pine and coral in its own fonts, and the exported deck and PowerPoint look the same. |

| **12. Thinking partner** | "Board, …" goes to a **partner** on a stronger model (Sonnet, `PARTNER_MODEL`) that sees **the whole deck** and the conversation. Besides the usual ops it can `slide` (a new slide that opens), `copy` items from any slide onto one, `rename category`, write an `insight` (its own synthesis, drawn italic with ✦), look at an item through a `lens` (a new slide laid out as SWOT, pros & cons…), `suggest` (a chip; nothing moves until a person accepts by click or "Board, yes") and ask for a `card` from board data. On a pause it may offer one chip on its own, in a lane that never holds up the scribe. Every change is undoable, including the slides it makes; it never removes. The scribe (Haiku, room/presenter/shapes) is unchanged. Full spec: [partner.spec.md](partner.spec.md). | On slide 2, "Board, compare the ideas on slide 1: common themes and differences" gives real themes; rambling pros and cons brings up a chip. |
| **13. Visual styling** | Headings are **post-it notes** (four colours on a SWOT, a slight tilt, a shadow, a curled corner). Every style but Leather notebook gets a quiet two-shade **pattern** behind the board (blobs, facets, chalk smudges). **Cyberpunk** becomes a computer screen: its own blocky pixel font, exact chamfered boxes, lines routed like **circuit traces** with right-angle turns and pads, and a dark **night skyline** with faintly lit windows. An **Icons** switch (or "Board, icons on" / "Board, words") shows words as emoji where one fits; the board keeps the words. Full spec: [visuals.spec.md](visuals.spec.md). | A SWOT reads as four notes; in Cyberpunk the room says "Blade Runner"; Icons turns a wall of words into pictures and back. |
| **15. Clearer cards, and dragging** | Ask for a card in ordinary words ("Board, create a card explaining…", "Board, animate…"); it says "drawing… 7 s", shows over the Map too, and arrives on the slide it was asked from. Drag its edges to resize it, its bar to move it. Drag items and headings to rearrange the map or reorder the list; right-click → **Tidy the map** undoes it. Full spec: [arrange.spec.md](arrange.spec.md). | A map rearranged by hand stays that way as new items arrive. |
| **16. Controls that match the style** | Every button and menu has an icon, and each style its own set: chalk on a ledge, neon diamonds and cut corners, a brass panel, speech bubbles, leather, flat. [Spec](controls.spec.md) | |

### After 14 January

- "What am I missing?" ghost suggestions on any template.
- Adding font files to a style from the app (today they come inside a style file).
- Lessons from the clinic: what members wished it had done (collect them as GitHub issues).

---

## 11. Privacy

- Audio is never written to disk. Transcripts stay on the laptop and are deleted with the board.
- Tell participants at the start that the board is listening, that only text goes to the model provider, and that nothing is recorded by the board.
- Test audio from real sessions is used locally only and is **never committed** (`test-audio/` is git-ignored).
- The board shows issues, not names. Don't put personal details in screenshots or the repo.

---

## 12. Open questions

1. **Drawing device** for 14 Jan: mouse, pen tablet or touchscreen? It changes how forgiving stroke recognition must be.
2. **Speech-to-text:** local faster-whisper or a streaming cloud service? Decide after slice 1's test on real audio.
3. **Frontend stack:** plain TypeScript + Canvas/SVG (small, fast) is the default. A diagram library (e.g. tldraw or Excalidraw) would save time on pen input but brings licence terms and less control over the animation; check before slice 2.
4. **Reuse from TalkToFlow:** its layout and reducer code is private. Copying any of it here makes it MIT and public. Default: don't copy; reimplement the patterns.
