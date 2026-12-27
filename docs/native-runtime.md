# Native runtime evidence

Run `python -B tools/audit_native.py D:/random` with the Steam library at
`D:/SteamLibrary/steamapps/common` or pass `--common PATH`. The tool reads
the two local executables and the pinned story streams. It checks hashes,
skipped record counts, signed trophy operands and the direct argument transfer.
It lists candidate handler addresses and probes task calls in the existing
symbolic model. The other findings below come from
manual x64 control-flow and data-flow inspection. All addresses are hexadecimal
RVAs, with AIR first in pairs. The preferred image base is 0x140000000.

The analysis assumes the code in `AIR..exe` and `Kanon..exe` represents the
Steam runtime for builds 25389580 and 25386434. The audit pins their SHA-256
values separately from the installed files in `persistence.json`. Both installed
files enter through an additional `.bind` section. The seven other shared
sections besides `.text`, including the unwind tables, match byte for byte.
These observations are outside the Lean certificate and must stay out of
player-facing projections until verified there.

## Achievement requests

The record parser at 182F30 / 17F4C0 reads the opcode byte at +2 and flags
at +3. Bits 0 and 1 each consume a 16-bit field in order. For 0x17A only
bit 0 is set. The handler at 1979BC / 193C50 calls 1B2450 / 1ABCF0 with
default zero and passes the signed result unchanged in EDX to 2D4010 /
2CE7D0. For every observed marker the formula is

```
n = i16le(record, 6)
key = format("ACHIEVEMENT_%03d", n)     if 0 <= n < N
N = 15 (AIR), 14 (Kanon)
```

The initializer at 2D3C70 / 2CE430 formats consecutive indices starting
at zero into entries of stride 0x138. The setter reads the name at entry
offset 8. The direct markers cover 1–12 / 1–11 exactly once each. The
scene and offset inventory is `data/source/<Game>/vm.json` under `markers`.

* The stats callback sets readiness at object +0xE1C (2D41D3 / 2CE993).
  The ready path issues SetAchievement and StoreStats (vtable +0x38 and
  +0x50). The completion loop starts at 1, queries GetAchievement (+0x30)
  for each entry through N−1 and stops on a false byte at entry +0x130.
  Passing every check requests index 0. This includes both collection
  entries. The loop tests the output bytes without checking the API return
  value. A request does not establish a successful Steam grant.
* At the gallery and music task checks the predicate is signed integer
  division `100 * (total - missing) / total == 100` for positive totals.
  Both tasks pass −1 to aggregate across the collection. The checks execute
  in the respective task methods, independently of the script trophy opcode.
* **GALLERY** requests 13 / 12 at 6E9FA / 6C1BC. AIR initializes three
  pages at 6DA99 and selects four if register 12079 is nonzero or
  `u32[57D584] == 1`. The comparison at 6E9A5 skips the entire award check
  unless the count is four. Clearing only the first three pages cannot pass.
  Kanon aggregates the page count from BC9274 (741AF, 74250).
* Total and missing functions are 76A50 and 76AE0 / 741A0 and 74250.
  Negative slots expand group `~slot` with zero-based indices. The inner
  loops at 1F512–1F5B3 / 6B2E2–6B396 test **each variant** using its own
  resolved flag. An invalid flag also counts as missing. AIR's separate
  negative-variant lookup at 1F15B–1F1C7 can return the first available
  image, whereas the missing loop supplies a nonnegative variant index.
  Expanding the pinned gallery pages gives 38+32+25+28 = 123 and
  30+31+21+24+35 = 141 entries, counting occurrences.
* **MUSIC** requests 14 / 13 at 83E3A / 81282. Total is the difference
  of two task fields at 84720 / 81C40. The missing loop at 84730 / 81C50
  walks rows of stride 0x90 / 0x80. It ignores ID 0 and skips the check
  when the override at 57D584 / 57A9C4 equals 1. ID −1 substitutes the
  current track. For other nonzero IDs, subtract the runtime base, require
  an index in 1..limit and test bit index−1. Invalid or unset entries
  increment missing. The archive directory count alone is insufficient.

