# Rambleboard

**Talk, and a whiteboard draws itself.**

Rambleboard listens to a conversation and builds the board while people talk: issues grouped into a mind map, an architecture diagram from what the presenter says and sketches, green ticks as topics get covered. Every word writes itself out and every box draws itself in, as if someone were at the whiteboard.

> Ramble for ten minutes, leave with a clear map.

**Status:** pre-alpha, being built in the open. First live use: a small-business clinic on Zoom, 14 January 2027.

**Slice 0 is in:** the animated mind map and list, ticks, undo and typed input. No speech yet; you type, or press *Play demo* to watch a scripted intake stream in.

## What it will do

- **Listen to the room.** Your microphone plus your meeting's audio, transcribed locally.
- **Group what people say** into a mind map, or a list, one key away.
- **Draw and speak.** Sketch a box while saying "and if we add users over here"; the board writes *Users* in it and adds an icon.
- **Tick things off** as they're covered.
- **Free-form cards.** "Board, show me how a context window fills up" puts a small generated explainer on the board, in a sandbox.
- **Text only leaves your machine.** Speech-to-text runs locally; only text goes to the model.

Read the full [spec](docs/spec.md).

## Run it

```
cd app
npm install
npm run dev      # http://127.0.0.1:5181
npm test
```

Type `Email: too many newsletters` to add an item, or an operation such as `tick #3`. Keys: `M` map, `L` list, `T` tick the selected item, `Z` undo, `Shift+Z` redo, `Delete` remove, `/` jump to the input. Set *Acting as* to `model` to see what the model is and isn't allowed to do.

## Contributing

Ideas and bug reports are welcome as issues. Especially: *"what would have helped in a meeting you ran?"*

## Licence

[MIT](LICENSE)
