"""Read the 10002 Memorial Edition archive format without extracting files."""
import hashlib
from pathlib import Path
import struct


# Format table from libreallive/compression.cc (eglaysher/rlvm).
# Copyright (c) 2006, 2007 Peter Jolly
#
# Permission is hereby granted, free of charge, to any person
# obtaining a copy of this software and associated documentation
# files (the "Software"), to deal in the Software without
# restriction, including without limitation the rights to use, copy,
# modify, merge, publish, distribute, sublicense, and/or sell copies
# of the Software, and to permit persons to whom the Software is
# furnished to do so, subject to the following conditions:
#
# The above copyright notice and this permission notice shall be
# included in all copies or substantial portions of the Software.
#
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
# EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
# MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
# NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
# BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
# ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
# CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.
#
MASK = bytes.fromhex("""
8be55dc3a1e030440085c074095f5e33c05b8be55dc38b450c85c075148b55ec
83c220526a00e8f528010083c40889450c8b45e46a006a005053ff1534b14300
8b451085c074058b4dec89088a45f084c07578a1e03044008b7de88b750c85c0
75448b1dd0b0430085ff763781ff000004006a0076438b45f88d55fc52680000
04005650ff152cb143006a05ffd3a1e030440081ef0000040081c60000040085
c074c58b5df853e8f4fbffff8b450c83c4045f5e5b8be55dc38b55f88d4dfc51
575652ff152cb14300ebd88b45e883c020506a00e8472801008b7de88945f48b
f0a1e030440083c40885c075568b1dd0b0430085ff764981ff000004006a0076
""")

HASHES = {
    "AIR": "b2e368f2921585c985577d3fbd0e677ad13be3c686ebc0759894b9401f8bf54f",
    "Kanon": "3053ae390ccd11b4a87c990ba0abdeaa48c445e45f8edd4766bce378b2a1fa99",
}


def expand(block, size):
    data = bytes(x ^ MASK[i % 256] for i, x in enumerate(block))
    if len(data) < 8 or struct.unpack_from("<II", data) != (len(block), size):
        raise ValueError("Bad compressed header")
    out = bytearray()
    p = 8
    while len(out) < size:
        if p >= len(data):
            raise ValueError("Missing flag byte")
        flags = data[p]
        p += 1
        for bit in range(8):
            if len(out) == size:
                break
            literal = flags & (1 << bit)
            if p + (1 if literal else 2) > len(data):
                raise ValueError("Truncated compressed token")
            if literal:
                out.append(data[p])
                p += 1
            else:
                token = data[p] | data[p + 1] << 8
                p += 2
                distance, count = token >> 4, (token & 15) + 2
                if not 0 < distance <= len(out) or len(out) + count > size:
                    raise ValueError("Bad back-reference")
                for _ in range(count):
                    out.append(out[-distance])
    return bytes(out)


def archive(root: Path, game=None):
    path = root / "SETUPDATA/GAMEDATA/Seen.txt" if root.is_dir() else root
    data = path.read_bytes()
    if game and hashlib.sha256(data).hexdigest() != HASHES[game]:
        raise ValueError(f"Unexpected {game} Seen.txt SHA-256")
    if len(data) < 80000:
        raise ValueError("Truncated scenario directory")
    for scene, (start, length) in enumerate(struct.iter_unpack("<II", data[:80000])):
        if not length:
            continue
        if start < 80000 or length < 464 or start + length > len(data):
            raise ValueError(f"Invalid scenario extent {scene}")
        h = struct.unpack_from("<11I", data, start)
        if h[:2] != (464, 10002) or h[8] < 464 or h[8] + h[10] != length:
            raise ValueError(f"Unsupported scenario header {scene}")
        yield scene, expand(data[start + h[8]:start + length], h[9])
