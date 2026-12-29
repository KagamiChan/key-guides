# Native runtime evidence

Run `python -B tools/audit_native.py D:/random` with the Steam library at
`D:/SteamLibrary/steamapps/common` or pass `--common PATH`. The tool reads
the two local executables, pinned story and PARAM archives, and resource
directories. It checks hashes, skipped record counts, signed trophy operands
and direct argument transfers.
Pass `--write` to refresh `achievements.json`, `admission.json`, `callbacks.json`, `collections.json`,
`debug_access.json`, `eligibility.json`, `exits.json`, `native.json`, `opaque.json`, `reset.json`, `retry.json`,
`task_outcomes.json`, `tasks.json` and `variants.json` for both games, plus AIR-only `secondary_flags.json`
after both games pass.
The `opaque.json` report keeps
the skipped histogram, signed indexed operands, adjacency count and selected
x64 operands without script text. CI checks its digest without local game files.
The child binary check in `opaque.json` covers only AIR `0x4A` (190140–19020C).
Kanon `0x48`/`0x4A` and AIR `0x48`/181EC0 remain documented x64 evidence
outside that artifact.

The tool lists candidate handler addresses and probes task calls in the existing
symbolic model. The findings below also use x64 inspection and
isolated native probes on reconstructed inputs. All addresses are hexadecimal
RVAs, with AIR first in pairs. The preferred image base is 0x140000000.

The analysis assumes the code in `AIR..exe` and `Kanon..exe` represents the
Steam runtime for builds 25389580 and 25386434. The audit pins their SHA-256
values separately from the installed files in `persistence.json`. Both installed
files enter through an additional `.bind` section. The seven other shared
sections besides `.text`, including the unwind tables, match byte for byte.
The binary correspondence remains external to Lean. The final section
lists the verified slices and open assumptions.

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

The signed reader uses MOVSX at 1B24B0 / 1ABD50 and returns the supplied
default on a short read. The fixed records all contain the operand. An E8/E9
scan of .text finds exactly three direct transfers per build, all calls.
They are the script site 1979D1 / 193C65 and the two task sites below.
There is also an absolute pointer in the vtable at 48F480 / 48C6C0.
The direct inventory cannot exclude indirect invocation. In particular,
the setter accepts index zero, although no inventoried caller supplies it.

* Initialization checks the interfaces and login before requesting stats.
  The entry constructor at 2D3F80 / 2CE750 does not initialize +0x130.
  The stats callback compares the game ID against +0xE08 and requires
  result 1. On a match it sets +0xE1C at 2D41D3 / 2CE993 and queries
  every entry from 0 through N−1, including display attributes. A mismatch
  or failure leaves readiness unchanged.
* The setter checks signed bounds against +0xE18. Only an in-range key
  enters 2D4130 / 2CE8F0. If ready, this helper calls SetAchievement
  (+0x38) then tail-calls StoreStats (+0x50), even on repeats or a false
  Set result. There is no separate null check in the setter. An invalid
  key bypasses the helper and still reaches the scan readiness guard.
* With readiness clear there are no achievement API calls. Otherwise
  2D4080 / 2CE840 queries GetAchievement (+0x30) from 1 through 14 / 13.
  The output pointer is [object+0xE10] + 0x138 × index + 0x130.
  The branch reads that byte immediately, ignoring the API return.
  A zero byte stops the scan and leaves later entries untouched. A failed
  call with no write retains the previous byte, which may permit progress.
  After all nonzero bytes, a final readiness check gates SetAchievement
  for ACHIEVEMENT_000 and StoreStats. Neither return gates further work.
  The outer function has no reliable Boolean success result.

`AchievementProtocol.lean` verifies canonical `achievements.json` against
the VM marker coordinates, exit cuts, native inventory and A11 checks.
The trace projects bytes to zero/nonzero, takes initial bytes and replies
(including optional writes) as inputs, and assumes stable readiness during
each synchronous invocation and valid interfaces on the ready path.
`story_visit` connects exit ownership to all-path marker visits.
`inventory_run` combines the marker inventory and A12 task predicates
under an explicit all-true oracle. This is an inventory replay, with
no claim that one playthrough visits every ending. Platform persistence,
actual grants and x64 correspondence remain external.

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

With override zero and reconstructed rows, native probes stopped before
the Steam setter. AIR bypassed the request at 95/95 on three pages and
selected 13 at 123/123 on four. Kanon selected 12 at 141/141. Complete
music lists selected 14 at 28/28 and 13 at 22/22. At full page count,
clearing one required bit at a time gave exactly one missing and no
request in all 314 trials (123 + 141 CG variants and 28 + 22 tracks).

### Native collection rows and percentage (A11)

The 314 omission probes above used the full resource directories for
music. The AIR viewer has a different inventory. Its static initializer
at 1C761–1D236 allocates 0xFC0 bytes for 28 rows of stride 0x90,
including a leading zero. Kanon at 1C2DB–1CB02 allocates 0xB80 bytes
for 23 rows of stride 0x80, also starting with zero. The copy loops at
1C0D91 / 1BA643 start at **index 1**. For one copy into an empty vector
the resulting task rows are as follows.

| Request | IDs in viewer order (subtract 100000) | Total | One missing |
| --- | --- | ---: | ---: |
| AIR 14 | 1–19, 28, 20–23, 25–27 | 27 | 96% |
| Kanon 13 | 1–22 | 22 | 95% |

At 828B0 / 7FE90 the task records vector length and counts zero IDs.
Subtracting the latter excludes them from the divisor. A −1 row still
contributes one and resolves to the current ID before subtracting the
runtime base. Override **1** skips every music bit test. With normal
bounds and override zero, clearing only bit 23 (100024) therefore leaves
AIR at 27/27 while the synthetic directory predicate gives 27/28.
`Eligibility.music_bridge` proves the exact relation for arbitrary
bitmaps by treating only that bit as present in the directory check.

The two gallery header counts are both 4 / 5. Calls at 6D50A / 6ABAA
count one per singleton and the group size per negative slot. AIR fills
missing counts at 6DAE8 for the selected prefix. Kanon's full-gallery
path at 6B138 uses BC9270 to fill the counts and BC9274 to sum them.
For each occurrence 1F55C / 6B338 resolves its own variant and type 2
lookup. Minus one converts the lookup to the zero-based reverse index.
An invalid index skips the bitmap read and increments missing. Override
does not satisfy CG tests. With 12079 zero and override other than 1,
AIR has 95 entries and branches around the division even at 95/95.
Otherwise AIR requires all 123, and Kanon requires all 141. A single
missing occurrence gives 99% in either full gallery.

All four sites sample missing once and total twice with argument −1.
The signed multiply by 100 and CDQ / IDIV ECX truncate toward zero.
Only equality with 100 reaches the setter. There is no zero-divisor
guard. Lean represents division by zero with `none` and proves exactness
for positive totals. The pinned numerators fit signed 32-bit arithmetic.

`eligibility.json` stores PARAM slots, groups, reverse indices by
occurrence, page sizes, initializer IDs, nonzero totals and x64 operands.
Each `checks` row records call RVA, key, target, total/missing vtable
offsets and targets, three aggregate arguments, multiplier, IDIV ModR/M
and threshold. `Eligibility.verify` checks canonical bytes, the native
sites and agreement with `Gallery.expand` and the system inventories.
The proof assumes the pinned x64 interpretation, full-gallery task
initialization, stable rows and totals, the sampled base and bounds,
and execution reaching the checks. It establishes neither task entry
nor a successful external Steam operation.

### Joint collection reachability (A12)

`JointCollections.tapes` gives one ordinary sequence per game. Each tape
selects a title root and supplies one zero-based digit per answer. The
verifier starts with an empty store, clear bitmaps and override zero.
It checks title admission against the preceding exit, projects the reset
store and replays the raw and compiled machines together through the
return to title. Each episode earns only writes whose complete command
interval occurs in one of its own fetch spans. The verifier ORs those
writes into the two live bitmaps and evaluates both native task checks
on the final state. The episode counts are upper bounds.

| Game | Story episodes | Gallery | Native music | Full music directory |
| --- | ---: | --- | --- | --- |
| AIR | 8 | key 13, 123/123 | key 14, 27/27 | 28/28 |
| Kanon | 6 | key 12, 141/141 | key 13, 22/22 | 22/22 |

AIR takes five DREAM exits in order, in seen501, seen610, seen607,
seen444 and seen241. They include all three clears (12073–12075).
At every earlier title with 12079 zero the gallery has three pages
and fails even at 95/95. SUMMER sets 12079 at seen700+54, opening
the fourth page and raising the total to 123. The AIR episode uses
the saved 12001–12069 record with 12019 set, including the arm for
1153 at seen203+79732. First Sky completes the sequence. In addition
to 121 direct CGs and 26 direct tracks, EventScroll supplies 1162,
EndRoll900 supplies 100025 and EndRoll995 supplies 1142 and 100026.
The full directory check includes 100024.

Kanon first plays 100012 at the title (31A104, bit 11). Mai good sets
12002 before Sayuri, and the second episode sets Nayuki's 12001.
The six exits are in seen288, seen401, seen424, seen412, seen236 and
seen248. All 141 CGs are direct. The sequence uses 20 story tracks,
the title track and 100021 from Kanon_EndRoll. The title track also
has story sites. A regression replays a seventh episode through
seen259+88 to complete the collection without title playback.

This result assumes the A08–A11 x64 correspondence, zero initial or
restored 30022, stable lookups and aliases, limits above every required
bit index, successful direct polls and audio attempts, scheduled tasks
with timer releases, no bypass or cancellation before the writes, and
returning audio calls. Persistence is an ideal monotonic union across
episodes. Actual disk durability, entry into the native viewers and
external Steam execution or grants remain outside the proof.

## EXIT headers and continuations

The 26 retained 0x319 records are eight bytes each. At 182F71 / 17F501
the parser sign-extends the first optional word (+4) to VM+2C. At
182F8A / 17F51A it **zero-extends** the second (+6) to VM+44 and VM+40,
sets +48 and +49, and sets +4A because flag bit 2 is clear. The cursor
is already at the end. There is no signed argument reader call here.
The low byte alone also covers 0x19 and 0x119 without that second word.

| u16 | Read group | Index | AIR | Kanon |
| --- | --- | --- | --- | --- |
| 32768 | 2 | 0 | 9 | 7 |
| 32769 | 2 | 1 | 4 | 3 |
| 32770 | 2 | 2 | 2 | 1 |

AIR seen241+354840 uses 32769. AIR seen241+415282 and Kanon
seen236+346060 use 32770. The scene and word are cached on change at
20157B–201593 / 1F9F7B–1F9F93. The +44 copy can also be returned with
the scene at 20D336 / 205F66. No title dispatcher receives this word
as a direct argument in the inspected paths.

### Main loop

The VM is at owner+E68. For a stable sample of mode 158FF80 / 14D6ED0
in 1–5, there are three ways to retain the current PC. All clear VM+120
on their retry edge. The loop can reassert +120/+121 at 201688 / 1FA088.

1. At 201599 / 1F9F99, with +48 and +4A set, a nonzero dword at
   158FF90 / 14D6EE0 forces the group test. Otherwise it requires both
   an unread bit and zero register 26019. The negative and 0xC000 cases
   cannot match these words. All pass the masked 0x8000 comparison at
   20160C / 1FA00C. If the group switch at 16F33AD / 163961D is zero,
   2016A0 / 1FA0A0 rewinds, writes owner fields +F1B0/+F1C4 or
   +F0C0/+F0D4 to 2/1 and leaves the loop.
2. Otherwise the wrapper at 18F41F / 18B7CF checks main VM, opcode
   0x19, mode and register 26019. Zero selects mode 2 and rewinds at
   18F455 / 18B805.
3. With nonzero 26019 the primary handler calls 1E06E0 / 1D9BA0 with
   EDX=1 and R8D=0, writes mode 2 and rewinds at 18ED90 / 18B19C.

