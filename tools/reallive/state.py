"""Portable menu and ending checkpoints for the text-enabled player."""
from collections import deque
from hashlib import sha256
import json

from .seen import HASHES
from .vm import HISTORY_LIMIT, Line, Snapshot


def digest(payload):
    return sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def save_state(path, game, vm):
    state = vm.snapshot()
    payload = dict(version=1, game=game, archive=HASHES[game], scene=state.scene, pc=state.pc,
                   stack=state.stack, result=state.result, steps=state.steps, transfer=state.transfer,
                   story=[[bank, index, value] for (bank, index), value in state.story.items()],
                   globals=list(state.globals.items()), history=list(state.history))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(dict(sha256=digest(payload), state=payload)), encoding="utf-8")


def load_state(path, game, program):
    try:
        document = json.loads(path.read_bytes())
        data = document["state"]
        if digest(data) != document["sha256"]:
            raise ValueError("Snapshot SHA-256 mismatch")
        if (data["version"], data["game"], data["archive"]) != (1, game, HASHES[game]):
            raise ValueError("Snapshot version, game or archive mismatch")
        if program[data["scene"]][data["pc"]][0] not in ("menu", "exit"):
            raise ValueError("Snapshot is not paused at a menu or exit")
        return Snapshot(data["scene"], data["pc"], [tuple(frame) for frame in data["stack"]],
                        {(b, i): v for b, i, v in data["story"]}, dict(data["globals"]),
                        data["result"], data["steps"], data["transfer"] and tuple(data["transfer"]),
                        deque((Line(*row) for row in data["history"]), maxlen=HISTORY_LIMIT))
    except (KeyError, TypeError) as error:
        raise ValueError(f"Invalid snapshot {path}") from error
