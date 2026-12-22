# Rambleboard

**Talk, and a whiteboard draws itself.**

Rambleboard listens to a conversation and builds the board while people talk: issues grouped into a mind map, an architecture diagram from what the presenter says and sketches, green ticks as topics get covered. Every word writes itself out and every box draws itself in, as if someone were at the whiteboard.

> Ramble for ten minutes, leave with a clear map.

**Status:** pre-alpha, being built in the open. First live use: a small-business clinic on Zoom, 14 January 2027.

**Working now (slices 0–16):** listening to the room, grouping issues into a mind map or list, an architecture canvas that builds itself from what the presenter says, draw-and-speak labelling, ticks, sandboxed explainer cards, templates (priorities, pros & cons, SWOT, process, timeline, hierarchy), items nested under other items, slides (each its own board, in a sidebar; right-click a label to make a slide from it, and the label links to it in the deck) with an HTML or PowerPoint deck (labels link to their slides in both), styles with a brand voice (built in, or imported from a style file or a written style guide), a thinking partner that sees the whole deck, headings and a background that suit each style (speech bubbles saying "Blah blah" in Rambleboard, highlighter in the Leather notebook, a night skyline in Cyberpunk, which also draws its lines like circuit traces in a blocky pixel font), buttons that match each style (sticks of chalk on a ledge, neon diamonds, a brass control panel, speech bubbles, stitched leather), an **Icons** switch that shows words as emoji, and export. Not yet tried in a real meeting.

## What it does

- **Listen to the room.** Your microphone plus your meeting's audio, transcribed locally.
- **Group what people say** into a mind map, or a list, one key away.
- **Draw and speak.** Sketch a box while saying "and if we add users over here"; the board writes *Users* in it and adds an icon.
- **Tick things off** as they're covered.
- **Templates.** "Board, make this a SWOT" lays the same items out as a SWOT; also priorities (Next · Need from you · Done), pros & cons, a process or a timeline.
- **Break things down.** "Under marketing that's Instagram and the newsletter" puts those two under Marketing; the **Hierarchy** template shows the whole board as a tree.
- **Connect things.** "The shop uses the mailing list" draws a labelled arrow between the two; "Germany is in the EU and NATO" puts Germany once, joined to both. Type them too: `link #3 -> #5 "uses"`, `also #3 in "NATO"`. The **Graph** template lays the whole board out as a network, like Obsidian's graph, so shared members sit between their groups.
- **Slides.** Save any view as a slide while you go, then present or export the deck as one HTML file that redraws each slide as it opens, like the live board (print it for a PDF), or as PowerPoint.
- **A thinking partner.** "Board, compare the ideas on slide 1: common themes and differences" and a stronger model, which sees every slide, writes themes and differences in. Its own thinking is shown in *italic* with a ✦, so you can tell it from what people said. It can make slides, copy items onto them, look at one idea through several lenses (a SWOT slide, a pros-and-cons slide) and ask for a chart or matrix card. When it notices a shape in what you're saying, it offers a chip ("Looks like pros and cons. Restructure?"); nothing moves until you click **Yes** or say "Board, yes". If it offers a choice, each answer has its own button. Everything it does can be undone with `Z`, and it never removes anything.
- **Free-form cards.** "Board, create a card showing how a context window fills up" puts a small generated explainer or animation on the board, in a sandbox. You can describe it over several breaths; it waits until you pause. Drag its edges to resize it.
- **Arrange it yourself.** Drag items and headings around the map, or up and down the list; what you place stays put as the board grows.
- **Text only leaves your machine.** Speech-to-text runs locally; only text goes to the model.

Read the full [spec](docs/spec.md).

## Run it

You need Node 20+, Python 3.11+ and Chrome or Edge.

**1. The service** (speech-to-text and model calls, on 127.0.0.1:8790):

```
python -m venv server/.venv
server/.venv/Scripts/pip install -r server/requirements.txt    # macOS/Linux: server/.venv/bin/pip
ant auth login        # or copy .env.example to .env and set ANTHROPIC_API_KEY
server/.venv/Scripts/python server/app.py
```

The first start downloads the Whisper speech model (about 500 MB for `small.en`).

**Using Ollama instead of Claude:** set `RB_PROVIDER=ollama` in `.env`. The service then talks to the local Ollama service (its Anthropic-compatible API on port 11434), with `deepseek-v4.1-flash:1214-cloud` for the board, cards and the partner unless `OLLAMA_MODEL` says otherwise. Cloud models need `ollama signin` on the computer; no key goes in `.env` for this.

**2. The board:**

```
cd app
npm install
npm run dev           # http://127.0.0.1:5181
```

The board also works without the service: you type, and nothing is heard or generated.

**On Windows, a desktop shortcut** (once both steps above have been done):

```
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
```

It puts **Rambleboard** on the desktop, with the R speech bubble as its icon. Double-click it: it starts the service and the board, each in its own minimized window if it isn't already running, and opens the board in the browser. Close those windows to stop them.

**Using it.** Pick **Listen → room** for everyone at once, or **push-to-talk** and hold Space. Type `Email: too many newsletters` to add an item by hand, an operation such as `tick #3`, or `> some words` to send words as if they'd been spoken. Say "Board, …" to give an instruction ("Board, switch to the canvas", "Board, show me how a context window fills up"). Pick a template from the list next to the view buttons, or say "Board, make this a SWOT" (or pros and cons, priorities, process, timeline, mind map); the model then re-files items that already exist. Press `S` or say "Board, save this as a slide" to keep the current view; **Slides** shows them, with **Present**, **Export deck** and **PowerPoint**. **Save deck** writes the whole deck, style included, to a `.rambleboard` file you can send to someone; **Open deck…** opens one in place of the deck in this browser. To nest by hand, type `move #4 under #2` or `add "Reels" under #3`. Keys: `M` map, `L` list, `C` canvas, `T` tick, `S` save slide, `Z` undo, `Shift+Z` redo, `Delete` remove, `/` jump to the input. On the canvas, draw a box or circle while you talk and it gets labelled; draw a line between two boxes to join them. **Icons** (next to the Style menu, or "Board, icons on" / "Board, words") shows words as emoji where one fits: "happy path" becomes 😊, "sad path" 😠. It only changes what you see; the board, the list and the model keep the words.

**The thinking partner.** The **Board** menu in the toolbar picks who answers "Board, …": **Partner** (thinks with you; `PARTNER_MODEL`, default Claude Sonnet, with the whole deck) or **Scribe** (the fast model that only records what was said, as before slice 12). Say "Board, partner mode" or "Board, scribe mode" to switch; the choice is kept in the browser. Suggestion chips appear at the top of the board; click **Yes** or ×, or say "Board, yes" / "Board, no" (with push-to-talk a plain "yes" works too). *More → Partner suggests on pauses* turns the chips that come on their own off and on. Scribe mode also stops the chips. Starting the service with `RB_PARTNER=off` removes the partner altogether. The partner has no tools: its only outputs are board operations and sandboxed cards. Details: [partner spec](docs/partner.spec.md).

Before a live session, go through the [dry-run checklist](docs/dry-run.md).

**Tests:** `npm test` in `app/`, and `server/.venv/Scripts/python -m pytest server/tests`.

**Rehearsing without people:** *More → Rehearse with a recording* plays an audio file through the whole pipeline as if it were the room.

## Contributing

Ideas and bug reports are welcome as issues. Especially: *"what would have helped in a meeting you ran?"*

## Licence

[MIT](LICENSE)
