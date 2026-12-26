"""Instruction decoder for ME story scripts. Offsets refer to expanded bytes."""
import re
import struct

# Presentation commands used by the pinned builds. Do not accept entire modules.
PRESENTATION = {
    (0, 3): {3, 17, 102, 151, 161, 205},
    (0, 10): {36},
    (1, 4): {0, 100, 101, 110, 111, 114, 116, 120, 121, 130, 204, 205,
             300, 332, 350, 351, 352, 353, 354, 462, 463, 600, 601, 610, 800, 1231, 2250, 3503,
             464, 465, 466, 467, 468, 469, 620, 630, 1211, 1212, 2001, 2051},
    (1, 12): {3300},
    (1, 20): {0, 2, 5, 105, 106, 1002},
    (1, 21): {0, 2, 5, 20},
    (1, 30): {0, 2, 20, 22},
    (1, 31): {0},
    (1, 33): {16, 31, 32, 70, 73, 74, 75, 77, 100, 101, 201, 300, 301,
              1050, 1051, 1053, 402, 1056, 1100, 1101, 1201, 1300, 1301, 1401},
    (1, 40): {100},
    (1, 41): {0, 20},
    (1, 60): {1, 2, 111},
    (1, 61): {10, 11, 111},
    (1, 62): {10},
    (1, 71): {1000, 1300},
    (1, 72): {1000, 1101, 1300},
    (1, 73): {1006, 2001},
    (1, 81): {1000, 1003, 1004, 1006, 1031, 1034, 1039},
    (1, 82): {1000, 1004, 1016, 1031, 1034, 1039},
    (1, 84): {1100},
}

# A CP932 trail byte may look like a command delimiter.
TEXT = re.compile(rb'(?:[\x81-\x9f\xe0-\xfc].|[\xa1-\xdf]|[ -~](?<![!#@$"]))+', re.S)
QUOTED = re.compile(rb'"(?:[\x81-\x9f\xe0-\xfc].|\\"|[^"])*"', re.S)
BANKS = {**dict(enumerate("ABCDEFG")), 25: "Z", 18: "S"}