Outside modes 1–5 the main VM passes both gates. The primary map at
18CEB9 / 1893B9 indexes opcode+1, yielding slot 24 and handler
18EDFC / 18B208. The unsigned test of mode minus one against four
fails. Only the separate VM at 1584200 / 14CB218 calls 312B60 /
30CC70 (including child vtable +108). The common stop at 18EE31 /
18B23D clears +120 and +122 and returns AL=1. The wrapper skips the
game-specific and secondary handlers. The loop tests +120 and +122
at 201691 and 20134D / 1FA091 and 1F9D4D. There is no operand-based
scene, title mode, fade, staff roll, prompt or system-save selection
in this dispatch. A separate lookahead at 2D32EE / 2CDC2E stops on
the opcode before calling the primary handler.

### Read state and proof boundary

At 1FE7D5 / 1F7195 the stopped path can reach 1FE892 / 1F7252.
Nonzero owner bytes +F16D or +A599 / +F07D or +A4F9 bypass the call.
18B630 / 187A70 checks main identity, handles a separate pending field,
then tests +48 and reads +40. With a table, a nonnegative word and
group base, and an index below the group count, it sets bit
`base[(word >> 14) & 3] + (word & 0x3fff)` through 15E810 / 15AF50.
It clears +48 even on failed lookup. The read at 15B4E0 / 157C20
defaults to true on invalid lookup. The countdown tail at 1F3AC3 /
1EC5C3 also recognizes masked group 2. Thus the indices can affect
read state and retry paths. Neither a write on every visit nor a
successful disk flush follows.

`ExitOperands.verify` checks canonical `exits.json` against every retained
EXIT row and its extent. `inventory` proves the histogram, coordinate
uniqueness and key sites. `effects` and `paths` cover the header, conditional bit target
and poll branches. `title` applies `Terminals.title_bound` to a completed
main stop with an empty stack, preserving the projected store. A retry
does not advance this model. Native scheduling, indirect calls, eventual
title display and persistence remain external. The audit checks selected
instruction sequences and the archive against both VM and graph. CI
uses the pinned reports without the executables or archives.

## Title selection

