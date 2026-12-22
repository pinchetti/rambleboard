# Dry run checklist

Run this end to end at least once before a live session, on the machine and network you'll use. Budget 45 minutes.

## 1. The day before

- [ ] `git pull`, then `npm install` in `app/` and `pip install -r server/requirements.txt` in the venv.
- [ ] Credentials work: `ant auth login` (or `ANTHROPIC_API_KEY` in `.env`). Start the service and check the status line at the bottom right says `model: anthropic claude-haiku-5-5 + partner claude-sonnet-5-5`.
- [ ] Speech model is cached: the status line says `speech: ready (small.en)` within a minute of starting, with the network off.
- [ ] `npm test` and `server/.venv/Scripts/python -m pytest server/tests` pass.

## 2. Start up (on the day, 15 minutes before)

```
server/.venv/Scripts/python server/app.py     # speech + model service, 127.0.0.1:8790
cd app && npm run dev                          # the board, http://127.0.0.1:5181
```

- [ ] Open the board in Chrome or Edge (system audio capture needs Chromium on Windows).
- [ ] **New board** (More menu). Set the title by typing `title "What we're dealing with"`.
- [ ] Zoom: share the browser **window**, not the whole screen, so your notes stay private. Tick *Optimise for video clip* off.

## 3. Listening

- [ ] **Listen → room (everyone)** with *meeting audio* ticked. In the browser's share dialog pick **Entire screen** and tick **Share system audio**. That is how the board hears the other people on Zoom; their voices come out of your speakers or headset.
- [ ] Watch the green level meter move when someone else speaks, not only you.
- [ ] Say a test issue. The grey transcript strip shows it within about 2 seconds; an item appears a few seconds later.
- [ ] If only your voice is heard: stop listening, start again and make sure *Share system audio* is ticked.

## 4. Rehearse each part of the session

**Intake (room mode, map view)**
- [ ] Two or three people describe problems. Items group into categories. Nothing appears that nobody said.
- [ ] `L` shows the list; `M` the map. Click an item and press `T` to tick it. `Z` undoes.

**Presenter (push-to-talk, canvas view)**
- [ ] `C` for the canvas. **Listen → push-to-talk**. Hold **Space** while you talk; release to send.
- [ ] Say "so Claude sits in the middle, it reads your files and writes to your website". Three boxes with icons and two arrows draw themselves in.
- [ ] Draw a box with the mouse or pen while saying "and then if we add users over here". The box gets *Users* and an icon.
- [ ] Draw a line from one box to another: an arrow joins them.
- [ ] Alt-drag (or click once to select, then drag) moves a box. With a box selected, type a word and press Enter to label it by hand.
- [ ] Say "tick that" after covering an issue; say "Board, switch to the list" to show progress.

**Thinking partner**
- [ ] On slide 1, ramble six or so ideas (room mode or `> ` lines). **New slide**, then say or type `> Board, compare the ideas on slide 1: common themes and differences`. Within about 10 s, headings and italic ✦ insights write themselves in. `Z` takes them out one by one.
- [ ] Ramble a few points for and against something, then stop talking for 5 s. A chip appears at the top ("Looks like pros and cons. Restructure?"). Nothing on the board moves. **Yes** restructures it; × dismisses it.
- [ ] "Board, put the X ideas on their own slide": a new slide opens with copies. `Z` until the slide goes and you're back.
- [ ] Decide for the session: in the room, someone saying "yes" never accepts a chip (only "Board, yes" does). If chips would distract the group, untick *More → Partner suggests on pauses*. Pick the **Board** mode for each part: *Scribe* for intake (fast, records only), *Partner* when you want analysis. Try "Board, scribe mode" and "Board, partner mode" out loud.

