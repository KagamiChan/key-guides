# @key-guides/planner

Use the planner graph from the [compiler](../compiler/README.md) and the starting roots from the game's policy. `replay` accepts an ordered list of confirmed picks and keeps each compatible history. Check `run.conflict !== undefined` before planning. A conflict at index zero means the first visit was inconsistent.

`plan` returns a result for each surviving history. Compare `keep` with the recorded visit count to find the point from which the player can follow the proposed witness. A null result means the goal is unavailable in that history. A conditional event can require a complete prior chapter run.

Use `opportunities` for route loss warnings and `savePoints` for pairs of choices at the current menu that preserve two different endings across all surviving histories. The host owns progress and save handling.