## Title selection

The override counter `u32[57D584]` is unchanged by script code. It cycles
0,1,2,3,0 only when byte `108B5B8` has bit 0 set and a WM_KEYDOWN for F11
(`VK_7A`) reaches `2DA9D0`; the predicates at 7C0A0/80800 test it as nonzero,
whereas the AIR title selector and gallery page count test exactly value 1.
Its ordinary-player reachability is still unverified.

AIR's chapter selector at 312D2E–312DDE computes the number of entries
at object +0xB828. Let F(i) be a nonzero read of register i.

```
if F(12077) or u32[57D584] == 1: count = 4
else if F(12076):                count = 3
else if F(12073) and F(12074) and F(12075): count = 2
else:                            count = 1
```

3131F9–31363E iterates the prefix of DREAM (seen170), SUMMER (seen700),
AIR (seen163), First Sky (seen800). Later flags take priority even on
inconsistent input. The three DREAM writes are in seen241, seen501 and
seen610. SUMMER writes 12076 near its exit. First Sky is selectable with
12077, before its own 12083 write. The separate stage calculation at
323250 returns 3/2/1/0 without the override. The comparison with 14001
at 323310 is separate from the selector. The override is mutable at
2DAAA9–2DAAC0. Its availability to ordinary players is unverified.

Kanon registers its title object at 2CFF13 (168A8E0, vtable 493E20).
The update at 319FA0 calls 3174D0 and starts title music 100012 via
31A104–31A109. Kanon also contains a `cScenarioSelect` class and the
`scn01_01`..`scn05_01` strings at 30CD30, but the title registration at
316D80 does not register `task::ScenarioSelect` and the binary lacks that
task-name string. The leftover constructor at 1D2B0 sets its vtable, and
30CD30 fills all five slots and derives each enabled byte from a
string-hash lookup and scenario table rather than 12001/12002 progress.
The whole Kanon title method range 315000–31C000 contains no direct call
to the register getter 1023C0 or setter 1028A0; in AIR the title range
only calls 1041F0 at 323267–32341F (12073–12077, 12079, 14001) and
31F8FC (14001), plus one 104690 write at 31F918 (14001). AIR's title
labels are assembled by the LabelSelect method at 31E3F0, where two
optional entries depend on dwords +0x10028 and +0x1002C; no static
writer to those two fields was found, so they are not proven to come
from script registers. Full top-level button conditions, including load
availability, are therefore not register-predicates in these methods,
but the non-register sources (slot metadata, UI state) remain open.

## Resources without direct story operands

The missing link is the one-based task index in the 0x7C family. Read
the signed word after the optional fields and look up entry index−1 in
the NUL-separated `_task` directory. The native lookups at 1B2203 /
1ABAA3 read a pointer at `base + 8*index - 8`. Dispatch calls vtable
+0x130 at 197BEC or 197C04 / 193E71 or 193E87. The following table
joins that entry to the same class's +0x60 method containing the resource
logic. Each listed record has a fetch witness under the existing entry
and reduction assumptions. Parentheses give the first task argument.

| Task and index | Registration / vtable | +0x130 / +0x60 | Story calls |
| --- | --- | --- | --- |
| AIR EndRoll900, 4 | 2F5243 / 498D88 | 35C830 / 35CE90 | seen241+399520 (2), seen501+483276 (0), seen610+295798 (1) |
| AIR EndRoll995, 3 | 2F52E3 / 499030 | 35EF30 / 35F270 | seen420+355608 (1) |
| AIR EventScroll, 7 | 2F5563 / 4996D0 | 361770 / 361A10 | seen444+21896 (1), +22476 (2), +22686 (0) |
| Kanon Kanon_EndRoll, 12 | 2EF7C3 / 495A40 | 3514D0 / 351A20 | seen236+345996 (0), seen248+235700 (0), seen288+385852 (1), seen401+340380 (1), seen412+300560 (1), seen424+100796 (1) |

