#!/usr/bin/env python3
"""Closeout project step: count the board for the rollup row and print the STEP RETURN block.

Named by `.claude/closeout.yaml`; the shared closeout writes the values to the vault hub.
The count rule is defined in the Orchestrator vault, `Areas/Claude/Step 3C contract.md`,
"Manifests" (Summon Manager). Read only.

The board holds open designed work only (Claude Infrastructure Decision Log, 2026-11-29): a ticked box
left on it exits 1, so growth fails loudly.

Exit 1, with the reason on stderr and no block, when the board cannot be trusted: the closeout
then writes no values and the row's checked date goes stale, which is the drift signal.

Usage: scripts/closeout-step.py [--board PATH]        (PATH is for tests)
"""
from __future__ import annotations

import argparse
import datetime
import re
import sys
from pathlib import Path

LIST_PATH = "~/Development/summon-manager/TODO.md"
OPEN_BOX = "- [ ] "
TICKED_BOX = re.compile(r"\s*(?:[-*+]|[0-9]+[.)])[ \t]+\[[xX]\](?=\s|$)")
REVIEW = re.compile(r"(?i)(?:^|\s)review\s*:\s*(\S*)")
ISO_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
FENCE = re.compile(r" {0,3}(`{3,}|~{3,})(.*)")


def real_date(raw, line):
    try:
        if not ISO_DATE.fullmatch(raw):
            raise ValueError
        return datetime.date.fromisoformat(raw)
    except ValueError:
        raise ValueError("review value %r is not a real YYYY-MM-DD date: %s" % (raw, line))


def count(text):
    """Return (open, earliest review date or None); ValueError when untrustworthy."""
    opened = 0
    reviews = []
    ticked = []
    fence = None
    for number, line in enumerate(text.split("\n"), 1):
        m = FENCE.fullmatch(line)
        if fence:
            if m and m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence) and not m.group(2).strip():
                fence = None
            continue
        if m and not (m.group(1)[0] == "`" and "`" in m.group(2)):
            fence = m.group(1)
            continue
        if TICKED_BOX.match(line):
            ticked.append(number)
            continue
        if not line.startswith(OPEN_BOX):
            continue
        opened += 1
        reviews.extend(real_date(raw, line) for raw in REVIEW.findall(line))
    if fence:
        raise ValueError("a code fence is never closed; the count below it cannot be trusted")
    if ticked:
        raise ValueError("ticked box on the board at line(s) %s: delete a shipped chunk's line (git history is the record), do not tick it"
                         % ", ".join(str(n) for n in ticked))
    return opened, min(reviews) if reviews else None


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    root = Path(__file__).resolve().parent.parent
    ap.add_argument("--board", default=str(root / "TODO.md"))
    a = ap.parse_args()
    stub = Path(a.board).with_name(".%s.icloud" % Path(a.board).name)
    if stub.exists():
        print("closeout-step: %s is evicted by iCloud; run brctl download on it, then rerun" % a.board, file=sys.stderr)
        return 1
    try:
        opened, review = count(Path(a.board).read_text(encoding="utf-8"))
    except (OSError, UnicodeError, ValueError) as e:
        print("closeout-step: %s: %s" % (a.board, e), file=sys.stderr)
        return 1
    rev = review.isoformat() if review else "none"
    print("STEP RETURN")
    print("summary: board counted: %d open, 0 blocked, earliest review %s" % (opened, rev))
    print("registry: none")
    print("rollup: open=%d blocked=0 review=%s list=%s" % (opened, rev, LIST_PATH))
    print("memory: none")
    print("problems: none")
    return 0


if __name__ == "__main__":
    sys.exit(main())
