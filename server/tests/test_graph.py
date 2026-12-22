"""Slice 14: the scribe and the partner learn relations and memberships (REQ-013). Spec: docs/graph.spec.md"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from prompts import BOARD_SYSTEM, PARTNER_SYSTEM  # noqa: E402


def test_both_prompts_teach_item_relations_and_memberships():
    for name, p in (("scribe", BOARD_SYSTEM), ("partner", PARTNER_SYSTEM)):
        assert 'link #3 -> #5 "label"' in p, f"{name}: relation between two items"
        assert 'also #3 in "Category"' in p, f"{name}: an item in another category too"
        assert "graph" in p, f"{name}: the graph template is one it can choose"


def test_the_scribe_links_only_what_was_said():
    assert "Relations:" in BOARD_SYSTEM and "only when someone says how two items connect" in BOARD_SYSTEM
    assert "belongs to several" in BOARD_SYSTEM


def test_only_people_remove_relations():
    assert "R2" in BOARD_SYSTEM and "cannot" in BOARD_SYSTEM.lower()