| Game and ID | Native evidence |
| --- | --- |
| AIR 1162 | cEventScroll resolves type 2 at 361A5C–361A6E and writes 1 to the in-range CG bit at 361A92. |
| AIR 1142 | cEndRoll995 passes 1142 at 35F628 to 1F5ED0. Its registration path at 1F607A checks register 30022 for zero, resolves a type 0 alias with an original-ID fallback, then calls 79330 for the type 2 CG bit. It resets 30022 at 1F60CA. |
| AIR 100025 | cEndRoll900 checks signed field +0xDDC ≥ 0 at 35CF6E, loads the ID at 35CF81 and sets the in-range music bit at 35CFE2. |
| AIR 100026 | cEndRoll995 uses this ID at 35F338 and 35F593 with music writes at 35F363 and 35F5F8. |
| Kanon 100021 | cKanon_EndRoll passes this ID to 3558B0 at 351E32 and 351EC7. The range-checked music bit write is at 35597A. |

All five have native uses. A fetch does not imply completion of the task.
The AIR entry methods return early when `i32[158FF80] > 0` or
`u8[117C618] != 0`. The Kanon equivalents are 14D6ED0 and 1110638.
EventScroll argument 1 reaches the start call at 361810. The two AIR
end rolls also write register 26003 on their start paths at 35C8B3 and
35EFA5. A combined 100% proof still needs scheduling, skip behavior,
alias resolution and persistence across runs.

The separate `_varset_システムフラグ` scene (excluded by `scenes()` because
its name starts with `_`) is a debug collection switcher, not a story path:
its 0x17E text lists `全てOFF / 全てON / キャンセル`, 22001 selects a branch,
and blocks of 0x78 / 0x7B records call the CG / music bit setters for every
indexed ID and track (including all five IDs above). Its two branches clear
(explicit false byte) or set (missing byte defaults to 1) every bit.

## System data

The register read at 1043BC / 10258C selects offset +0x177E of the
SystemData object passed in RCX (the VM keeps that object at +0x150),
not of the VM object itself. For `i = register - 12001` within the
configured range, the byte offset
relative to that base is `i >> 3` and the mask is `1 << (i & 7)`
(105860 / 103A30). The backing capacity is 250 bytes. Only 12001 and
12002 are named in Kanon. AIR 12073–12077 use byte 9, masks 1 through
16 in powers of two. 12079 uses byte 9 mask 0x40, 12083 byte 10 mask
0x04, and 12089 byte 11 mask 1.

The system writer at 15B600 / 157D40 emits little-endian u32 byte lengths
followed by the indicated payload. Relative to a fresh **decoded system
stream** the first length is zero, followed by the varS1 length at +4
and the packed bytes at +8. The reader consumes the first length even if
nonzero, so the general varS1 start is `8 + firstLength`. Check the
declared length before reading a bit. The next three length-prefixed
arrays hold 8-, 16- and 32-bit values. Then come length-prefixed CG
(250 bytes) and music (125 bytes) bitmaps. These are stream offsets,
not offsets in compressed files or ordinary scenario slots.

The four element counts come from signed 16-bit fields at byte offsets
12–18 in SCRIPT.PAK entry `_varnum` (875A6–87612 / 849E6–84A52).
For a new system stream with the zero prefix, the following decimal
offsets point to the first data byte after each size field.

| Build | Counts (bits, bytes, words, dwords) | varS1 | CG | Music |
| --- | --- | --- | --- | --- |
| AIR | 89, 1, 0, 0 | 8 | 37 | 291 |
| Kanon | 2, 0, 0, 0 | 8 | 25 | 279 |

