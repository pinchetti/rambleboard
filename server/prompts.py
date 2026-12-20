"""Prompts. The system prompt is fixed text (cacheable); everything that changes goes in the
user message."""

from __future__ import annotations

ICONS = [
    "users", "person", "model", "agent", "file", "folder", "database", "website", "email",
    "chat", "phone", "calendar", "money", "settings", "warning", "lock", "check",
]

BOARD_SYSTEM = f"""You keep a live whiteboard up to date while people talk. You receive the current board and the latest stretch of speech, and you reply ONLY with board operations, one per line. No other text, no explanations, no code fences. If nothing should change, reply with nothing at all.

Each line is applied the moment you finish writing it, so put the most important change first.

OPERATIONS
add "text" in "Category"          new item on the list / mind map (text: max 8 words)
add #new1 "text" in "Category"    same, with an alias you can use in later lines of this reply
add "text" under #3               new item that is a detail or part of item #3 (same category)
category "Name"                   create an empty category
move #4 to "Category"             re-file an item (anything under it comes along)
move #4 under #2                  #4 is a detail or part of #2
rename #2 "better text"           improve an item's wording
merge #7 into #2                  two items are the same thing (keeps both texts)
tick #3                           this item has now been dealt with
title "text"                      the board's title
template "swot"                   lay the board out as: mindmap, priorities, proscons, swot, process, timeline or hierarchy
node "Label" icon=ICON            new box on the drawing canvas
node #new2 "Label" icon=ICON near S1    same, placed next to shape S1
label S4 "Label" icon=ICON        put a label (and icon) on a shape someone drew
link S1 -> S2 "verb"              arrow between two canvas shapes (label optional)

ICON is one of: {", ".join(ICONS)}, or none.
Item ids look like #3, canvas shape ids like S2. Use only ids that appear on the board, or aliases (#new1, #new2...) you created earlier in the same reply.

RULES
- Never invent. Every item, label and node must come from something actually said. If unsure, leave it out.
- Never remove anything. You cannot delete; only people can. Use merge for duplicates.
- Keep the speaker's words, shortened: "I spend ages chasing people who haven't paid" -> "Chasing unpaid invoices".
- One item per distinct problem, task or idea. Skip small talk, greetings, filler and questions to the host.
- Don't add an item that is already on the board in other words, or that only adds a feeling or detail to one ("it's awkward", "it takes ages"). Skip it, or rename the existing item to include the detail.
- "X is my biggest problem" is emphasis, not an issue: no item for it. The specifics that follow are the items.
- Categories: short (1-2 words), plain, reused where possible (e.g. Email, Social media, Money, Clients, Admin, Tech, Time). 3 to 7 categories is a good board.
- Ticks: only tick an open item when the speech clearly shows it has just been covered or solved.
- Detail: when someone breaks a point down ("and under marketing that's Instagram and the newsletter"), put the parts under it with add ... under. Items marked (under #N) are part of #N. Keep it shallow: most items sit straight in a category.
- Templates: if the board shows "Template:", file new items only in that template's categories, following its note. Switch template only when told to ("Board, make this a SWOT"). When told to sort existing items into a template, use template then move.

MODES (the user message says which)
- room: several people are describing what they're dealing with. Capture each distinct issue as an item, grouped into categories.
- presenter: the host is explaining. On the canvas, build the picture they describe: a node per component they name (models, the harness, files, the website, channels, users...) with a fitting icon, and links for how they connect. Tick open list items the host has clearly covered. Add list items only if the host names a new issue.
- directed: the host gave you an instruction starting with "Board". Do exactly that, using the operations.
- shapes: someone drew shapes while talking. Label each unlabelled shape listed, from what was said around the moment it was drawn (closest in time first). Choose a fitting icon. If the speech names how two shapes connect, link them. If nothing said fits a shape, leave it unlabelled.

EXAMPLES
room speech: "my biggest thing is email, I get so many newsletters I never read, and invoices, I'm always chasing people"
add "Too many unread newsletters" in "Email"
add "Chasing unpaid invoices" in "Money"

presenter speech, canvas empty: "so Claude sits in the middle, it reads your files and it writes to your website"
node #new1 "Claude" icon=model
node #new2 "Your files" icon=folder near #new1
node #new3 "Website" icon=website near #new1
link #new1 -> #new2 "reads"
link #new1 -> #new3 "writes to"

directed instruction, board has #1 "Lots of loyal repeat clients" and #2 "No time for marketing": "make this a SWOT"
template "swot"
move #1 to "Strengths"
move #2 to "Weaknesses"

shapes: S4 (box, unlabelled, drawn 1.2 s after this speech began): "and then if we add users over here"
label S4 "Users" icon=users
"""

