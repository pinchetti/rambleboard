# Rambleboard: the words we use

Short definitions of the domain words in the code, so a change uses the same name for the same thing. The full product spec is [docs/spec.md](docs/spec.md).

- **Board**: one thinking surface: a title, categories (headings) with items, and a canvas of shapes and cards. Only people remove things.
- **Store**: holds the open board and its undo history; every change goes through it as an op.
- **Label**: anything on a board with text a person can point at: an item, a heading (`cat:key`) or a canvas shape (`S3`). A label can **link** to a slide.
- **Slide** (in the code, a **page**, `P1`, `P2`…): one board in the deck. Slides from before slice 10 are **pictures**: they can be presented, not edited.
- **Deck**: the slides in order, the open one, and the deck's style.
- **Deck session** (`session.ts`): the deck, the Store and each slide's undo history kept in step. Opening, adding, renaming, moving and removing slides go through it. The open slide's board is the one in the Store.
- **Shot**: a picture of a slide (its map, and its drawing if it has one), used for the sidebar, the HTML deck and PowerPoint. Shots are stored without a style.
- **Slide camera** (`camera.ts`): takes the shots. It finishes drawing first and can wait for the board to go still.
- **Style**: colours, fonts and a brand voice for the whole deck (`theme.ts`, type `Theme`). It is applied when a shot is shown.
- **Style library** (`styles.ts`): the built-in styles plus the ones imported in this browser. An imported style with a built-in's name replaces it.
- **Brand voice**: the part of a style that tells the model how to word new labels and cards.
