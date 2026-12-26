"""Concrete execution of retained Steam rows for differential observations."""
from bisect import bisect_left
import json
from pathlib import Path
from collections import Counter, defaultdict

from pak_search import ADD, CALL, COPY, EXIT, JUMPS, MENU, RETURN, SET, SUB, TEST, TRANSFER


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


class Steam:
    def __init__(self, game):
        path = Path(__file__).resolve().parents[2] / "data" / "source" / game / "vm.json"
        model = json.loads(path.read_bytes())
        self.code = {(s, pc): (op, arg, after) for s, pc, op, arg, after in model["program"]}
        self.offsets = defaultdict(list)
        for scene, pc in sorted(self.code):
            self.offsets[scene].append(pc)

    def replay(self, entry, history, answers, end):
        regs = Counter({12001: history & 1, 12002: history >> 1})
        scene, after = entry, 0
        stack, scores, guards, carry = [], [], {}, []
        for _ in range(10000):
            offsets = self.offsets[scene]
            pc = offsets[bisect_left(offsets, after)]
            op, args, after = self.code[scene, pc]
            site = f"{scene}+{pc}"
            if op == MENU:
                key, pick = answers[len(scores)]
                require(site == key and 0 <= pick < args[1], (site, key, pick))
                scores.append((regs[6005], regs[6002], regs[6003]))
                regs[args[0]] = pick
            elif op in (1, SET):
                regs[args[0]] = args[1]
            elif op == COPY:
                regs[args[0]] = regs[args[1]]
            elif op in (ADD, SUB):
                regs[args[0]] += args[1]
            elif op == TEST:
                reg, cmp, value, target = args
                x = regs[reg]
                ok = {"==": x == value, "!=": x != value, "<=": x <= value}[cmp]
                guards[f"{site}:{ok}"] = len(scores)
                if not ok:
                    after = target
            elif op in JUMPS:
                after = args
            elif op == TRANSFER:
                scene, after = args, 0
            elif op == CALL:
                stack.append((scene, after))
                scene, after = args
            elif op in (RETURN, 0x119):
                scene, after = stack.pop()
            elif op == EXIT:
                require(not stack, site)
                if site == "seen241+415282":
                    carry = [regs[i] for i in range(12001, 12070)]
                    if len(scores) < len(answers):
                        regs = Counter({12001+i: v for i, v in enumerate(carry)})
                        scene, after = "seen163", 0
                        continue
                require(site == end and len(scores) == len(answers), (site, end, len(scores)))
                return scores, guards, carry, regs
            else:
                raise ValueError((site, op))
        raise ValueError("Steam instruction limit")