The save dispatcher writes the system blob only for negative slot
requests: 1E9658–1E9743 serializes at 15B600, appends the System Data
record through 28C360, and sets the slot field at context+0xC99B8 to 0
(1E9658), so this is slot 0 / `data000.dat`. Slot 255 takes a separate
branch at 1E8D58: 17C6A0, then 28C360 with `Voice Collection Data`, and
never calls 15B600; it is `data255.dat`. Both 288D00 special checks
(289175–2891B6) test `data000.dat` and `data255.dat` existence.

Remote-storage I/O goes through wrappers: 0xA84A0 tests FileExists
(vtable +0x68), reads the size (+0x78) and calls FileRead (+8); 0xA8630
calls FileWrite (vtable +0) with the whole stream. The hash helper
0x1E6E0 is XXH64 (constants 0xC2B2AE3D27D4EB4F and 0x61C8864E7A143579
at 1E719–1E743). 0x90B00 at 90B34 reads a leading u64 and compares it
with 1E6E0 over the remaining bytes; the `config` chunk payload uses
this leading-hash form. 0x288D00's info and dat checks do the same at
280EED and 2899DD. A live `config2.dat` fixture in both installed
profiles (18 bytes each) shows `u32 6 || "config2\0" || 6-byte payload`
(AIR payload `00 00 01 0E 00 01`, Kanon `00 01 01 0E 00 01`).

The slot writer 28A470 consumes the source stream (for the system path,
the SaveDataMan+0xC7830 stream built by 15B600), hashes the payload with
1E6E0 at 28A6D7, then emits a serialized `SAVEDATA` tag (0xA6A10 at
28A71A), the u64 hash at 28A7D3 and the payload at 28A89A. The system
and slot-255 closures at 1EB610 / 1EB7A0 pass r9b=0, taking the direct
copy path 0xA6F20 at 28A6C7; only the ordinary slot closure at 1EB730
passes r9b=1 and goes through 149EC0/24880 at 28A641–28A6CE. Thus the
SystemData stream bytes are stored directly in the slot-0 payload, but
the exact prefix size produced by 0xA6A10 (before the u64 hash and
payload) is not fixed here. Relative to the decoded 15B600 stream, the
12001..12088 bytes remain at `8 + (id - 12001)//8`, bit
`(id - 12001) % 8`, LSB first; a real `.dat` fixture is still needed to
turn the outer tag size into an absolute file offset.

Use the resolved zero-based gallery flag index, never the raw image ID
as a bit index. The pinned AIR reverse directory gives indices 141 and
161 for 1142 and 1162. Those correspond to byte 54 mask 0x20 and byte
57 mask 0x02 in this layout. These are predictions for a matching decoded
stream, pending an independent save fixture.

The reader at 15CD80 / 1594C0 snapshots current VM flags, ORs incoming
varS1 bytes into them (15D01C / 15975C), and copies back at 15D9B1 /
15A0F1. CG and music also merge by OR at 15D315 and 15D3E5 / 159A55
and 159B25. This is a property of this reader. A prior reset changes
the result, and a script can still explicitly clear a flag.

* Startup calls initialization, selects slot 0, reads it, and on success
  invokes the system reader (2D4872–2D48B8 / 2CF032–2CF078). A second
  path selects 0 and initializes after a successful read (2D7085–2D70D7 /
  2D1815–2D1866). AIR's file reader checks SAVEDATA, consumes an eight-byte
  field and compares it with the result of 1E6E0 before decoding at 28BAD8.
* The save dispatcher at 1E8D58 / 1E1C28 separates 255. Its writer at
  17C6A0 / 178E60 starts with u32 30 and bypasses the normal system
  serialization path. Negative requests jump to system serialization at
  1E9658 / 1E2489. Applying the slot 0 offsets to 255 is unsupported.
* AIR reads the config.dat wrapper at 2CE1A9–2CE241 as a four-byte
  length, a NUL-terminated `config` tag and a bounded payload. At 90B34
  it compares the leading eight-byte field with the result of 1E6E0 on
  the remaining stream before dispatch through vtable 47DC10 slot +0x10
  to 61360. This is a separate parser from the slot 0 system reader.
