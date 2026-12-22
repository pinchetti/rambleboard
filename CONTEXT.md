# Rambleboard: the words we use

Short definitions of the domain words in the code, so a change uses the same name for the same thing. The full product spec is [docs/spec.md](docs/spec.md).

- **Board**: one thinking surface: a title, categories (headings) with items, and a canvas of shapes and cards. Only people remove things.
- **Store**: holds the open board and its undo history; every change goes through it as an op.
- **Label**: anything on a board with text a person can point at: an item, a heading (`cat:key`) or a canvas shape (`S3`). A label can **link** to a slide. The board module (`board.ts`: `labels`, `labelOf`, `linksTo`) is the one place that knows which things are labels.
- **Slide** (in the code, a **page**, `P1`, `P2`…): one board in the deck. Slides from before slice 10 are **pictures**: they can be presented, not edited.
- **Deck**: the slides in order, the open one, and the deck's style.
- **Deck session** (`session.ts`): the deck, the Store and each slide's undo history kept in step. Opening, adding, renaming, moving and removing slides go through it. The open slide's board is the one in the Store.
- **Slide shown**: the slide on screen. Usually the open slide; a picture slide can be shown over it instead (`session.shown`). Editing the board, opening or adding a slide, or removing the picture puts the open board back on screen. The sidebar highlight and Present both follow it.
- **Shot**: a picture of a slide (its map, and its drawing if it has one), used for the sidebar, the HTML deck and PowerPoint. Shots are stored without a style.
- **Slide camera** (`camera.ts`): takes the shots. It finishes drawing first and can wait for the board to go still.
- **Style**: colours, fonts and a brand voice for the whole deck (`theme.ts`, type `Theme`). It is applied when a shot is shown.
- **Style library** (`styles.ts`): the built-in styles plus the ones imported in this browser. An imported style with a built-in's name replaces it.
- **Brand voice**: the part of a style that tells the model how to word new labels and cards.
- **Typed lines** (`typed.ts`): text typed or pasted into the input box, and lines streamed in as the model (the demo, the stress test). `> words` are heard as speech; plain text labels a selected shape or becomes an item. One stream runs at a time, and opening a slide stops it.
- **Saved deck** (`saved.ts`): where the deck is kept between visits. In browser storage it's in two parts: the open slide's board, written on every change, and the rest of the deck, written when its shape changes. The same place keeps the imported styles, the view and whether the sidebar is shown. A **deck file** (`.rambleboard`, from Save deck in the sidebar) holds the whole deck in one piece, style included, to open later or send to someone. Opening one replaces the deck in this browser, after asking. Both are read back through `loadDeck`.
- **Scribe**: the fast model (Haiku) that turns speech into board ops on the open slide (`/api/ops`). Told never to invent.
- **Partner** (slice 12): the stronger model that sees the whole deck (`deckText.ts`) and helps think (`/api/partner`). "Board, …" instructions and accepted chips go to it; on a pause it may suggest on its own. Its reply is applied by `PartnerStream` (`partner.ts`).
- **Insight**: an item the partner wrote as its own synthesis (a theme, a difference, a lens point). `Item.synth`; shown italic with ✦ (`shownText`).
- **Suggestion chip** (`chips.ts`): something the partner proposes. It changes nothing until a person accepts it.
- **Heading look** (`look.heading`, `headingsFor` in `rough.ts`): how a style draws its headings: `postit` (the Offload Clinic), `highlight` (a highlighter ring, Leather notebook), `bubble` (a comic speech bubble whose tail points at the title, Rambleboard), `underline` (the bold word with a chalk line under it, Chalkboard), or unset for plain boxes. A circuit board always keeps its frames.
- **Post-it** (slice 13): a heading look: a pale note, tilted a little, with a shadow and a curled corner (`postIt` in `rough.ts`). Colours go round `NOTE_COLOURS` in heading order.
- **Icons switch** (`iconWords.ts`): shows words that have an emoji as that emoji on the map and canvas. Display only; the board keeps the words.
- **Lens**: a slide that looks at one item through a template (SWOT, pros & cons…), made by the partner from that item.
- **Look** (`theme.ts`): what a style adds beyond colours and fonts: `glow` (neon lines and words), `sketch` (looser outlines, ovals whose ends don't meet), `bold` labels, `ruled` notebook paper, a `leather` cover, `crisp` (exact rounded boxes and ovals, curved lines kept; Clean), `circuit` (exact outlines, lines routed like circuit traces, headings as frames; slice 13) and a background `pattern` (`bubbles`, `cork`, `blobs`, `facets`, `chalk`, `skyline` or `none`; `backdropCss`) a `heading` look, and `boxless` items (no outline unless selected; Chalkboard). Built-in styles: Rambleboard, Clean, Chalkboard, Cyberpunk, Leather notebook. Every style's headings are a different colour from its text. **Local styles** (`app/styles.local/*.style.json`, git-ignored) are offered like built-in ones on this computer only, for brand styles that stay out of the public repo.