class Decoder:
    def __init__(self, data):
        self.d = data
        self.p = 0

    def take(self, n):
        start = self.p
        self.p += n
        if self.p > len(self.d):
            raise ValueError("Truncated operand")
        return self.d[start:self.p]

    def expect(self, value):
        if self.take(len(value)) != value:
            raise ValueError(f"Expected {value!r}")

    def integer(self):
        return int.from_bytes(self.take(4), "little", signed=True)

    def atom(self):
        self.expect(b"$")
        bank = self.take(1)[0]
        if bank == 255:
            return self.integer()
        if bank == 200:
            return "R"
        if bank not in BANKS:
            raise ValueError(f"Unsupported bank {bank}")
        self.expect(b"[")
        index = self.expression()
        self.expect(b"]")
        return BANKS[bank], index

    def expression(self, minimum=0):
        if self.d[self.p] == 40:
            self.p += 1
            left = self.expression()
            self.expect(b")")
        else:
            left = self.atom()
        while self.d[self.p:self.p + 1] == b"\\":
            op = self.d[self.p + 1]
            power = {61: 1, 60: 2, 40: 3, 41: 3, 42: 3, 43: 3, 44: 3, 45: 3,
                     0: 4, 1: 4, 2: 5, 3: 5, 4: 5}.get(op)
            if power is None:
                raise ValueError(f"Unsupported expression operator {op}")
            if power < minimum:
                break
            self.p += 2
            left = op, left, self.expression(power + 1)
        return left

    def arguments(self):
        """Consume a presentation argument list including nested parameter groups."""
        self.expect(b"(")
        self.arguments_tail()

    def arguments_tail(self):
        while self.d[self.p] != 41:
            c = self.d[self.p]
            if c == 36:
                self.expression()
            elif c == 40:
                self.arguments()
            elif c == 34:
                quoted = QUOTED.match(self.d, self.p)
                if not quoted:
                    raise ValueError("Unterminated quote")
                self.p = quoted.end()
            elif c in (10, 97, 92):
                self.take(3 if c == 10 else 2)
            elif 129 <= c <= 159 or 224 <= c <= 252:
                self.take(2)
            elif 32 <= c <= 126 and c != 35:
                self.p += 1
            else:
                raise ValueError(f"Bad argument byte {c}")
        self.p += 1

    def command(self):
        t, mod, op, count, variant = struct.unpack("<BBHHB", self.take(7))
        if (t, mod) == (0, 1):
            if (op, count, variant) == (0, 0, 0):
                return "jump", self.integer()
            if (op, count, variant) == (5, 0, 0):
                return "gosub", self.integer()
            if (op, count, variant) == (10, 0, 0):
                return "return",
            if (op, count, variant) == (2, 0, 0):
                self.expect(b"(")
                test = self.expression()
                self.expect(b")")
                return "unless", test, self.integer()
            if op == 4 and variant == 0:
                key = self.expression()
                self.expect(b"{")
                cases = {}
                for _ in range(count):
                    self.expect(b"(")
                    value = None if self.d[self.p] == 41 else self.atom()
                    self.expect(b")")
                    cases[value] = self.integer()
                self.expect(b"}")
                return "case", key, cases
            if op in (11, 12) and (count, variant) in ((1, 0), (2, 1)):
                self.expect(b"(")
                scene = self.atom()
                entry = self.atom() if count == 2 else 0
                self.expect(b")")
                return ("call" if op == 12 else "go"), scene, entry
            if (op, count, variant) == (13, 0, 0):
                return "return",
        if (t, mod, op, variant) == (0, 2, 1, 0):
            self.expect(b"{\n")
            self.take(2)
            options = []
            for _ in range(count):
                end = self.d.index(b"\n", self.p)
                options.append(self.take(end - self.p).decode("cp932"))
                self.take(3)
            self.expect(b"}")
            return "menu", tuple(options)
        if (t, mod, op, variant) == (1, 11, 0, 0):
            self.expect(b"(")
            args = tuple(self.expression() for _ in range(count + 1))
            self.expect(b")")
            return "setarray", *args
        if (t, mod, op, count, variant) == (1, 11, 2, 3, 0):
            self.expect(b"(")
            args = self.atom(), self.atom(), self.atom()
            self.expect(b")")
            return "copy", *args
        if (t, mod, op, count, variant) == (1, 4, 1203, 0, 0):
            return "exit",
        if (t, mod) == (1, 10) and (op, count, variant) in ((0, 2, 0), (2, 2, 0), (17, 3, 1)):
            self.expect(b"(")
            first = self.atom()
            if op == 0:
                start = self.p
                self.arguments_tail()
                value = self.d[start:self.p - 1].lstrip(b",").strip(b'"').decode("cp932")
                return "string", first, value
            second = self.atom()
            if op == 17:
                width = self.atom()
                self.expect(b")")
                return "format", second, first, width
            self.expect(b")")
            return "append", first, second
        if (t, mod, op, count, variant) == (1, 4, 133, 4, 0):
            self.expect(b"(")
            outputs = tuple(self.atom() for _ in range(4))
            self.expect(b")")
            return "mouse", outputs
        if op not in PRESENTATION.get((t, mod), ()):
            raise ValueError(f"Unsupported opcode {(t, mod, op, count, variant)}")
        if self.d[self.p:self.p + 1] == b"(":
            self.arguments()
        elif count:
            raise ValueError("Missing arguments")
        if (t, mod) == (1, 4) and op in (
            110, 111, 114, 116, 332, 350, 351, 352, 353, 354,
            462, 463, 464, 465, 466, 467, 468, 469, 610, 630, 800,
        ):
            return "input", op

    def instruction(self, *, capture=False):
        c = self.take(1)
        if c in (b"\n", b"@", b"!"):
            self.take(2)
        elif c == b"#":
            return self.command()
        elif c == b"$":
            self.p -= 1
            dest = self.atom()
            self.expect(b"\\")
            op = self.take(1)[0]
            if not isinstance(dest, tuple) or op not in (20, 21, 30):
                raise ValueError(f"Invalid assignment {dest} {op}")
            return "write", dest, op, self.expression()
        else:
            match = (QUOTED if c == b'"' else TEXT).match(self.d, self.p - 1)
            if not match:
                raise ValueError(f"Bad instruction byte {c!r}")
            self.p = match.end()
            # An unquoted comma separates commands in the ME scripts.
            if capture and match.group() != b",":
                text = match.group().decode("cp932")
                if c == b'"':
                    text = text[1:-1].replace(r'\"', '"')
                if text.startswith("【") and "】" in text:
                    speaker, text = text[1:].split("】", 1)
                    return "text", speaker, text
                return "text", None, text


def decode(scene, data, *, stop=None, capture=False):
    """Validate exact targets even when eliding text, lines and rendering."""
    decoder = Decoder(data)
    boundaries = set()
    code = {}
    targets = set()
    while decoder.p < len(data):
        pc = decoder.p
        if pc == stop:
            boundaries.add(pc)
            code[pc] = ("exit",)
            break
        if data[pc] == 255 and data[pc:] == b"\xff" * 32 + b"\0":
            break
        boundaries.add(pc)
        try:
            ins = decoder.instruction(capture=capture)
        except (IndexError, ValueError) as error:
            raise ValueError(f"{scene}+{pc} at {decoder.p}: {error}") from error
        if ins:
            code[pc] = ins
            if ins[0] in ("jump", "unless", "gosub"):
                targets.add(ins[-1])
            if ins[0] == "case":
                targets.update(ins[-1].values())
    if targets - boundaries:
        raise ValueError(f"{scene}: invalid branch targets {targets - boundaries}")
    return code