* The application method at 2D5F90 / 2D0750 measures a serialized stream,
  merges the retained input, serializes again and calls the config.dat
  routine. The complete config wrapper, slot 255 fields, event-to-flush
  order and durability on forced exit are unresolved. No matching full
  saves were available for a round trip. Do not infer global unlocks from
  the existing Kanon scenario metadata parser.

## Scope of opcode reduction

The primary dispatch uses a byte map indexed by opcode+1 for codes 0..126.
Its fallthrough is 18F217 / 18B610. Game-specific dispatch runs next
(2F7520 / 2F1DC0), followed by the table indexed by opcode−26 for
26..134. The audit prints both table candidates even if an earlier
handler consumes the operation. The high byte changes the operand cursor.

Unconditional native inertness is false. Examples from the skipped set include

* 0x10B (96 / 89 records) writes indexed state via +0x25B8 / +0x2590
  at 18DBF3–18DC03 / 18A126–18A141.
* 0x318 (6 / 1) can restore current PC (+0x20) into next PC (+0x24)
  and clear +0x120 at 18ED8C / 18B198. A retry is distinct from taking
  another story branch. AIR 0x37 also has a retry at 18F592.
* AIR 0x89 (11,966) is not unhandled: after the primary/secondary tables
  miss, the game-specific dispatcher 2F7520 handles low bytes 0x79 and
  0x89 (only when register 26021 is zero). The 0x89 branch at 2F755A
  reads registers 26021, 101, 8001 and 8002, updates UI globals, calls
  1F5ED0 and writes register 8002 (0x1F42) to 0 through 104690 at
  2F7824/2F7848. The 0x79 branch at 2F785F reads a signed operand and
  has a retry path for value 998. Both break a no-effect claim, although
  the touched registers lie outside the model's TEST/COPY read set.
* Every AIR 0x89 record immediately follows a 0x13E record (both counts
  11,966) and no branch in the primary/secondary executors names 0x89;
  the 0x89 side effects are therefore conditional on the game-specific
  layer. Kanon has no 0x89 records in the skipped set.
* 0x17A issues achievement requests and 0x7C can dispatch indirectly
  (197B2D / 193DB4). EndRoll995 also clears script state at +0x120
  and +0x48 on its start path (35EFAA–35EFB3).
* The simple handler at 0x29/0x129 writes script register 30010 (0x753A)
  at 197265 and calls 15B550 for the 10D2460 bitset; 0x6B/0x16B writes
  register 26033 (0x65B1) and sets the music bit at 195AC8; 0x324 writes
  registers 30010, 30013, 30020 and 30024 (0x753A/0x753D/0x7544/0x7548)
  and 0x377 writes 26003, 26017 and 26038 (0x6593/0x65A1/0x65B6).
  None of these IDs is in the pinned TEST/COPY read set; they break a
  universal no-effect claim rather than the current register projection.
* Nested execution uses a dedicated child VM at 1588D90. 180100 copies
  parent fields into it through 180390, whose memcpy at 1805A1 copies
  0x9C8 bytes from parent+0x158 to child+0x158 while 180100 restores
  child-specific pointers including +0x150 (18012B–180172). The separate
  initializer 181EC0 additionally copies the parent's 0x3D28-byte
  SystemData block from [parent+0x150] to [child+0x150] at
  181F4A–181F5F and points the copy's first qword back at the child
  (181F6B–181F70). No copy of that block back to the parent was found
  in the nested 190140–19020C loop; the child's own +0x150 buffer is
  preserved rather than aliased. Global setters such as 15B550 and the
  reuse of the child buffer still need explicit coverage, so the
  nested paths remain outside a completed reduction theorem.

These witnesses refute a no-effects interpretation. They do not prove
that a different menu or ending follows. A reduction proof still needs
to preserve guard inputs, saved values and observable successors across
each handler, including nested task calls and the termination of retries
under stated scheduling assumptions. Keep `assumed_inert` conditional.