**Looks (slice 13)**
- [ ] Make a SWOT and try each style in the Style menu. Rambleboard: headings in speech bubbles whose tails point at the title, faint "Ramble" / "Blah blah" bubbles behind. Offload Clinic: post-it headings on a corkboard. Leather notebook: headings ringed in highlighter. Chalkboard: bold headings underlined in chalk, items with no boxes. Clean: plain boxes on one plain colour. Labels are as easy to read as before. If a deck was saved with a style before today, pick the style again from the menu to get its new look.
- [ ] Make a Hierarchy (type `add "COO" under #1`): it reads top to bottom like an org chart.
- [ ] Start from the **Rambleboard** desktop shortcut: the board opens in the browser and the tab shows the R speech bubble.
- [ ] Cyberpunk: blocky letters, straight lines with right-angle turns, a dark skyline. Check it reads on the Zoom share; if not, use Offload Clinic for the session.
- [ ] After some rambling, click **Icons** (or say "Board, icons on"): words with an emoji become it. Click again (or "Board, words") for words. `Z` is not affected.

**Connections (slice 14)**
- [ ] In room mode say "my online shop uses the same mailing list as the newsletter, and the newsletter is part of marketing and admin". Expect separate items with a curved, labelled arrow between them, and a dashed line from Newsletter to Admin. Nothing already on the map moves.
- [ ] Type `link #1 -> #2 "uses"` and `also #1 in "Admin"`, then `remove R1` and `remove #1 from "Admin"`. `L` shows the item under both headings (marked *also*) and the relation under its first item.
- [ ] Say "Board, show this as a graph" (or pick **Graph**). Headings spread out, members cluster round them; an item in two groups sits between them. Add one more item: the rest only shift a little. Check the labels read on the Zoom share.
- [ ] If the scribe draws links nobody said, switch to **Scribe** only for intake and remove them with `remove R2`; note the speech for tuning.

**Cards**
- [ ] Say "Board, create a card showing how a context window fills up" (or "Board, animate…", or **Card…**). "drawing… 1 s" appears at once; the card arrives in 10–40 seconds, on the slide you asked from even if you have moved on.
- [ ] Ramble one: "Board, show money trickling down a pyramid… and being paid back up by the workers… as an animation". One card appears and none of it lands on the board as steps. Then mention an animation without "Board,": a chip offers to make it.
- [ ] **Card… → Ready-made** puts a prepared card up instantly. Use these for anything you know you'll want; generated cards are the backup, not the plan.
- [ ] Close a card with ×. Drag its green bar to move it, any edge or corner to resize. The map moves over to make room.

**Dragging (slice 15)**
- [ ] On the map, drag a heading: its items come along. Drag an item into open space: it stays there. Drop it in a list or on a heading: it is filed there (a line shows where).
- [ ] Keep talking after rearranging: nothing you placed moves. Right-click → **Put it back** or **Tidy the map**.
- [ ] In the list (`L`), drag rows and headings to reorder them.

## 5. Things that go wrong, and what to do

| Symptom | Fix |
| --- | --- |
| Status says `service not running` | Start `server/app.py`. You can still type items; the board works without it. |
| Words appear but no items | Model credentials. Check the service window for an error; type items meanwhile. |
| A wrong item appears | Select it, `Delete`. Or `Z`. The model never deletes anything, so what you remove stays removed. |
| Board too busy | `Z` repeatedly, or select and `Delete`. Move items with `move #4 to "Money"`. |
| Animations lag behind speech | They speed up on their own after 3 s of backlog and catch up after 8 s. *Reduced motion* turns them off. |
| Card fails | Click *Try again*, or use the library. |
| "Board, …" does nothing, status shows no `+ partner` | The service is an older version or `RB_PARTNER=off`: instructions go to the fast model, as before. |
| A chip you don't want | × , or "Board, no". Chips never change the board on their own. |
| Browser crashes | Reopen the page: the board is saved after every change. |

## 6. After the session

- [ ] **Export** saves one HTML file with the map, checklist, drawing and cards. **PNG** saves the current view as an image.
- [ ] Nothing is recorded. Transcripts aren't saved unless you copy them. Don't commit exported boards to this repo: they contain what people said.
- [ ] Note the cost from the status line (calls and spend so far).

## Measured so far (synthetic audio, December 2026)

- Speech to text: about 1.7 s per phrase on CPU with `small.en` (the spec's target is 0.6 s; `base.en` is faster).
- Model, first line back: 0.6–1.6 s (DeepSeek Flash during development; Claude Haiku not yet measured).
- Generated card: about 40 s (DeepSeek); expect faster on Claude Sonnet.
- Not yet tried: a real Zoom call with several voices, a pen tablet, a full 90-minute run with the browser in front.