The override counter `u32[57D584]` is unchanged by script code. It cycles
0,1,2,3,0 only when byte `108B5B8` has bit 0 set and a WM_KEYDOWN for F11
(`VK_7A`) reaches `2DA9D0`; the predicates at 7C0A0/80800 test it as nonzero,
whereas the AIR title selector and gallery page count test exactly value 1.
The [debug access audit](#debug-access-and-mass-collection-changes-b03)
identifies the launch gate and the corresponding Kanon handler.

AIR's chapter selector at 312D2E–312DDE computes the number of entries
at object +0xB828. Let F(i) be a nonzero read of register i.

```
if F(12077) or u32[57D584] == 1: count = 4
else if F(12076):                count = 3
else if F(12073) and F(12074) and F(12075): count = 2
else:                            count = 1
```

The five calls to 1041F0 at 312D46/6E/91/AD/C9 test EAX for zero.
3131F9–31363E iterates from zero while the index is below +0xB828.
On the ordinary object 1736110 (31E737, compared at 3132F3), 313334
indexes the four pointers below. The language comparison at 313242
changes coordinates, not the index.

| Index | LEA | String RVA | Scene | Compiled roots |
| --- | --- | --- | --- | --- |
| 0 | 3132FC | 495978 | seen170 | 0 |
| 1 | 31330A | 495988 | seen700 | 1 |
| 2 | 313318 | 495980 | seen163 | 3 and 4 (DREAM histories) |
| 3 | 313326 | 495990 | seen800 | 2 |

The prefix alone does not guarantee dispatch. 3134F3–313579 requires
a nonempty item name (+0x468), lookup via 24590, an in-range index
relative to FA8BA4/FA8BA0 and a nonzero record byte (20-byte stride).
The result goes to item +0x2A1. All four names exist in SCRIPT.PAK.
313C8D–313F75 selects the ordinary handler, 238CF0 returns the item
payload at +0x440, and the name at payload +0x28 goes through title
+0xB838 to 22420 at 314272 (26001). Successful resource initialization,
input delivery and downstream execution remain external premises.

The separate extras span at 31EC6E contains two 0x1D8-byte descriptors
for CG Gallery (31EA46 → F43210) and Music (31EB30 → F6FCB0).
322002–322059 dispatches by object and argument. No chapter or 12079
gate was found on these rows. Inside Gallery, 6DA99 initializes +0xFEBC
to three. 6DAB6 reads 12079 via 1041F0 and 6DABF compares 57D584 with
one. Either a nonzero read or equality sets four at 6DAC8. Neither
chapter selection nor 12073–12077 or 12083 enters that test.

Later flags take priority even on
inconsistent input. The three DREAM writes are in seen241, seen501 and
seen610. SUMMER writes 12076 near its exit. First Sky is selectable with
12077, before its own 12083 write. The separate stage calculation at
323250 returns 3/2/1/0 without the override. The comparison with 14001
at 323310 is separate from the selector. The override is mutable at
2DAAA9–2DAAC0. Its availability to ordinary players is unverified.

Kanon registers its title object at 2CFF13 (168A8E0, vtable 493E20).
The builder at 3174D0 creates two pages. The spans at 3181CF and 3185C0
contain five and two descriptors of stride 0x1C8. All seven are included
and initially enabled (item +0x2A0/+0x2A1 = 00/01 at 235E25).

31663B installs the vtable. Slot 12 points to 319FA0, which calls
3174D0 at 31A132 and 31A1F4. Page creation at 317CBA and 318397
precedes spans of 0x8E8 and 0x390 bytes. 315448 sets inclusion to one.
3159A6 tests it, 3159B5 builds the item via 3155E0 → 235720 and
3159BD–3159C8 skips a negative item index (+0x428, assigned from the
page count of items at 235771–2357BE). 315ACA advances by 0x1C8.
22741D–22742D checks the hidden and enabled bytes.

| Page | Descriptor offset from RBP | Target LEA | Object | Argument | Action |
| --- | --- | --- | --- | --- | --- |
| 0 | D80 | 317D10 | 14C7E10 | 0 | Start |
| 0 | F48 | 317E08 | 10F8A20 | 1 | Load |
| 0 | 1110 | 317EE8 | 164EFF0 | 0 | Options |
| 0 | 12D8 | 317FC5 | 10E8E60 | 1 | Manual |
| 0 | 14A0 | 3180A5 | 162CFB0 | 0 | Exit |
| 1 | 9F0 | 3183B2 | EF4490 | 0 | CG Gallery |
| 1 | BB8 | 318496 | F20080 | 0 | Music |

23B400 accepts indices in [0,+0x388) and writes +0x38C. 23B4D9–23B570
indexes the page vector at +0xC8 and checks the selection (+0x838).
These offsets are relative to title +0xDF8. The selected payload copy
at 31B7FE preserves the target at +0x2A8 and the argument at +8
(item +0x6E8 and +0x448, populated at 315649 and 315656).
31B93C singles out Start. 317CF5 requests resource 1 via CBC60.
The first scene in the pinned archive is seen050. The call to 1F5B40
at 31BC29 requires a successful name lookup at 31BC0F and a nonnegative
ID. The resource table binding is an external premise. The other six
targets take vtable +0x38 at 31BD44 with the arguments shown. The
+0x40 alternative at 31BD49 requires 0xCCCCCCCC in the argument slot.
That sentinel is in the adjacent +0x44C field for these descriptors.

Normal input requires the active page. Navigation controls switch pages.
Debug, idle and ScenarioSelect (constructor 1D2B0) have no destination
rows. No progress gate was found. No test of 12001/12002, collection counts
or slot presence was found to control inclusion, visibility or enablement.
Load admission says nothing about whether a slot can be restored.

Two paths outside admission touch persistent state. Title music 100012
(31A104 → 31D3F0) reads the music limit at 4FEDCC and sets an in-range
bit via 15AF50. It does not count unlocked tracks. At 31A756–31A7AA,
1E0CF0 can request slot −1, snapshotting both flags and both collections
via 1E2489 without inspecting slots at 1E2666. Computed operands and
indirect calls remain open.

### AIR secondary title flags (B01)

`secondary_flags.json` covers all 26 story streams and nine auxiliary
entries. The eight 0x101 assignments below each write 1. The EXIT column
gives the complete-episode association checked by `Persistence.episode_read`.
A write can precede an interruption. Reaching the write alone does not
establish an EXIT or a flush.

| Slot | Writer | EXIT | varS1 bit | Mask |
| --- | --- | --- | ---: | --- |
| 12081 | seen501+354752 | seen501+354776 | 80 | 0x01 |
| 12082 | seen607+261608 | seen607+261632 | 81 | 0x02 |
| 12083 | seen800+115256 | seen800+115280 | 82 | 0x04 |
| 12085 | seen241+399532 | seen241+415282 | 84 | 0x10 |
| 12086 | seen610+295810 | seen610+295948 | 85 | 0x20 |
| 12087 | seen501+483288 | seen501+483426 | 86 | 0x40 |
| 12088 | seen420+355620 | seen420+355798 | 87 | 0x80 |
| 12089 | seen420+311924 | seen420+355798 | 88 | 0x01 |

The VM has no reads of these slots and no access to 12080, 12084 or
14001. The other word matches occur in 0x324 message records (including
voice IDs), 0x128 label text, `_varname` and `_varstr`. The auxiliary
scan checks stored bytes, without interpreting compressed label metadata
as instructions. The only direct `_varset` assignment sets 30003 to 1.
Its guards read 22001. See [B03](#debug-access-and-mass-collection-changes-b03) for the entry boundary.

The 89 configured bits begin at live +177E and decoded system +8 for a
zero first length. Bits 80–87 occupy decoded byte 18 and bit 88 byte 19.
Neither BackToTitle nor episode initialization clears these bits.
`Unlock.carry` omits all eight. A successful system flush and startup
load preserve the packed byte, including any clears. An older disk
snapshot can lose an unflushed write. No direct story clear was found.

**Title stage.** In .text every 32-bit match for 12080–12089 is part of
a displacement. No literal secondary register consumer was found in the
title, replay, CG, music or other native paths. The bank helpers at
1041F0 and 104690 index varS1 dynamically. For 14001 they read an
unsigned byte at +1878 (104392) and store its low byte (104831).
The direct title accesses have the following semantics under stable reads.

* 323250 returns 3 for 12077, else 2 for 12076, else 1 for all of
  12073–12075, else 0. Neither 12078, 12079, 12083 nor the override
  affects it. The selector separately admits First Sky with 12077 or
  override 1, even before the First Sky write to 12083.
* 323310 reads 14001 at 32332C and passes a local copy to 323CF0.
  The comparisons at 3233AB, 3233E4 and 323424 use fresh reads.
  The result is exactly whether the byte is below the stage. 3203E8
  uses it for the 31F630 calls with 0 or 60. At 31F8C7 false skips
  to 31FACB. True reads the byte at 31F8FC and writes **old + 1** at
  31F918. From zero only 0–3 occur through this transition. Larger
  incoming bytes remain unchanged.
* 31E501 indexes the 60048–60051 resource table by stage. 31E710 caps
  the next index at 2. On the increment path 31F92B indexes the same
  resource table by stage minus one, floored at zero.

**LabelSelect optional resources.** The title singleton at 1746950 has vtable
496C38. Slot +F8 points to 31E3F0. Constructor stores at 31DC40 and
31DC5F zero mode +6100 and both adjacent IDs +10028/+1002C (one qword).
No direct nonzero producer of either ID was identified. After the fixed
requests, mode zero allows each nonzero ID independently, in field
order, to reach E6870 at 31E484 or 31E49F. Both use FA5560, distinct
from F9EAE0, so the special virtual dispatch is bypassed. Given a valid
table, the unsigned ID minus [+104] must be below [+100] and the
20-byte record at [+F8] must have a nonzero first byte. E6907/E690B
append the table pointer and ID to the request vector and E6911 exits
that path. Cleanup passes both IDs to CC420 at 322E96/322EAD.

There is no selection or story jump in these two calls. Their inputs
are object fields, with no register or override test in the slice.
The separate objects referenced at 31EA46/31EB30 are outside this pair.
`SecondaryFlags.lean` checks the evidence and proves the modeled
transitions. The x64 interpretation, valid allocations, stable reads,
computed operands, aliasing stores and indirect callers remain outside
the proof. No additional unlock or global absence of unlocks follows.

## Episode reset and interruption

`reset.json` records the first 16 signed counts in `_varnum`, zero fills
as [byte offset, byte size, count index], direct call pairs, 26019 tests
paired with their nonzero destinations and selected physical spans.
Each record holds the PC, aligned successor, opcode and selected numeric
operands. The message has coordinates and opcode only. All JSON numbers
are decimal. The executable and archive pins apply before extraction.

### Fresh start and confirmed return

TitleMenu tests byte +6105 / +5D6D at 321EA8 / 31BBD8. The zero case
passes true in R9B to 1FD180 / 1F5B40 at 321EFA / 31BC29. For a resolved
scene, 1FD5FE / 1F5FBE tests that argument. The fresh branch calls
17FA20 / 17C180 on Script+E68. At 17FE85 / 17C5DC the VM passes
[VM+150] to 1040B0 / 102280. The other branch skips the clear.
The getter divides the decimal ID by 2000 and uses one-based indices.
The table gives the live ranges for these builds and the capacity of
each guarded fill. A zero count skips the fill.

| Storage | AIR IDs | Kanon IDs | Hex base | Bytes |
| --- | --- | --- | --- | --- |
| Scenario bits | 1–101 | 1–72 | 1684 | 250 |
| Two-bit and four-bit | none | none | 1490, 10A8 | 500, 1000 |
| Scenario bytes | 6001–6003 | 6001–6006 | 8D8 | 2000 |
| Scenario words | 8001–8002 | none | 8 | 2000 |
| Scenario dwords | none | none | 7D8 | 256 |
| Working dwords | 22001–22010 | same | 2D18 | 4000 |
| Control bits | 26001–26041 | same | 3CB8 | 8 |
| Control byte | 28001 | same | 3CC0 | 32 |
| Control words | 30001–30032 | same | 3CE0 | 64 |

The routine also resets the index at +3D20. The 20000 band has zero
configured entries and 24000 dispatches callbacks. The launch code then
writes 26021, 26028 and 30024 (1FD6CA–1FD70E / 1F608A–1F60CE).
The zero theorem describes the fill boundary. In particular, the bit
fill ends just before +177E. The full abstract 12000–12999 projection
is preserved, with only 12001–12089 / 12001–12002 configured. AIR also
keeps byte 14001. Neither CG nor music is in the fill set.

SystemMenu binds BackToTitle at 315E43 / 30EEF3. Confirmation at
1C0319 / 1B9BF9 takes the branch to 1C038F / 1B9C6F. The Script stop
at 1C05CD / 1B9EAD goes through C4C50 / C2C60. For an active,
non-deferred stop, vtable slot +C8 at C4CAF / C2CBF selects 1FF200 /
1F7BF0, which invalidates PCs and clears VM execution flags. The
separate +68 task teardown (1FCD00 / 1F56F0) can reinitialize the VM.
The ordinary confirmed return sets BackToTitle+DF8 at 1C097A / 1BA24A.
No scenario or system bank fill occurs on the inspected stop path.
The return model frames the live allocation, excluding concurrent writers,
load, process teardown and later title activity such as music playback.
The subsequent conditional calls at 1C09AC / 1BA27C do not establish
disk durability.

`Reset.correspondence` compares the fresh state with the planner.
Kanon keeps both configured bits. AIR keeps 12001–12069, 12073–12077
and 12079. For example, 12083 survives in native memory while
`Unlock.carry` projects it away. The AIR story has no assignment or
menu destination 98. Bit 97 starts clear. At seen170+230608 the test
98 != 0 therefore takes the false edge to +230638 in a fresh run.

### Interruption windows

The model assumes normal main-VM execution, no pending external stop,
no debug or load operation and the audited message or selection input
paths. A request includes the other UI prerequisites and confirmation.
The scheduler can suspend without admitting a menu. A title return
requires an admitted request. These results do not assert eventual
dispatch or cover arbitrary indirect task callbacks.

* SUMMER first writes 12079 at seen700+54. The two display sequences
  and 0x318 at +150 lead to a message at +244 with 26019 still zero.
  The AIR message gates at 1D9890 and 1DA0DE can reach SystemMenu
  activation at 1D9BE0 and 1DA63F. Returning here keeps 12079 set and
  leaves the incoming 12076 unchanged. Its write is at seen703+119658
  before EXIT +119682. Thus a fresh partial run can expose gallery
  page four without completing SUMMER.
* In seen420, +355734 through +355774 are five consecutive 0x101
  assignments, in order 12077=1, 99=0, 12077=0, 99=1, 12077=1.
  18CF63–18CFA7 reaches the setter at 18CF24 and returns handled.
  The loop at 201563–201698 continues while VM+120 is set. There is
  no second header word, wait, retry, message or menu between writes.
  The transient zero is inaccessible to the modeled menu. Trophy 11
  at +355784 precedes an operand-free 0x16B at +355792. Its zero
  defaults skip the negative-duration retry. The normal music tail
  clears VM+120 at 195D31, with no following 0x76 to resume inline.
  This boundary occurs **after** the final one, before EXIT +355798.
* Kanon sets 26019 to one at seen401+340330 and seen288+385802.
  The following writes at +340340 and +385812 set 12001 and 12002.
  Relative to each write, +10 is 0x134(−1), +18 is 0x16B(0,180,0),
  +32 is 0x148(180), +40 is 0x37C task 12(1,4000), +54 is 0x148(60),
  +62 is 0x135(1,−1), +70 is 0x37(0,0,−536), +78 is 0x29,
  +82 is 0x4A(0), +88 is 0x48, +92 is 0x17A(4 / 10), +100 is
  operand-free 0x16B and +106 is EXIT (+340446 / +385918).
  There is no message or choice. The −1 handler can suspend at
  193CD0 and clears the mode at 193CE0 without taking the positive
  retry. The music tail can suspend at 192047. Display and task
  readiness can retry. EndRoll dispatch at 193E71 / 193E87 reaches
  3514D0, whose start clears VM+120/+121 at 35157C. The update at
  355318–355323 reasserts 26019. No record in either span unlocks it.

Kanon MessageWin checks 26019 through 15B8B0 at 1D2C9A, 1D34A6 and
1D515C. Nonzero bypasses the menu paths to 1D2FAD, 1D3897 and 1D532D.
20D065 and 211EAB similarly guard 20D085 and 211ED8. The item
callback installed at 34A46C–34A48F opens SystemMenu at 34CAA2.
The enable check at 34ADA7–34ADB5 clears item +2A1 for nonzero
26019 (AIR 353C01–353C0F). These checks guard opening the menu.
The separate item disable loop at 30F3E2–30F486 only
disables indices 0, 1, 4 and 5. BackToTitle is index 3. The proof
excludes opening through those gates throughout both spans, even
allowing suspension at every non-assignment other than trophy and EXIT.
It does not turn the gate into a global prohibition on task invocation.
If an independent return is admitted, the written bit is already one
and the stop preserves it. LogVoice activation at 1B941A belongs to
a separate task. ClearSave's clear at 1AF89A and menu activation at
1AFC17 are outside this pre-exit interval.

## Direct collection acquisition

The audit re-extracts the pinned SCRIPT and PARAM inventories and checks
the image and music directories. Each compact CG or music row in
`collections.json` contains a resource ID, a zero-based index and the
distinct story opcodes in ascending order. The handler vector records
image, playback and explicit flag dispatch, image lookup, track setter,
bitmap writer, CG and music limit RVAs, the two read/reset pairs for
30022 and the 26033 operand. The title vector records the literal site,
ID, player and two bitmap calls. RVAs below are hexadecimal.

| Build | Direct grid IDs | Playback IDs | Explicit music flags | Replay anchor |
| --- | ---: | ---: | --- | --- |
| AIR | 121 of 123 | 24 | 100022, 100024 | seen163+12574, 0x16B, 100006, bit 5 |
| Kanon | 141 of 141 | 20 | 100020 | seen050+102, 0x16B, 100017, bit 16 |

**Images.** 0x37/0x137 reach 18F552 / 18B900. Direct grid operands
use layer 0 and slot 0 or 1. In normal mode a busy display retries
(the layer exemptions 9 / 8 do not apply). Missing primary or nonzero
secondary assets also retry before the setter. The secondary ID comes
from the layer/slot entry at +82104 / +81EC4. It gates readiness only.
Modes 1 through 5 skip these polls. Retry preserves both banks and 30022.

18F785 / 18BB32 dispatch to 1982D0 / 194540. On the ordinary path
19905F / 1952CF call 1F5ED0 / 1EE9E0. Nonzero 30022 suppresses the
write. Otherwise CE5A0 / CC5B0 supplies a type 0 alias (zero retains
the requested ID), then 79330 / 76AD0 queries type 2 for the selected
ID. No pinned image directory declares type 0. Modes 1 through 5 or
VM byte +259E / +2576 select 1990A3 / 195313, which test the same
gate but query type 2 directly. Both commit paths clear 30022 even
on suppression or a failed lookup. An absent or invalid entry returns
zero. The signed PARAM index plus one supplies the initialized type 2
value. Only a nonnegative value-minus-one below the live limit at
501A80 / 4FEDD0 reaches the bitmap writer 15E810 / 15AF50.

**Music.** 0x6B/0x16B reach 195914 / 191C2E. All positive direct
playback records use 0x16B, mode 2 (default or explicit) and no restart
byte. Unprefixed 0x6B records request zero. The negative-duration
stop retry does not apply to these positive IDs. Modes 1 through 5
require register 26033 to read zero at 195AA1 / 191DB2. Normal playback
of a different ID reaches 9AE40 / 98740. For the same ID, active
playback skips the write and inactive playback requires status 12.
The three 0x17B records instead enter 196D8A / 193049 with the omitted
flag defaulting to one. They call 15B5A0 / 157CE0 independently of
playback. All these setters subtract the pinned base 100000, require
a positive result at most the limit at 501A7C / 4FEDCC, then subtract
one for the bit. Kanon title playback at 31A104 passes 100012 to
31D3F0. Both record-search outcomes use that same range test before
31D4A3 or 31D5AD calls 15AF50. A limit of at least 12 sets bit 11, independently
of story episodes.

**Proof boundary.** `DirectCollections.lean` checks a replay span and
an idle, unsuppressed local acquisition witness for every direct ID,
using the initialized reverse table and system list lengths (162/148
CG, 28/22 music) as in-range sample limits. Live limits, lookup values,
mode, readiness and playback state remain parameters. The single-step
theorems preserve other bits, the other bank, story registers and varS1
in this projection. They distinguish an attempted write to an already
set bit from a change. The x64 correspondence, valid initialized
storage and return of external calls are premises. A fetch alone
guarantees neither completion nor persistence.

## Resources without direct story operands

The 0x7C family uses a one-based task index. Read
the signed word after the optional fields and look up entry index−1 in
the NUL-separated `_task` directory. The native lookups at 1B2203 /
1ABAA3 read a pointer at `base + 8*index - 8`. Dispatch calls vtable
+0x130 at 197BEC or 197C04 / 193E71 or 193E87. The following table
joins that entry to the same class's +0x60 method containing the resource
logic. All 13 sites have individual fetch witnesses under the entry and
reduction assumptions. EventScroll uses 0x17C and the end rolls use
0x37C. Parentheses give signed arguments.

| Task and index | Registration / vtable | +0x130 / +0x60 | Story calls |
| --- | --- | --- | --- |
| AIR EndRoll900, 4 | 2F5243 / 498D88 | 35C830 / 35CE90 | seen241+399520 (2), seen501+483276 (0), seen610+295798 (1) |
| AIR EndRoll995, 3 | 2F52E3 / 499030 | 35EF30 / 35F270 | seen420+355608 (1) |
| AIR EventScroll, 7 | 2F5563 / 4996D0 | 361770 / 361A10 | seen444+21896 (1), +22476 (2), +22686 (0) |
| Kanon Kanon_EndRoll, 12 | 2EF7C3 / 495A40 | 3514D0 / 351A20 | seen236+345996 (0), seen248+235700 (0), seen288+385852 (1, 4000), seen401+340380 (1, 4000), seen412+300560 (1, 4000), seen424+100796 (1, 4000) |

CG indices are type 2 results minus one. Music indices are ID minus
100001. Both writes require an in-range index. The initial limits are
1000. The table assumes the update reaches the indicated block. The
`task_outcomes.json` files record resource/index pairs, operand and
branch bytes, relative calls and loads, the initial music and CG limits,
and the switch tables with destinations for 100, 101, 102 and 0. AIR
also records image directory types and story scan counts. RVAs are
decimal in JSON and hexadecimal below. The AIR story vector contains
the record count, records matching the 30022 word in localized text,
fallthrough and indexed counts before the task, and the incoming
transfer PC. The six matches are all within English string payloads.

| Game and ID | Zero-based bit | Native evidence |
| --- | --- | --- |
| AIR 1162 | CG 161 | EventScroll resolves directly at 361A5C and sets at 361A92 without testing 30022. |
| AIR 1142 | CG 141 | EndRoll995 state 102 passes 1142 to 1F5ED0. Only type 2 result 142 sets this bit. |
| AIR 100025 | Music 24 | EndRoll900 requires signed +0xDDC ≥ 0 at 35CF6E for writes at 35CFE2 and 35D02C. |
| AIR 100026 | Music 25 | EndRoll995 sets at 35F363 and again at 35F5F8 before 1142. Neither tests 30022. |
| Kanon 100021 | Music 20 | EndRoll states 100 and 102 call 3558B0 at 351E32 and 351EC7. The set at 35597A precedes the helper's skip test. |

At 1F607A, nonzero 30022 bypasses the 1142 lookup and write. Zero
selects the type 0 alias or 1142 if the alias is zero. 79330 resolves
type 2 for that ID. Controlled aliases redirected the write to 1162
or suppressed it on invalid lookup. Both gate paths reset 30022 at
1F60CA, including failed lookups. Skipping the routine also skips the
reset. The pinned AIR `PARAM.PAK` reverse vector at base 1001 stores
141 for 1142. The loader adds one at 1F07C–1F0B3, giving type 2 value
142 and bit 141 if the limit permits. Type 0 starts at zero. None of
the nine image directories declares type 0, and only EVENTCG covers
1142 (types 3, 4, 11, 1). The enumerated writers leave the alias zero.

Across 155,021 AIR story records the only six matches for the 30022
word occur in text. No auxiliary entry contains the word. The sole
script transfer to `seen420` is at `seen400+269114`, followed by 8,504
fallthrough steps from scene entry to `seen420+355608`. All five
explicit native writes of 30022 clear it, but indexed writes at 104A70
and a bank restore at 1052BA can reach word 21 at SystemData+3D0A.
The eight 0x10B records in the prefix use the string array described
[below](#task-only-bit-outcomes). None addresses that word. Neither the
gate nor the alias was sampled at state 102. A script fetch does not
establish a zero gate or exclude indirect table changes.

All five have native uses. A fetch does not imply completion of the task.
The AIR entry methods return early when `i32[158FF80] > 0` or
`u8[117C618] != 0`. The Kanon equivalents are 14D6ED0 and 1110638.
Only EventScroll argument 1 starts at 361810.
Argument 2 updates an existing object and 0 cleans up. The two AIR
end rolls also write register 26003 on their start paths at 35C8B3 and
35EFA5. A combined 100% proof still needs a joint schedule, runtime
table correspondence and persistence across runs.

## Debug access and mass collection changes (B03)

`debug_access.json` records the direct RIP-relative references in the
pinned .text sections, PE zero-fill bounds, command-line comparison
literals by RVA and digest, auxiliary directory positions, lengths and
digests, numeric control records and four resource lists. All addresses
below are hexadecimal RVAs. Script PCs and IDs are decimal.

| Observation | AIR | Kanon |
| --- | --- | --- |
| Counter / launch gate | 57D584 / 108B5B8 | 57A9C4 / 102BDE8 |
| GetCommandLineW call | 24BFC1 | 247A58 |
| Gate stores | 2B6BFB, 2B6CEC | 2B1A9B, 2B1B8C |
| Handler / pointer slot | 2DA9D0 / 490338 | 2D4FF0 / 48D568 |
| Increment store / reset store | 2DAAB1 / 2DAAC0 | 2D50D1 / 2D50E0 |
| Music / VM loads testing one | 8476D / 18301E | 81C8D / 17F5AE |
| First mode load | 2D8F12 | 2D3527 |

Both globals start at zero. Either full case-insensitive match of the
processed launch tail against the two ASCII literals sets the gate to one.
The adjacent store targets counter +8. The immediate stores at 21729C
and 353DC5 (Kanon 21061C and 34C9B5) target counter +4 when the trailing
imm32 is included in the RIP calculation. Neither initializes the counter.
Only the two handler stores above directly change it. The key path
requires WM_KEYDOWN (0x100), WPARAM 0x7A (0x44 + 0x34 + 1 + 1) and gate
bit zero set. It has no separate modifier or repeat test. INC followed
by a signed comparison with three gives 0 → 1 → 2 → 3 → 0 at serialized
handler boundaries. With neither launch match, any finite sequence of
these messages leaves the counter at zero.

The `ones` and `zeros` arrays enumerate direct comparisons with one and
zero, including the register comparisons. `zeros` distinguishes nonzero
from zero regardless of branch direction. The seven `loads` feed music,
VM, four mode comparisons (1, 2, 3, 4) and INC in that order. The fourth
mode is outside the cycle. At two and three the nonzero predicates
remain true while the exact-one predicates fail. Both music loops use
exactly one. AIR also uses one at 312D53 for chapters and 6DABF for the
fourth gallery page. Neither corresponding Kanon selector reads this
counter. AIR stage computation remains independent.

### Auxiliary entry boundary

The 26 / 32 ordinary streams precede 9 / 10 underscore entries. Both
archives contain `_varset` with a suffix, `_build_time`, `_arflag`,
`_varstr`, `_varnum`, `_varname`, `_shakelist`, `_scr_label` and `_task`.
Kanon also contains `_colorbg`. The extractor checks all raw 0x115 and
0x116 destinations against the ordinary directory. Lean checks every
decoded row's source, jump, call and false target, the compiled scene
inventory and the roots bound by Admission. Fallthrough and saved return
locations retain the source scene. This excludes auxiliary destinations
from ordinary story control flow with an initially empty stack.

The binaries do reference the names. AIR loads `_varset` at 640E0 and
the longer prefix at 65102, 65127 and 6523E. Kanon does so at 61980,
62982, 629A7 and 62ABE. These are string operations. No ordinary entry
edge follows from them or from the presence of a handler pointer.

### Independent collection switches

| Entry | AIR PC | Kanon PC | EXIT word | Effect |
| --- | ---: | ---: | ---: | --- |
| Flag bank | 0 | 0 | 32768 | 0x11F with operands 0 and 0 or 1 |
| CG | 146 | 138 | 32769 | 0x178 then 0x78 |
| Music | 2536 | 2332 | 32770 | 0x17B then 0x7B |

Only AIR assigns 30003 = 1 before the first menu, even on cancellation.
Each 0x17E menu takes input in 22001. Two 0x113 tests select clear
(1) or set (2). Other inputs including cancel bypass both bodies.
Both bodies jump to their own 0x319 exit. There is no fallthrough into
the next menu. The first switch selects a zero or FF fill of the flag
bank. The model records that request separately from the two collection
bitmaps and assumes no aliasing or additional callback writes.

| Short opcode | AIR clear + set | Kanon clear + set |
| --- | --- | --- |
| 0x78 | 161 + 161 = 322 | 147 + 147 = 294 |
| 0x7B | 27 + 27 = 54 | 21 + 21 = 42 |

Each body also starts with one line-bearing command. Clear supplies a
zero byte and set omits it, taking the reader default one. The CG and
music dispatches at 196D22 / 196D8A (Kanon 192FE1 / 193049) reach
15B390 / 15B5A0 (Kanon 157AD0 / 157CE0). Both CG bodies follow the
entire system order, including Kanon's nonconsecutive IDs. Type-2
lookups give bits 0–161 / 0–147, covering all 123 / 141 gallery bits.
A nonzero 30022 skips bit zero only and is consumed by that command.
AIR omits bit zero from the gallery. Kanon requires it, so a suppressed
set needs that bit already set. Clear fails the full-gallery predicate
in either game. The AIR page gate still applies. Both music bodies
cover bits 0–27 / 0–21, including bit 23 omitted by AIR's 27-row task.
The music override can satisfy the task after a clear. Cancel preserves
both bitmaps and 30022. Bits outside the addressed ranges are framed.

`DebugAccess.verify` checks these transitions against the A11 certificate.
The proof assumes the decoded native dispatch, stable resource mappings,
completed commands and isolated bitmap effects. External argument
selection, delivery through indirect calls, injected hooks and refinement
of x64 to the model remain outside the proof. The launch switches do not
establish invocation of any auxiliary program.

## Task dispatch and lifecycle

The three aliases 0x7C, 0x17C and 0x37C occur 12/10/4 times in AIR
and 298/217/6 times in Kanon. Each game's `tasks.json` covers the full
story stream. It includes the ordered directory (8/13 names), the record
digest, scene, PC, aligned successor, opcode, one-based key, name and
operands. Flash uses byte sequences for mixed-width asset operands.
Snow reads two signed bytes and a signed word, yielding [0,1,-1].
Other calls carry signed words. A missing word at the Moji entry reads
as the supplied default zero. Only the 7/6 gallery anchors above have
the separate replay-span check. Inventory membership alone says nothing
about reachability.

Each handler row gives the key, registration, vtable and slots +130
(entry), +60 (worker), +8 (input callback) and +68. The extractor follows
RIP-relative references from registration and construction to the same
object, resolves the vtable in .rdata and checks the two indirect entry
calls. `signed` records the compare site, field offset and signed branch
opcode. `stores` records selected immediate writes to +DDC. In handler
order, `tails` records the final RET site or the final JMP site and target.

| Game | Key and task | Calls | Entry / worker / +8 |
| --- | --- | ---: | --- |
| AIR | 3 EndRoll995 | 1 | 35EF30 / 35F270 / 35F020 |
| AIR | 4 EndRoll900 | 3 | 35C830 / 35CE90 / 35CB20 |
| AIR | 5 Event996_LEAF | 2 | 360070 / 360330 / 360240 |
| AIR | 6 Flash | 16 | 362230 / 3627E0 / 362AB0 |
| AIR | 7 EventScroll | 3 | 361770 / 361A10 / 360240 |
| AIR | 8 Flash_CHAR | 1 | 362230 / 3627E0 / 362AB0 |
| Kanon | 2 Moji000 | 366 | 355A20 / 355F70 / 20DA0 |
| Kanon | 3 Moji269 | 7 | 357150 / 357890 / 20DA0 |
| Kanon | 4 Moji414 | 22 | 3581C0 / 3584A0 / 20DA0 |
| Kanon | 5 Moji415 | 9 | 3591E0 / 3596C0 / 20DA0 |
| Kanon | 6 Moji424 | 4 | 35A020 / 35A420 / 20DA0 |
| Kanon | 7 Moji511 | 30 | 35A750 / 35AA80 / 20DA0 |
| Kanon | 8 Moji512 | 32 | 35BA50 / 35BE60 / 20DA0 |
| Kanon | 9 Moji513 | 24 | 35C820 / 35CC60 / 20DA0 |
| Kanon | 10 Moji514 | 8 | 35DB90 / 35DFD0 / 20DA0 |
| Kanon | 12 Kanon_EndRoll | 6 | 3514D0 / 351A20 / 351740 |
| Kanon | 13 Snow | 13 | 20EFC0 / 35E8E0 / 20DA0 |

### Dispatch and worker ownership

At 197B2D / 193DB4 a failed lookup falls through. With DC1 set and
either E04 or the skip helper true, failure of 15F050 / 15B790 retries
the current PC via 18F455 / 18B805 and clears VM+120. Success ORs 2
into E04, bypasses +130 and clears VM+121 if DC8 or DC5 is set.
Otherwise +130 runs with the current task temporarily installed and
E07 bracketed when DC1 was set. The dispatcher samples activity on both
sides, sets C54 on activation, restores the previous task and checks DC8.
The roll entries also clear VM+120/+121 and +48 on start. Only a retry
reuses the PC. A suspended VM can already have the aligned successor.

Activation at 15EF40 / 15B680 can defer work. The AIR helper tests DBD/DBE
and C52/C53, checks the D34 child and clears DD8 through DE3 on the
initialization path. It sets DC3 even on the path around that reset.
A queued worker still needs scheduling, resource setup and initial waits.
The +68 slots here resolve to 21260 / 20DA0. Other cleanup hooks matter,
including AIR +D0 at 35ED30 clearing 26003 after the roll start writes.

* EventScroll records the operand at +DFC before the mode gates. At
  seen444+21896, 1 resets C52/C53, sets DBD and jumps to activation.
  At +22476, 2 updates the existing +E68 object's fade fields only
  when non-null. At +22686, 0 calls 361650 and 360CB0. Other values
  return without those operations. LEAF uses the nonzero start and
  zero cleanup pair. Both workers yield on nonzero +DFC and test
  C4E, queue state, BE8/BEA and C52/C53 before leaving the loop.
  Their +8 tests owner readiness and masked input, can broadcast +260
  and can set skip when register 26013 is zero. This does not imply
  immediate destruction of either worker.
* Flash and Flash_CHAR use separate objects with one constructor at
  361F90. The worker waits on fades around the optional display change.
  Its callback can stop via +50 on E8E with masked input or on the
  separate global flag at 362BFA. Entry clears E8E.
* Moji positive commands select content and request activation outside
  modes 1–5, zero commands clear or retire it, and negative commands
  poll outstanding work. The entry checks below distinguish owner,
  child, elapsed-time, input and fade paths. In particular, 355A8C can
  rewind even when +8 is a stub. Moji and Snow have no +8 cancellation
  body. Their worker and entry code can still poll input or child state.
  Snow replaces the selected effect, resolves the default duration and
  calls activation at 20F3B8 only if the object is inactive.
* Moji000, Moji511 and Moji513 return at 3569B9, 35B4AE and 35D662.
  Their final loops poll 92EF0 at 35675A, 35B240 and 35D5D0. Moji000
  also requires the special owner match or C42A0 readiness for this
  shortcut. Timer expiry is a separate exit. The other six Moji bodies
  end in backward jumps to 357EA5, 358E30, 359AF0, 35A620, 35C247 and
  35E3C0 respectively. Snow loops to 35F174. These workers require a
  separate stop observation. For example, Moji269's +1A8 hook at 357770
  checks D34, child and +1074 and can call +50 or reactivate at 35781A.
  An input check inside the rendering loop alone cannot certify a return.

### End-roll switches

States and arguments in this subsection are decimal. The callbacks use
the unmasked input bits selected by 0x4000000004000 or a secondary path
through mode 1 or mode 0 with the unlock helper, bit 13 or pointer gates,
and local veto tests. Fade readiness matters on both paths. Kanon also
checks 236A0 and the child at 3517E4. The ranges below describe state
eligibility only. A callback can run between timer releases.

* EndRoll900 tests signed +DDC at 35CF6E and the sign again at 35D100.
  A fresh zero progresses through 1, 101, 2 through 80 and then 81.
  The default arm cleans up and writes −1 at 35E6C1. The +8 callback
  admits states ≥1 and can write −1 at 35CC17 or 35CDCA. Negative
  states bypass further switch dispatch and drain outstanding fades.
  The three arguments 2, 0 and 1 select presentation variants at
  35E338/35E39E. All three share this control flow.
* EndRoll995 starts the switch at 100, then 101, 102, 0 through 8.
  State 8 waits for the outstanding operation before the −1 store at
  35FBFE. Cancellation at 35F109/35F22D requires state 1 through 50.
  Neither the prelude nor state 0 qualifies.
* Kanon initializes +DDC to −1 before the worker's initial wait.
  Argument 0 selects 102, writing 900 timer units and proceeding to 0.
  The four [1,4000] calls read the second operand into +180C and use
  100 then 101, splitting the wait into 240 and 660 units at 60 Hz.
  Only 101 admits +8 in that prelude. Both paths enter 0, 1 and 2.
  State 2 sets +1810 for the deferred increment to 3, then 4 waits
  before writing −1. The callback admits 0 through 50 or 101.
  Before +1811 it requests a fade and clears the deferred increment.
  At full fade or a nonzero fade on exit the worker can enter the
  second sequence at 3523F7 with +1811 set. Otherwise it drains directly.
  In the second sequence +8 can redirect an initialized state 0
  (+239C) or state 1 to 2, setting +1812. It cannot restart state 2.
  The tail writes −1 at 3534BF and also tests +1813 for termination.

`TaskLifecycle.lean` checks the canonical inventory, alias counts against
the retry families, handler and store coordinates and gallery projection.
The Lean call-list fingerprint detects changes to other coordinates and
operands. The independent file pin is SHA-256 in `candidates.py`.
The lifecycle model projects native execution at command, callback,
timer-release and cleanup boundaries. It assumes the x64 correspondence,
reached helper paths, scheduler, input, allocation, fade and worker
readiness observations. In particular the rendering loops of Moji,
Flash and Snow supply completion observations. It does not prove eventual
progress or simulate rendering. Under the admitted opaque trace and
opcode frame, the stack, compiled story and reserved registers and
persistent bank are preserved. Shared task, callback, music and CG state
can change. C12 exclusions at individual states cannot be applied to the
entire schedule.

## Task-only bit outcomes

`TaskOutcomes.lean` checks the disjoint union of the A08 direct inventory
and the five rows above. AIR has 121 + 2 grid IDs and 26 + 2 tracks.
Kanon has 141 + 0 and 21 + 1. The check binds each extra row to its
system position and reverse lookup or music base, checks the A09 task
sites against replay spans and pins the native observations separately.
The following results assume successful dispatch, scheduling through
the indicated arm, valid storage and returning helpers. A suppressed
entry, a control that starts no worker or a wait that never releases
cannot earn a bit from a later arm. A bit already set survives a miss.

* **EventScroll.** Only argument 1 starts the worker. At 361A5C the
  prologue requests type 2 for 1162. Result 162 and CG limit above 161
  set bit 161 before the image request at 361AA8 or any loop exit.
  Neither 30022 nor type 0 is consulted or cleared. Broadcast, skip and
  later cleanup retain the bit. Arguments 2 and 0 make no new attempt.
  A redirected 995 lookup could also set this bit under changed tables.
* **EndRoll900.** All three variants enter with a fresh state of zero
  under A09. The signed check at 35CF6E bypasses both attempts for a
  negative state. Otherwise the first attempt precedes the mode check.
  Mode 1 skips A6CB0 and reuses the sampled bounds. A returning audio
  call reloads them at 35D003 and 35D00A. Either reached limit above
  24 suffices for bit 24. A stalled call can leave just the first write.
  Cancellation requires a state of at least 1, after both sites in a
  fresh progressing run. Finishing and cancelling therefore agree.
* **EndRoll995.** The first attempt at bit 25 precedes state 100.
  The switch targets 35F54D, 35F578 and 35F593 on the first three
  releases. State 102 resamples the music bound and attempts bit 25
  before the mode check at 35F5FD. Either reached limit above 25
  suffices. Mode 1 or return from A6CB0 leads to 35F63F with 1142.
  The gate, alias and type 2 chain above executes before 35F67A
  stores zero. State 0 advances to 1. Only states 1 through 50 admit
  cancellation, so completion and every admitted cancellation pass
  both attempts and the display. An interrupted prelude can retain
  only the first music attempt. A stalled audio call at 102 can leave
  both music attempts without consuming 30022.
* **Kanon_EndRoll.** The two [0] sites dispatch 102 and the four
  [1,4000] sites dispatch 100. Both enter 3558B0. Existing playback
  can trigger cleanup at 3558D6 but both branches join at 355908.
  A limit above 20 sets bit 20 before the mode test at 35597F.
  A fade of at least 255 at 351CF7 before or on the first release
  can divert to the tail without either call. The ordinary callback
  excludes 100 and 102. A fade requested in 101 or 0 through 50,
  tail redirection and normal completion all retain a prior write.
  The later call at 353E37 passes 100022, a different track.

The other bitmap calls at 35CC8C, 35CE2B, 35E9DF, 35FEDB and
35526D use the segmented read-state bank. No other story task literal
was found for these five acquisitions. A changed type 0 mapping on
another image call could redirect a CG write.

The music base is sampled at FA2124 / F52284 and assumed to be 100000.
These task writers bypass the direct command's 26033 poll. Mode 1
at the audio site suppresses playback independently of recording.
The mode at entry is a separate observation. The native limit fields
start at 1000 and may be sampled again. The smaller system list lengths
are used to check the pinned inventory.

`order995` and `orderKanon` use the lifecycle transitions for arbitrary
timer and input sequences. `terminal` relates both drain reasons to the
prefix. `roll995` and `seen420` distinguish the gate sampled at the call
from the initial or restored value. `indexed` frames numeric, task and
collection cells across admitted 0x10B subtraces, including any table
and limit projection of the numeric and task cells. This assumes the
string arrays at VM+25B8 / VM+2590 occupy distinct storage. The dynamic
native setter at 104A70 and whole-bank restore at 1052BA are outside
that frame. Native table correspondence, audio and render readiness,
and absence of intervening external writes remain premises. The exact
bit theorems preserve all untargeted bits, story registers and varS1
within the acquisition projection. They do not imply a disk flush.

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
and the packed bytes at +8. For a valid prefix the general varS1 start
is `8 + firstLength`. Check the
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

Negative requests select slot 0 (`data000.dat`) and serialize System
Data at 1E9658 / 1E2489. Slot 255 branches at 1E8D58 / 1E1C28 to the
Voice Collection Data writers at 17C6A0 / 178E60 and bypasses the
system writer.

The decoded `data255.dat` body begins with three little-endian u32
values `30, B, G`. Each of G groups holds `30*B` bytes, one u32 and 30
u32 pairs. A final u32 value 15 precedes arrays of 450 and 15 u32s.
The size is `1876 + G*(30*B + 244)` bytes. Both writers matched all
2,544 bytes for B=3 and G=2. Filling varS1, CG and music with 0xFF
left output unchanged. The writers leave the unlock banks untouched.
No dedicated voice reader or transfer to those banks was identified.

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

AIR's system and voice closures at 1EB610 and 1EB7A0 pass r9b=0 to
28A470 for direct copy. The ordinary slot closure at 1EB730 passes
r9b=1 for compression. The following in-memory round trip tested the
codec and envelope independently of that choice.

Full native system writers and readers ran with empty dynamic lists.
Native LZW encode (149EC0 / 146770), tag and checksum checks and LZW
decode (148AD0 / 145380) reproduced every writer byte. The synthetic
envelope used `SAVEDATA` plus NUL, a little-endian u64 at +9 and packed
bytes at +17. XXH64 (1E6E0 / 1E470, seed 0) covers the entire packed
payload. The checks accepted lowercase too. A wrong tag, seven checksum
bytes, a zero or bit-flipped checksum and one byte of payload truncation
all failed before decode.

| Fixture | Decoded bytes | Reader consumed | LZW bytes | Bank bytes checked |
| --- | --- | --- | --- | --- |
| AIR | 4691 | 4687 | 292 | 387 |
| Kanon | 4679 | 4675 | 292 | 376 |

Fresh readers left the final zero dword unread. At the decoded offsets
above, incoming 0x01 and live 0x02 yielded 0x03 throughout. Rotating
disjoint masks confirmed every bank byte including padding. AIR CG
bits 141 and 161 fall at byte 54 mask 0x20 and byte 57 mask 0x02.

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
* The decoded reader returned AL=1 even for empty input, three bytes
  or a cut after the varS1 length. With only seven CG or nine music
  bytes it merged the available prefix and preserved the rest. Reader
  success alone cannot validate a stream.
* AIR reads the config.dat wrapper at 2CE1A9–2CE241 as a four-byte
  length, a NUL-terminated `config` tag and a bounded payload. At 90B34
  it compares the leading eight-byte field with the result of 1E6E0 on
  the remaining stream before dispatch through vtable 47DC10 slot +0x10
  to 61360. This is a separate parser from the slot 0 system reader.
* The application method at 2D5F90 / 2D0750 measures a serialized stream,
  merges the retained input, serializes again and calls the config.dat
  routine. Isolated Unicorn dispatch/envelope probes (Phase C,
  `out/live-saves/report.md`) additionally verified:
  * Dispatch `-1` → raw system writer (`data000.dat`, 4691 / 4679 B body,
    4708 / 4696 B on disk), `255` → raw voice writer (`data255.dat`, 2210 B
    body, 2227 B on disk), and nonnegative indexed requests (`data001.dat`,
    `data007.dat` with native LZW 916 B → 933 B on disk), all framed with
    `SAVEDATA\0` + unaligned u64le XXH64 (seed 0) over bytes `+17..EOF`.
    One-byte truncation, changed tag and zero checksum were rejected (12/12
    per game). Note that the envelope carries no game/slot identity field, so
    identical frames are indistinguishable by checksum alone.
  * Two clear-then-OR load orders with live `0x02` and disk `0x01`: startup
    `2D4872 / 2CF032` clears to `0x00`, selects slot 0, reads and merges to
    `0x01` (missing/truncated leaves `0x00`); the second path `2D7085 /
    2D1815` selects slot 0, reads, **clears to `0x00`**, and merges to
    `0x01` (missing/truncated leaves `0x02`); direct `15CD80 / 1594C0` does
    not clear (`0x02 | 0x01 = 0x03`).
  * `config.dat` (`2CE186 / 2C9006`): `i32le span` (includes hash, excludes
    tag) + `config\0` + u64le XXH64 (seed 0) + payload. Removing one payload
    byte still reached the success branch with an empty span and zero hash,
    so callers must enforce bounds independently.

## Phase C Steam observations

These runs used the installed Steam builds with Cloud disabled. File
mtimes, directory notifications, 250 ms polling and SHA-256 snapshots
locate visible writes relative to game events. A flush here means an
observed file update. The measurements cannot establish physical disk
durability, atomic multi-file commits or the instant of an in-memory write.

| Event | Observed files and restart results |
| --- | --- |
| Empty local directory (K01, A1) | No files at the first title. Clean exit produced only an all-zero `config.dat` (Kanon 193 B, AIR 186 B), without a valid record. Kanon retained a Steam index and required declining a read retry. |
| Gameplay and options (K02–K03, A1) | No initial system file at the Jan 7 or July 17 menu. Kanon's Jan 7 system digest persisted to Jan 11 despite further play. Kanon option edits changed only config. |
| First manual save (K02, A1) | Slot DAT, thumbnail, slot INFO, system DAT, system INFO, then config. First-to-last mtimes spanned 67.85 ms in Kanon and 69.57 ms in AIR. AIR's system digest survived `taskkill /F` at confirmation and cold launch. |
| Later manual and quick saves (K03, A3) | The same first five writes occurred in order. Quick slot 201 reached system INFO in 36.86–51.85 ms. No matching config rewrite was recorded in those bursts. |
| Kanon endings (K03) | An earlier ending updated collections by the completion prompt without a clear flag. Mai credits still showed the pre-ending disk state. Before title settled, 12002 became 1, CG count rose from 16 to 39 and music bits 0–21 included 20. System and config hashes and mtimes survived forced termination and cold launch. |
| DREAM completion (A3, seeded) | The July 19 second choice at `seen190+183028` and July 23/26 quick saves left 12019 set on disk. The July 26 digest persisted through credits and epilogue. By the completion prompt before title, body byte 10 changed from 0x04 to 0x99, clearing mask 0x04. 12073–12075 and 12085 were set. The new system digest survived title, forced termination and cold launch. |

### Older scenario loads

| Run | Reload and subsequent restart |
| --- | --- |
| K04 | Loading Jan 7 slot 1 after Mai, advancing one menu, returning to title, exiting and relaunching preserved the system hash and mtime, including 12002, 39 CG bits and 22 music bits. Config was rewritten with identical bytes on exit. Disk evidence alone cannot distinguish live preservation from OR. |
| A3 | Reloading pre-clear slot 2 and changing a July 18 answer retained the post-clear digest. Title return rewrote the file with identical varS1, CG (19) and music (18) banks. 12019 stayed zero through clean exit and another cold launch. A pure OR with the previous system snapshot would have revived it. |

AIR's July 17 slot 1 and slot 2 scenario DATs were byte-identical
despite the second run starting with 12019, 12073–12075, CG 141 and
music 25 added to A1. The differing bank values were absent from that
scenario comparison. The latter two bits were retention controls and
provide no EndRoll995 evidence. Arbitrary conflicting slot contents and
the native mechanism for clearing stale bits remain open.

### AIR cold admission (A2)

Only the first row was natural. Each other input changed just the listed
varS1 bits and system checksum from A1 while the game was closed.
Entries are visible story choices in order. Pages count gallery categories.

| Set registers | Stories | Pages |
| --- | --- | ---: |
| None | DREAM | 3 |
| 12073, 12074, 12075 | DREAM, SUMMER | 3 |
| 12076 | DREAM, SUMMER, AIR | 3 |
| 12076, 12079 | DREAM, SUMMER, AIR | 4 |
| 12077 | DREAM, SUMMER, AIR, First Sky | 3 |

The 12076 pair isolates the effect of 12079. These inputs test admission
without establishing natural attainment. K05, natural Kano, Minagi and
SUMMER clears, normal versus skipped EndRoll995, interrupted writes and
account-side Steam grants were outside the runs.

### File format checks

* All 36 final-name INFO observations (21 Kanon, 15 AIR, including
  rewrites) matched u64le at +0 = XXH64(seed 0, bytes [14,3628)).
  Kanon 285D22/286235 records the payload offset and hashes the tail.
  Readers 283DDD/2848CD skip the checksum, size and language count.
  Validate the uncovered u32le 3600 at +8 and u16le 3 at +12 separately.
  The timestamp is covered.
* Eleven scenario captures by slot and digest (seven Kanon, four AIR)
  each had one LZW block, expanding to 4,706–416,833 bytes across both
  games. Kanon 17F820 serializes the current record, then 2028D0 and
  201BD0 append variable histories before registered writers run.
  Decoder 145380 supports multiple blocks. After `LZW\0` at +17 come
  positive i32le total bytes and block count, then all pairs of code
  count and expanded size at +29, followed by the u16le code streams.
  The inspector bounds blocks at 256 (145D39) and codes per block at
  1–65,277 (147357–147376). It resets dictionary references per block,
  checks each expansion, their total and the exact packed length.
  Structural acceptance establishes neither progress nor game identity.
* First manual system files measured 18,434 B in Kanon and 19,645 B in
  AIR. The nonzero A2 cases later measured 19,669 B. The decoded bank
  offsets above held despite the larger dynamic sections. No voice file
  appeared. Valid config samples carried 22 bytes outside the checked
  span matching u32le 2, NUL-terminated `task::CGGallery`, u16le 65535.

## Scope of opcode reduction

The primary dispatch uses a byte map indexed by opcode+1 for codes 0..126.
Its fallthrough is 18F217 / 18B610. Game-specific dispatch runs next
(2F7520 / 2F1DC0), followed by the table indexed by opcode−26 for
26..134. The audit prints both table candidates even if an earlier
handler consumes the operation. The high byte changes the operand cursor.

The audit matched 213,334 skipped story records (134,467 / 78,867)
against `vm.json`, including unreachable records and excluding separately
pruned assignments. The 184 / 72 planner IDs are disjoint from the
10 / 11 known explicit setter IDs (104690 / 102860, including tail
transfers and task effects). Getter callbacks still read mutable state.

### Callback branch values

The two `callbacks.json` extracts record decimal RVAs, raw TESTs, physical
predecessors, signed 0x134 operands and local music requests. Run the audit
above to compare fourteen reports per game and AIR's fifteenth report
byte for byte or add `--write`
to regenerate `achievements.json`, `admission.json`, `callbacks.json`, `collections.json`,
`debug_access.json`, `eligibility.json`, `exits.json`, `native.json`, `opaque.json`, `reset.json`, `retry.json`,
`task_outcomes.json`, `tasks.json` and `variants.json` for both games, plus AIR-only `secondary_flags.json`
after both games pass.
The pinned executables and archives are only needed for extraction. The
CI verifier pins both files and checks the source rows, relocated false
edges and quiet destinations separately. A TEST passes by falling through.
The following results are conditional on reaching the site and on the
indicated native inputs. The witnesses are local traces, not promises
about scheduling, device availability or an uninterrupted playthrough.

| Site | Pass condition | False destination | Quiet destination |
| --- | --- | --- | --- |
| AIR seen501+430682, 430920, 431170, 431428, 431678, 431914, 432178, 432412, 432654 | 95240 returns 1 | PC + 40 | next listed test, then 483288 |
| Kanon seen110+22712, 36408 | BED6D8 nonzero | PC + 38 | 36408, 49486 |
| Kanon seen160+154572 | F3AFE8 differs from 100001 | 154618 | 165324 |
| Kanon seen166+264716 | F3AFE8 differs from 100001 | 264762 | 275030 |

**Mode writers.** The `stores` arrays enumerate 33 / 50 direct mode stores
to C03C18 / BED6D8. The `calls` arrays enumerate 38 / 43 direct calls to
8BF90 / 899E0. These inventories include startup and reset (232DF, 33EE4,
9630B / 22C4F, 33744, 93C1B), UI and input (e.g. 1BEF58 / 1B8828 set
one, 1DC616 / 1D5957 set two, 1FD165 / 1F5B25 set three), and task
handlers including Kanon's 3564A8–35FB69 group. The shared setter
writes ESI at 8C028 / 89A78. A zero request clears the field. A change
from zero to nonzero can be blocked by register 26013. The model takes
the mode at the store gate after any notifications. Script paths include
0x324, 0x130 and 0x134. The inventories cover the inspected static
references and helper calls. They do not constitute a machine proof
against arbitrary pointer aliasing.

**AIR 24003.** 2F3E15 calls 95240 and zero-extends AL. Each physical
predecessor is a 20-byte 0x137. The later tests can also be entered by
skipping the intervening records. The getter has an early veto at 95267
and an early success at 95364 (input edge bit 32 at 9535D with R10D
zero and the intervening gates open). The remaining path can fail at
954D8 before the mode read. At 9546E nonzero mode goes to 954CF, which
succeeds exactly for zero R10D. Other checks can also take that edge.
With zero mode and no such edge the 954B6–954C6 checks either reject
or reload R10D at 954C8. `Gates` projects these path conditions. Even
after a setter clear, an enabled early edge produces 1 and an idle
sample without the edge, alternate success or reload produces 0.
All nine tests therefore admit both arms under the modeled input gates.

**Kanon 24007.** 2ED5FB returns the mode dword unchanged. The 0x324
records at +22496 and +36254 physically precede the two tests. Their
handler can clear through 18EAE0 or 18EB06 (EDX zero), or bypass the
clear. A UI write of one at 1B8828 followed by the bypass passes.
A completed clear with no later write forces failure. Moji269 can clear
at 357515 on the [positive selection path](#kanon-moji269). Each of the 29 signed −1 operands follows 193CB3 to 193CE0
and clears. The three −3 operands instead branch at 193C83 to 193D27.
These records occur outside seen110. Neither physical adjacency nor the
first quiet join guarantees a fresh reset before the second sample.

**Kanon 24006.** 2ED5E7 zeroes EAX, 2ED5E9 compares the dword at
F3AFE8 to 0x186A1 and 2ED5F3 executes SETE AL. The script tests this
Boolean for zero. Direct RIP-relative uses of F3AFE8 are reads. The
music object at F3AF00 (e.g. LEA at 191EEB) has a current record at
+0 and a pending record at +148. The current ID is +E8 and the pending
ID is +230. The three current-ID store instructions are:

* 155663 clears a qword in the record initializer 155610. Construction
  via 1556D0 and reset at 151DE6 / 151DF2 cover both records. The call
  at 154772 after adoption clears only the pending record.
* 1546C4 loads +230 and 1546CA copies it to +E8 on successful adoption.
  The script 0x6B handler at 191C2E can dispatch via 191F92 → 98740 →
  988C1 → A4DE0 → 152090, staging EBX at 152357 after resource lookup.
  The alternate 988D0 path calls 152610 at 98A3D and stages at 15285A.
* 154D88 stores zero from R15D during teardown and checks for a pending
  replacement. Pending clears (152ACF, 152C5A, 154836, 154B65 and
  1B9FDD) and UI/task requests do not directly replace the current ID.

The immediate physical predecessors are 0x324 at +154404 / +264406.
Walking local predecessors back to the first 0x16B on each path gives
seen160+63450 (100001) or +131132 (100002), and seen166+219646
(100001) or +253660 (100011). The jumps at +134002 / +264244 can
skip the adjacent messages. The nearby seen160+147388 request lies
on a path that jumps away at +150428. With successful adoption and
no intervening change, 100001 forces the false edge and the other ID
forces fallthrough at each site. A stopped player also falls through.
A queued request alone leaves the result dependent on the prior ID.

### Retry and progress

The pinned story inventories contain 109,536 / 78,389 records in the
audited handler families. Excluding 15 / 32 direct retries ruled out by
the signed operand leaves **109,521 / 78,357 candidates**. These are
static counts, including 26 / 521 dispatches via the 0x7C family.
The nine Kanon task entries contribute 16 additional store sites and
zero additional story records.

Run `python -B tools/audit_native.py D:/random` to compare both local
images and archives with `data/evidence/{AIR,Kanon}/retry.json`.
Use `--write` to regenerate the native reports. The audit scans the
selected handler blocks and shared tails for the EAX copy from VM+20
to VM+24 and the zero byte write at VM+120 (hex offsets). The clear
can precede the copy. At 35730B two global writes intervene before
35731A. At 18BA98 the clear reloads the same VM from RSP+70.
The distinct store counts are **21 / 39**, including shared targets and
the reset handlers. The evidence contains sorted store RVAs, opcode
counts, signed histograms and the candidate total. CI checks the LF
digest, canonical serialization and VM counts without the local images.

The following are local branch conditions after control reaches the
corresponding test. Addresses are AIR / Kanon RVAs. A normal mode here
means outside 1–5 (962C0 / 93BD0). A failed resource test may itself
start a request before retrying.

| Handler | Store RVAs | Blocking test |
|---|---|---|
| 0x318 | 18ED90 / 18B19C | Main VM, dword 50EA64 / 50BD88 ≠ 1, positive signed mode or bypass byte, then zero counter or signed nonpositive result after decrement at 158FF88 / 14D6ED8. The retry writes mode 2. The decrement wraps at 32 bits. |
| 0x24 | 19278D / 18EB3B | Enabled channel still active or below the register 30024 time threshold, with the skip gate clear, B46 and 1CD4 set and the channel mode allowed. |
| 0x24 | 192FA5 / 18F370 | Requested asset unavailable (10B5A0 / 109440), or pending preload, queue or animation without input on the alternate path. |
| 0x24 | 193215 / 18F5F2 | Active channel scan and input gates, no skip, then nonempty range or B46 clear, B45 set or B47 set. |
| 0x24 | 193448, 193502 / 18F839, 18F8F1 | Transition resource unavailable (CCAC0 / CAAD0 false), or playback still active (158990 / 1551A0 true). |
| 0x29 | 18F595 / 18B943 | Normal mode, 26021 zero, at least one active slot of three, both child and input predicates true (C55A0 and 32700 / C35B0 and 32000). |
| 0x2B | 194AD1 / 190E59 | Resource lookup 1B13B0 / 1AAC50 failed. Request via 1B1380 / 1AAC20. |
| 0x2D | 194E5B, 194F42 / 1911EA, 19125F | Normal mode. With 26021 set, channel +384 remains active after input processing. Otherwise the timer, input or skip flags still demand a poll. |
| 0x2E | Kanon 191413, 19159E | Zero ID and an active channel below the positive duration threshold, or the untimed path with no accepted input or skip. Nonzero ID can wait on CAAD0 like 0x24. |
| 0x134 | 18F595, 197AE3 / 18B943, 193D6A | Signed operand ≥ 1 and mode 1–5, split by the bypass byte. The signed comparison at 197AB2 / 193D39 excludes every observed record. Reset effects remain. |
| 0x35 | 18F7C5 / 18BB72 | Normal mode and busy display (61100 / 5E9F0). |
| 0x37 | 18F595, 18F6F4 / 18B943, 18BA98 | Normal mode and busy display with signed byte ≠ 9 / 8, or normal mode and failure of the requested ID or a nonzero secondary ID (1F3E40 / 1EC950). The byte exemption skips only the busy test. |
| 0x3A | 190307 / 18C6C7 | Normal mode, busy display and 5C760 / 5A050 false. |
| 0x48 | 190713, 190A32 / 18CAC6, 18CDE3 | Normal mode. Negative selector and a missing layer ID, or busy unready display, active animation (1383E0 / 135810) or pending transition (1F5460 / 1EDF70). |
| 0x4A | 18F7C5 / 18BB72 | Normal mode, busy display and either nonzero selector, active mask (13A820 / 137790) or failed display readiness. |
| 0x6B, 0x6D | 195B4A, 190307 / 191E60, 18C6C7 | Music wait with no input (95240 / 92EF0 false) and playback pending (1569F0 / 153060 true). 0x6D additionally checks normal mode and active channel +384. |
| 0x71 | 195FFF, 1964D3 / 18D5DE, 1927B3 | Nonzero effective wait and channel +384 equal to 1, or an active channel stop or missing audio request latched during the scan (RSP+79 / RSP+78). Kanon branches back to the shared tail at 1922E4. |
| 0x77 | 196FF2 / 1932B0 | One of the required resources failed lookup, or selector 5 with 95610 / 93190 true and display ID unavailable. |
| 0x7C | 18F455 / 18B805 | Task present, DC1 set, E04 or skip set, and readiness helper 15F050 / 15B790 false. |

Signed byte readers 1B24C0 / 1ABD60 follow the optional header words.
AIR has 9,021 twos and 2,457 zeros for 0x37, nine zeros for 0x137,
and 15 values of −1 for 0x134. Kanon has 7,547 ones and 2,447 zeros,
ten zeros, and 29 values of −1 plus three of −3 respectively.
AIR contains six 0x318 records and Kanon contains one.

Task readiness fails when D34 equals 2 and the child at D0 is absent,
C4F is set or C55A0 / C35B0 returns true, unless (D98 or D9C equal
to 2), DAD and C9FB0 / C7FC0 all permit completion. Kanon task entry
tests use the following branches.

* Tasks 2, 7 and 9 test the same child condition at 355A8C, 35A7BC
  and 35C88C. Their other stores (355C40, 35A953, 35CA3D), task 4
  (3582B4), both task 5 paths (359513, 3594F7) and task 10 (35DF9F)
  wait on entry readiness. In special mode the owner must match.
  Otherwise the object must exist and C42A0 must succeed.
* Tasks 3, 6 and 8 use the entry test directly on one path and
  retry when 92EF0 fails on the other (35745F, 35A167, 35BB92).
  Task 3 also checks the objects at 1050, 1058 and 1060 (35730B,
  35739F, 357433). State +1128 of 1 or 3, or 2 with +1164 unequal
  to zero or unordered, triggers 3D550 and retry.

`RetryProgress.lean` models the selected branch and helper observations
at each scheduler poll. The native mapping is a static audit boundary.
Lean checks the inventory and proves that a simultaneous release at
poll H bounds retries from poll i by H − i, even if different stores
block earlier polls. Completion means leaving this retry loop. A zero
counter with mode 2, a continuously busy display, either missing ID
and a busy task each admit an infinite trace with no finite completion.
No fairness or eventual release is inferred from the archive.

### Other effects that preclude unconditional inertness

* All 96 / 89 records of 0x10B have index 1 and mode 0 after the optional
  header word. Both require `1 ≤ index ≤ i16le(_varnum,32) = 3` for this
  bank (876FA → 18DBC0 / 84B3A → 18A0BF). AIR writes VM dword +0 and
  an ID in 201–211 to `[VM+25B8] + 8*index` and the following dword
  (18DBF3–18DC03). Kanon uses `[VM+2590] + 12*index + 4*lane`
  for active lanes 0–2 (18A0CD–18A1F5). Every triple is consecutive
  from 201+3k through 203+3k for k in 0–33, so the −1 fallback is unused.
  The string lookups at 1A131A / 19C96F use those same arrays. Their
  separation from numeric SystemData and global banks assumes valid,
  distinct allocations. The index is not a numeric register ID.
* AIR 0x89 (11,966) is not unhandled: after the primary/secondary tables
  miss, the game-specific dispatcher 2F7520 handles low bytes 0x79 and
  0x89 (only when register 26021 is zero). The 0x89 branch at 2F755A
  reads registers 26021, 101, 8001 and 8002, updates UI globals, calls
  1F5ED0 and writes register 8002 (0x1F42) to 0 through 104690 at
  2F7824/2F7848. The 0x79 branch at 2F785F reads a signed operand and
  has a retry path for value 998 (2F7893), outside both skipped inventories.
  Both break a no-effect claim, although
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
  child-specific pointers including +0x150 (18012B–180172). **Both**
  180100 and 181EC0 copy 0x3D28 bytes from [parent+0x150] into
  [child+0x150] and rebind the first qword to the child (18019F–1801C5
  and 181F4A–181F70). The first also copies the indexed array at
  1801F4–18026D. The 0x4A family calls 180100 at 190129 and 1901D8.
  The back edge at 190166 reuses child state without recopying.
  The 0x48 family has a similar loop at 190951–19099A. No SystemData
  copy-back was found. Parent +0x120 can change. The read-bit setter
  15B550 uses global storage at 15B589, including calls from 0x324
  (19390C, 193F59), 0x29 (19761C) and the 0x4A tail (19022B).

## Internal variant outputs (B02)

The units of `Display.audit` are physical TEST sites. A test can refer to an
earlier choice, a threshold or a carried value. Its pass and fail arms need
not correspond to two options at the current menu. The extractor follows
both raw successors, including jumps, scene transfers and call stacks. It
normalizes nested checkpoints and intersects mandatory record positions
before enumerating paths. Each interval excludes the opening TEST and
ends immediately before the first mandatory common record (`join`).
The later normalized boundary (`target`) can be a menu, checkpoint or
ending (113/32/12 AIR and 74/88/4 Kanon).

`variants.json` stores paths in pass-first depth-first order. Each vector
uses site-local IDs interned by equality of concatenated self-sized record
bytes, excluding alignment padding. Zero means empty. The eight columns
below preserve order within each projection. The emitted projection keeps
all non-control records in their original interleaving. Messages include
their serial and payload. Opaque includes all skipped non-message records,
including task and pair subcategories. Each arm digest is SHA-256 over
the concatenated binary SHA-256 digests of each vector's eight streams in
order. No text is exported. The path products are structural. Nested tests
may be correlated, so these counts do not assert joint feasibility.

| Channel | AIR different / mixed / equal | Kanon different / mixed / equal |
| --- | --- | --- |
| Raw including control | 157 / 0 / 0 | 166 / 0 / 0 |
| Emitted | 154 / 3 / 0 | 162 / 3 / 1 |
| Messages | 100 / 3 / 54 | 105 / 2 / 59 |
| Opaque | 124 / 2 / 31 | 122 / 2 / 42 |
| Retained writes | 9 / 1 / 147 | 11 / 1 / 154 |
| Erased writes | 57 / 4 / 96 | 3 / 0 / 163 |
| Task calls | 3 / 0 / 154 | 0 / 0 / 166 |
| Pair records | 122 / 2 / 33 | 0 / 0 / 166 |

Different means every cross-arm pair differs. Mixed admits both results.
Across 164,032 / 188 structural pairs, 3 / 4 have equal emitted projections.
None have equal raw streams.
Both arms at Kanon `seen140+302894` emit nothing before +302924.
All 18 / 11 sites with declared triggers (26 / 11 polarities) have
disjoint emitted traces. Another 136 / 151 have disjoint traces without
a declared trigger. `Variants.hasPair_iff` and `collapse_difference`
separate this comparison from destination equality.

### AIR selector

Every one of 11,966 0x13E records (191832) precedes 0x89 (2F755A)
and a literal reset of 101. The A01 PC lists index the unsigned word
vectors in `writes` by scene and destination. There are 14,423 writes to
101 (2,457 ones and 11,966 zeros), 1,299 to 8001 and 2,457 to 8002.
The union of the collapse intervals contains 1,037 / 69 / 95 distinct
writes respectively and 942 pairs. No story assignment sets 26021.

The game-specific branch requires 26021 zero. It selects the low word
of 8002, falling back to 8001 for zero. A change updates +4C without
clearing 8002. For an unchanged selection outside 1–134, +DBC zero,
101 zero and a different nonzero 8001, the handler restores 8001.
Only the main VM enters the subsequent request and clear logic. A cache
miss with no matching active ID reaches the mode test. Modes outside
1–5 request 1F5ED0 with the selected ID. On restoration the cache/active
test passing reaches 2F7824 even if the request was suppressed. A later
mode in 1–5 reaches 2F7848 independently, including on cache/active hits.
Both setters clear 8002. The model takes the observed cache, active ID
and mode samples as inputs and assumes stable selector reads across
helpers. `air_variant` contrasts 68 and 65001 under the same protected
register projection. The model makes no voice or rendering attribution.

### Kanon Moji269

The seven key-3 calls in `event269` lie outside the collapse intervals.
The VM calls this scene at `seen248+235676`. The collapse at
`seen248+156452` already joins at +158934, before that call. The
normalized destination +262496 alone would obscure this distinction.
The handler at 357150
reads two signed arguments with zero defaults. Positive selectors
1/2/3 occur at +40/+308/+472, negative waits at +292/+412/+540
(6500/4500/7000), and cleanup at +556. On the positive path, failed
readiness retries. A ready call stores the selector at task +1074
(3576CE). With a running task and previous selector at least one,
357515 clears BED6D8 and the display branch indexes +1048 + 8 times
the selector. Otherwise it skips that clear. The separate 1–5 mode
test can suppress activation after selection. `moji_clear` models the
positive branch only. Negative waits have their own fade and retry
paths. `moji_frame` uses A02's admitted action and frame assumptions.
Native correspondence, actual resource rendering, audio and scheduling
remain external throughout.

## Lean boundary

* `Condition.counter_history` and `counter_arm` relate the recursive
  contribution ledger to VM tests of Kanon 6002, 6003 and 6006 at
  12, 6 and 15 sites per root. The ledger accounts for subtraction,
  saturation and the change of meaning of 6006 in the later phase.
* `Condition.independent_causal` certifies 269 steps (150 AIR, 119 Kanon)
  with opposite test results from one root and a single changed answer.
  `Condition.Separator.no_flip` excludes such pairs for the remaining
  149 choice-bound steps (36 AIR, 113 Kanon). On paths that answer the
  nominated menu and reach the test, the arm is constant or determined
  by whether another menu was answered. The VM monitor checks this
  prediction across all admitted roots, including the DREAM handoff.
  The other 31 steps have no nominated answer and retain local equivalence.
* `SkipCauses.entrance_sufficient` certifies 459 sufficient entrances.
  `entrance_not_sufficient` witnesses bypasses for 111 others.
* `Sibling.exact_anchor` binds 84 event identities to VM coordinates
  and evidence. There are 83 message prefixes and one resource action
  (`bathroom-door`). Event names and translations remain editorial.
* `Recovery.quantify_iff` and `invalid_iff` distinguish all, some, no
  and empty compatible histories. Each history may use a different
  continuation. `Published.products` checks every reachable derivative
  of the 43 AIR and 41 Kanon events against the TypeScript monitor,
  including starts, answers, chapter transfers, hits and feasibility.
  Representative root-zero joins compare full derivative sets, hit
  scope and option verdicts. Confirmed recovery cases check first loss,
  alternatives, `Recovery.reload` and the returned suffix in both games.
  These cases sample UI histories. The exhaustive check covers the
  event automata.

* `Admission.lean` checks canonical LF-normalized `admission.json`,
  descriptor operands, ordered roots, histories and compiled entry fetches.
  `prefix_exact` exposes the resource check. `choice_eq` includes the
  decoded-bit and DREAM handoff conditions for every override value.
  `correspondence` relates ordinary page admission to `Unlock.checkAdmission`.
  `independent` allows arbitrary flags and collection bits at fixed page.
  These proofs model the inspected slices. They do not prove x64 branch
  coverage, indirect callees, startup state, persistence or reset.
* `Unlock.lean` proves AIR selector priority, launch/F11 counter cycle,
  ordinary prefix lower bound and the four-entry test on decoded flags.
  `Unlock.checkJourneys` applies `Witness.admitted` to every episode and
  preserves/checks AIR `12079`. Journey checks assume native title
  admission and modeled carry or reset.
* `Reset.lean` checks [episode reset and interruption](#episode-reset-and-interruption).
  The certificate binds the canonical reports to the retained VM rows.
  `no_bypass` uses the source trace cut to exclude entry past the first
  write or lock on paths to each audited EXIT. Native instruction
  correspondence and the scope of the input gates remain external.
* `Unlock.MultiRun.Admitted` requires a title-admitted VM run to each
  recorded exit. AIR DREAM records the terminal value of 12019.
  Other AIR exits must preserve it. Given the closed exit-write table,
  `lockstep` relates live and disk stores to the journal after any
  admitted action sequence for AIR 12073–12077 and 12079 and Kanon
  12001–12002. `admitted_queries` also gives both AIR chapter and gallery
  queries and the latest DREAM value on each copy. Under the snapshot
  assumptions below, `admitted_restart` restores the latest flushed
  DREAM value, including zero, across crash, old-slot reload and query.
* `Persistence.lean` checks copy and clear sites and proves bytewise OR
  preserves live bits. The pointwise system model distinguishes direct
  merge from the two reset orders. Assuming completed snapshot replacement,
  readable disk and separate scenario state, restart discards unflushed
  writes, preserves flushed sets and clears, and old-slot reload frames
  both system copies. `Unlock.airGalleryPages` depends only on 12079 and
  the exact override. Native correspondence remains external to Lean.
* `Gallery.lean` cross-checks `data/evidence/{AIR,Kanon}/gallery.json`
  `taskCalls` against `taskInventory`, checks all 13 replay span covers,
  validates decoded system-bank bounds/offsets, runs all four request
  predicates (AIR/Kanon gallery, AIR/Kanon music, 314 single-bit
  omissions), and checks the four local task write/callback exclusions
  in `Verify.lean`.
* `Eligibility.lean` checks the [native task rows](#native-collection-rows-and-percentage-a11)
  and proves the page gate, percentage and music directory relation.
* `Callbacks.lean` proves the sampled predicates, reset inventory, local
  witnesses for both arms, VM expression evaluation and compatibility
  with `Persistence.callback_join`. Native path conditions and audio
  activation are external inputs. The checked PLift includes the runtime
  evidence and VM comparison.
* `Effects.lean` checks exit writes, real compiled register frames
  (AIR 178 operands + 6 reserved = 184 vs 10 setters; Kanon 72 vs 11),
  silent reconvergence for the 9 / 4 callback tests and conditional
  retry bounds (`bounded`, `prefix_bound`,
  `no_fixed_retry`, `reject_stutter`). Adding Kanon 24007 invalidates the
  disjoint setter frame.
* `RetryProgress.lean` checks the [retry inventory](#retry-and-progress)
  against both VM files and native reports. It proves direct reset
  exclusion, progress under a release schedule and persistent stalls.
* `Persistence.Opaque` compares all 36 / 38 kinds against both inventories.
  `control` uses the decoded aligned width or a current-PC retry with
  +0x120 cleared. `support`, `indexed_frame`, `single` and `multi` frame
  numeric planner and persistent registers and untouched shared cells
  for admitted effects. Callback answers, task state, UI, read bits,
  CG, music and Steam requests have separate effects. `isolated`,
  `refresh`, `loop_vs_refresh` and `shared_setter` cover the copied child projection even
  for arbitrary finite child bodies. The model assumes the observed
  control transfers, nonaliasing and effect bounds. It does not prove
  x64 refinement, callback stability or progress. See the separate
  [EXIT analysis](#exit-headers-and-continuations) for A07,
  [direct collection acquisition](#direct-collection-acquisition) for A08,
  [task dispatch and lifecycle](#task-dispatch-and-lifecycle) for A09,
  [task-only bit outcomes](#task-only-bit-outcomes) for A10,
  [native eligibility](#native-collection-rows-and-percentage-a11) for A11,
  [joint collection reachability](#joint-collection-reachability-a12) for A12
  and [achievement requests](#achievement-requests) for A13.
  All 23 ledger families P01–P07, A01–A13 and B01–B03 are certified
  under their stated assumptions, including [B01](#air-secondary-title-flags-b01),
  [B02](#internal-variant-outputs-b02) and
  [B03](#debug-access-and-mass-collection-changes-b03).

## External assumptions

The admission and reset proofs retire `titleAdmission` and `nativeReset`.
The effect, callback, retry and task models retire `opaqueOpcodeEffects`.
Collection acquisition, eligibility, joint reachability and request proofs
retire `galleryMusicCompletion`. These results apply under the models' stated
conditions. In particular, `assumed_inert` still permits indirect reads and
retry stalls. Individual fetches alone cannot establish a complete run.

`Persistence.verify` requires empty `grants` and exactly these
`Persistence.gaps` in order for both games, including under `--strict-gaps`.

* `nativeRefinement` assumes the running x64 binary and indirect call
  targets implement the audited models, including memory non-aliasing
  and the modeled scheduler, input and audio timing conditions.
* `diskPersistence` covers OS and filesystem flushes and crash durability
  beyond the model's completed snapshots.
* `reloadPrecedence` covers which local or cloud save wins on reload or
  restart beyond the sampled histories.
* `steamGrant` covers Steamworks client and server acceptance and account
  persistence beyond the certified `ACHIEVEMENT_%03d` request protocol.