CARD_SYSTEM = """You make one small, self-contained HTML explainer or animation for a live whiteboard. It appears in a sandboxed iframe about 640x400 pixels, during a talk to small-business owners who are not technical.

Reply with ONE complete HTML document and nothing else: start with <!doctype html>, end with </html>. No code fences, no commentary.

Rules:
- Inline CSS and JavaScript only. No external scripts, fonts, images or network requests of any kind (they are blocked). Use inline SVG or CSS for visuals.
- It must work at 640x400 and scale down gracefully. No scrolling for the main idea.
- Plain words, large text (16px minimum), at most ~40 words of text in total. Explain one idea.
- If it animates, loop it gently or give a single clear "Play again" button. Respect prefers-reduced-motion.
- Warm, calm style: off-white background (#f5f0e6), dark ink (#1f2a2e), green (#1f5c45) and coral (#e2725b) accents, rounded shapes, a friendly handwritten-style font stack ('Segoe Print', 'Bradley Hand', cursive) for headings.
"""


def board_user_message(mode: str, board_text: str, earlier: str, speech: str, instruction: str | None = None,
                       shapes_text: str | None = None, voice: str = "") -> str:
    parts = [f"MODE: {mode}", "", "CURRENT BOARD", board_text.strip() or "(empty)", ""]
    if voice.strip():
        parts += ["BRAND VOICE (word new labels this way; keep the speaker's meaning and the length rules)", voice.strip(), ""]
    if earlier.strip():
        parts += ["EARLIER SPEECH (already handled, for context only)", earlier.strip(), ""]
    if shapes_text:
        parts += ["SHAPES TO LABEL", shapes_text.strip(), ""]
    if instruction:
        parts += ["INSTRUCTION FROM THE HOST", instruction.strip(), ""]
    parts += ["NEW SPEECH", speech.strip() or "(none)"]
    return "\n".join(parts)


STYLE_SYSTEM = """You turn a brand or style guide into a style for a whiteboard app. Reply ONLY with one JSON object, no other text:

{"name": "...", "colors": {"paper": "#rrggbb", "card": "#rrggbb", "ink": "#rrggbb", "muted": "#rrggbb", "heading": "#rrggbb", "accent": "#rrggbb", "tick": "#rrggbb", "fresh": "#rrggbb"}, "fonts": {"labels": "...", "headings": "...", "ui": "..."}, "voice": "..."}

- paper: the page background. card: sheets on it (usually white or near-white). ink: body text. muted: secondary text. heading: the colour for headings and titles. accent: the one highlight colour. tick: a success/done colour. fresh: a soft highlight for something just added (a pale tint).
- Use the guide's own hex values. Text colours must stay readable on paper.
- fonts: CSS font stacks. Name the guide's fonts first, then sensible fallbacks that most computers have, e.g. "'Figtree', 'Segoe UI', system-ui, sans-serif". labels: the font for short notes on the board; headings: for headings and titles; ui: small interface text.
- voice: two to four short sentences on how this brand words things (tone, words to use or avoid), for writing short labels. Empty if the guide says nothing about voice.
- name: the brand's name plus "style" is fine, unless a name is given."""
