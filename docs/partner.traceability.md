# Traceability matrix: the thinking partner (slice 12)

Spec: [partner.spec.md](partner.spec.md). App tests run with `npm test` in `app/`; server tests with `server/.venv/Scripts/python -m pytest server/tests`.

| Req ID | Requirement (short) | Test level | Test file | Test name | Status |
|---|---|---|---|---|---|
| REQ-001 | Scribe path unchanged | unit | server/tests/test_partner.py | test_scribe_prompt_is_unchanged; test_scribe_call_still_uses_the_board_model_and_1500_tokens | green |
| REQ-001 | Room batching unchanged | unit | app/tests/partnerBrain.test.ts | room speech still goes to the scribe in batches | green |
| REQ-002 | Partner model setting, ≥4000 tokens | unit | server/tests/test_partner.py | test_partner_model_defaults_to_sonnet_and_is_configurable; test_partner_call_uses_partner_model_no_tools_and_streams | green |
| REQ-003 | "Board, …" goes to partner with deck | unit | app/tests/partnerBrain.test.ts | "Board, …" goes to the partner with the whole deck | green |
| REQ-004 | Deck text | unit | app/tests/partner.test.ts | lists every slide…; shows nesting and ticks; stays under its size cap | green |
| REQ-005 | `slide` op | unit | app/tests/partner.test.ts | compares across slides: a new slide with insights | green |
| REQ-006 | `copy` op | unit | app/tests/partner.test.ts | copies items from another slide…; copy to another existing slide opens it first | green |
| REQ-007 | `rename category` | unit | app/tests/partner.test.ts | renames a heading and keeps its items; refuses to rename a heading onto another one | green |
| REQ-008 | `insight`, marked | unit + DOM | app/tests/partner.test.ts, app/tests/partnerList.test.ts | marks an insight as the model's synthesis; insights in the list are marked | green |
| REQ-009 | `lens` | unit | app/tests/partner.test.ts | a lens opens a templated slide…; a second lens does not steal the link | green |
| REQ-010 | `suggest` → chip only | unit | app/tests/partner.test.ts | suggest only shows a chip | green |
| REQ-011 | Accept by click / "Board, yes" / bare yes in PTT | unit | app/tests/partner.test.ts, app/tests/partnerBrain.test.ts | chips: adds…accepts; "Board, yes"…; accepting a chip asks the partner; a bare "yes" in push-to-talk | green |
| REQ-012 | Dismiss | unit | app/tests/partner.test.ts | chips: …dismisses; "Board, no" | green |
| REQ-013 | `card` | unit | app/tests/partner.test.ts | suggest only shows a chip; card asks the card path | green |
| REQ-014 | Undo, incl. model slide | unit | app/tests/partner.test.ts | undo takes out the insights, then the empty model slide; never removes a person's slide | green |
| REQ-015 | Refuse remove/stale, apply rest | unit | app/tests/partner.test.ts | refuses remove and stale ids, and applies the rest | green |
| REQ-016 | Scribe can't use partner verbs | unit | app/tests/partner.test.ts | refuses partner verbs from the scribe; a scribe LineStream refuses an insight line | green |
| REQ-017 | Proactive look on a pause, own lane | unit | app/tests/partnerBrain.test.ts | proactive suggestions (4 tests) | green |
| REQ-018 | Proactive: one suggest only | unit | app/tests/partner.test.ts | in a proactive look, only one suggestion gets through | green |
| REQ-019 | Opening a slide clears chips | unit | app/tests/partner.test.ts | opening a slide clears them | green |
| REQ-020 | No tools | unit | server/tests/test_partner.py | test_partner_call_uses_partner_model_no_tools_and_streams | green |
| REQ-021 | Partner off → scribe directed | unit | app/tests/partnerBrain.test.ts, server/tests/test_partner.py | with the partner off…; test_partner_can_be_switched_off | green |
| REQ-022 | Usage logged as partner | unit | server/tests/test_partner.py | test_partner_usage_is_logged_as_partner | green |
| REQ-023 | Partner / scribe toggle | unit | app/tests/partner.test.ts, app/tests/partnerBrain.test.ts | "Board, scribe mode" and "Board, partner mode" are instant; routes "Board, …" by the mode; in scribe mode the partner never looks | green |
| DOD-3 | Manual compare + chip check | manual | docs/dry-run.md §4 "Thinking partner" | — | see report |
| DOD-4 | Dry run still passes | manual | docs/dry-run.md | — | see report |

Not automated: the `/api/partner` FastAPI route itself (importing `app.py` loads Whisper); its checks live in `prompts.check_partner`, which is tested. Rendering of the ✦ marker in the SVG map is checked by eye (the list view is tested in jsdom).
