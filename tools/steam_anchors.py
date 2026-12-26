"""Extract functional Steam menu anchors from the pinned private archive."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
from struct import unpack_from

from steam_records import JUMPS, MENU, SET, TEST, choices, decode, scenes, target
from pak_search import CALL, EXIT, RETURN, TRANSFER, search
from steam_model import BUILDS

MESSAGE = 0x324


def reachable_prompts(game, program, candidates):
    """Intersect local predecessors with complete histories, including restarts."""
    code = {(s, pc): (op, arg, after) for s, pc, op, arg, after in program}
    # The script uses 16-bit register numbers. A scratch register outside
    # that space records which otherwise inert message was last encountered.
    scratch = 1 << 16
    probes = {}
    for (scene, pc), offsets in candidates.items():
        menu = code.pop((scene, pc))
        if menu[0] != MENU or pc + len(offsets) + 2 >= menu[2]:
            raise ValueError(f"Cannot instrument menu at {scene}+{pc}")
        for i, offset in enumerate(sorted(offsets)):
            code[scene, offset] = SET, (scratch, offset + 1), offset + 1
            # Both guard arms rejoin immediately inside the original menu
            # record, so every original jump still visits the first probe.
            here = pc + i
            code[scene, here] = TEST, (scratch, "==", offset + 1, here + 1), here + 1
            probes[scene, pc, offset] = f"{scene}+{here}:True"
        end = pc + len(offsets)
        code[scene, end] = TEST, (scratch, "==", 0, end + 1), end + 1
        code[scene, end + 1] = SET, (scratch, 0), end + 2
        code[scene, end + 2] = menu
    missing = set(search(game, code)["missing_guard_arms"])
    for (scene, pc), offsets in candidates.items():
        if f"{scene}+{pc + len(offsets)}:True" not in missing:
            raise ValueError(f"Menu reached without a prompt at {scene}+{pc}")
    return {(s, pc): {o for o in offsets if probes[s, pc, o] not in missing}
            for (s, pc), offsets in candidates.items()}


def prompt_by_pick(game, program, key, offsets):
    """Publish a prior-choice binding only when every pick uniquely selects a source."""
    scene, pc = key
    prior, (register, count), after = max(
        (i, arg, end) for s, i, op, arg, end in program if s == scene and i < pc and op == MENU)
    selected = []
    for pick in range(count):
        fixed = [[scene, prior, SET, (register, pick), after] if (row[0], row[1]) == (scene, prior)
                 else row for row in program]
        sources = reachable_prompts(game, fixed, {key: offsets})[key]
        if len(sources) != 1:
            raise ValueError(f"Ambiguous prompt for {scene}+{prior} option {pick}")
        selected.extend(sources)
    if set(selected) != set(offsets):
        raise ValueError(f"Incomplete prompt binding at {scene}+{pc}")
    return dict(menu=f"{scene}+{prior}", offsets=selected)


def menu_contexts(records, day_register, initial_day, missing=()):
    """Track the day and last message on every local path. Calls break local context."""
    contexts = {}
    pending = [(0, None, initial_day)]
    visited = set()
    while pending:
        pc, previous, day = pending.pop()
        if (pc, previous, day) in visited:
            continue
        visited.add((pc, previous, day))
        op, raw, after = records[pc]
        if op in (RETURN, 0x119, TRANSFER, EXIT, 0x19):
            continue
        if op == MESSAGE:
            previous = pc
        if op == SET:
            reg, value = unpack_from("<Hh", raw, 6)
            if reg == day_register:
                day = value
        if op == MENU:
            existing, sources = contexts.setdefault(pc, (day, set()))
            if day is None or day != existing:
                raise ValueError(f"Unresolved menu date at {pc}")
            sources.add(previous)
        if op in (MENU, CALL):
            previous = None
        if op in JUMPS or (op == TEST and (pc, False) not in missing):
            pending.append((target(raw), previous, day))
        if op not in JUMPS and after in records and (pc, True) not in missing:
            pending.append((after, previous, day))
    return contexts


# For these pinned builds the preceding line helps locate the decision.
REVIEWED = {
    "AIR": {
        "seen163+9072",    # Follow the vanished girl
        "seen163+242864",  # Watch the man or follow Misuzu
        "seen163+245570",  # Check inside or keep waiting
        "seen163+315372",  # Go outside for a better view
        "seen170+28458",   # Find another source of income
        "seen170+49474",   # Get away from the girl with the juice
        "seen170+81448",   # Explain how the doll was lost
        "seen170+96962",   # Answer a difficult question honestly
        "seen170+136824",  # Test the telephone
        "seen170+206732",  # Agree to repair the shed door
        "seen170+230136",  # Respond to the narrowed eyes
        "seen170+256524",  # Accept or decline the drink
        "seen170+259766",  # Respond to the offer to share a drink
        "seen170+266408",  # Decide how to act after drinking
        "seen190+44446",   # Leave the deserted spot
        "seen190+102110",  # Choose where to search for food
        "seen190+131730",  # Respond to the remark about math
        "seen190+152814",  # Rate the animal's cuteness
        "seen190+183028",  # Trust the hunch
        "seen190+208084",  # Ask about the punishment
        "seen200+21408",   # Choose what to ask for
        "seen200+55450",   # Explore the unmarked directions
        "seen200+60318",   # Approach despite the lack of tension
        "seen200+83088",   # Ask about the accessory
        "seen200+85280",   # Hear the story
        "seen200+98192",   # Respond to the renewed annoyance
        "seen200+116674",  # Try a performance with the doll
        "seen200+136832",  # Choose between the store and the bridge
        "seen203+1384",    # Pass the time until she wakes
        "seen203+72298",   # Explore an unfamiliar path
        "seen203+75234",   # Fight or escape
        "seen203+150904",  # Follow the man to work or wait
        "seen203+197560",  # React to her sadness
        "seen210+15394",   # Confirm or demonstrate strength
        "seen210+30504",   # Let Misuzu add to the map
        "seen210+38530",   # Decide whether to rely on the map
        "seen210+42956",   # Choose where to ride
        "seen210+187066",  # Respond as Misuzu waves her hands
        "seen220+15510",   # Make plans for after class
        "seen220+37846",   # Finish the bout at the ring edge
        "seen220+64196",   # Show off as a street performer
        "seen220+83774",   # Seek a replacement map
        "seen220+161060",  # Answer Misuzu's repeated question
        "seen220+239686",  # Turn back at the damp breeze
        "seen230+20734",   # Change out of the depressing shirt
        "seen230+26258",   # Turn to Misuzu about lunch
        "seen230+31900",   # Choose where to earn money
        "seen230+75052",   # Choose the next stop
        "seen230+93886",   # Pass time in the kitchen
        "seen230+96480",   # Respond to the offer of cards
        "seen230+102030",  # Pick a direction without the map
        "seen230+103286",  # Approach the town exit
        "seen230+104486",  # Leave town on foot
        "seen230+145892",  # Act on the sudden impulse
        "seen230+196096",  # Write the doll's description
        "seen230+220762",  # Pick a destination on the distorted map
        "seen230+252540",  # Interrupt the study session or wait
        "seen230+284388",  # Retry after the interruption
        "seen230+292644",  # Decide whether it is worth trying
        "seen230+317108",  # Play or stick to the new resolution
        "seen233+78340",   # Heed the request for distance
        "seen233+93710",   # Turn in the narrow passage
        "seen240+20706",   # Try chewing the bones
        "seen240+47128",   # Accept the noodle invitation
        "seen240+252110",  # Hand over the doll
        "seen240+343848",  # Keep teasing or let her return
        "seen240+356356",  # Overcome the hesitation to ask
        "seen241+131190",  # Stay or leave before speaking
        "seen260+29606",   # Find the delivery destination
        "seen260+278604",  # Respond to the pleading look
        "seen285+116090",  # Offer to search together despite possible telepathy
        "seen285+239440",  # Choose a dramatic catchphrase
        "seen285+241838",  # Investigate the clinic's secret
        "seen285+273502",  # Preference for older women
        "seen285+328244",  # Keep listening to the examination
        "seen285+333224",  # Stay unnoticed or imitate a cat
        "seen287+57576",   # Choose a dictionary volume
        "seen287+59318",   # Keep reading despite the boredom
        "seen501+142928",  # Deal with the familiar predicament
        "seen501+256488",  # Board the bus
        "seen501+280262",  # Remain with Kano or break contact
        "seen501+292662",  # Choose where to look for her
        "seen501+318248",  # Look for her at the bus stop or shrine
    },
    "Kanon": {
        "seen050+14070",   # Stay under the covers or get up
        "seen050+66504",   # Encourage another attempt
        "seen050+81658",   # Agree to be included
        "seen050+121510",  # Explain the collision
        "seen050+132606",  # Ask more about getting involved
        "seen050+141334",  # Join her in hiding
        "seen050+162444",  # Accept a share of the spoils
        "seen080+8574",    # Check inside or ignore the situation
        "seen080+12510",   # Compete with the alarm clocks
        "seen080+84664",   # Accept the escort to the school entrance
        "seen080+93430",   # Consider joining a club
        "seen080+205946",  # Resume an old routine
        "seen090+13314",   # Wait for Nayuki to finish breakfast
        "seen090+15930",   # Allow a little more time
        "seen090+81768",   # Respond to the whisper
        "seen090+116086",  # Dodge the punch
        "seen090+173082",  # Start talking to the two silent girls
        "seen090+224514",  # Accept help
        "seen090+238408",  # Evaluate the help received
        "seen110+17372",   # Heed the warning against entering
        "seen110+49486",   # Decide whether to wait
        "seen110+62772",   # Respond to the girl's pallor
        "seen110+107814",  # Apologize for too much teasing
        "seen110+119078",  # Join the search
        "seen110+157182",  # Spend the time idling
        "seen110+173686",  # Clarify what to do right now
        "seen120+49718",   # Respond to the growling stomach
        "seen120+81382",   # Speak to the girl ignoring him
        "seen120+91126",   # Have lunch with Mai
        "seen120+104858",  # Act on the idea at lunch
        "seen120+117788",  # Confirm whether the offer was serious
        "seen120+137448",  # Help her keep looking
        "seen120+168118",  # Eat something before dinner
        "seen120+187676",  # Investigate the missing money or leave it to Akiko
        "seen120+223352",  # Visit the girl at school at night
        "seen120+252090",  # React to Makoto's suspected prank
        "seen130+34642",   # Respond to Nayuki's clasped hands
        "seen130+42828",   # Mention Shiori's visits to school
        "seen130+47746",   # Give Kaori an explanation
        "seen130+51480",   # Bring up Shiori with Kaori
        "seen130+53158",   # Respond to Nayuki's plea for help
        "seen130+94106",   # Reconsider eating
        "seen130+134856",  # Trust the promise about lunch
        "seen130+147994",  # Head home through the snow
        "seen130+158864",  # Respond to Ayu's fading voice
        "seen140+23484",   # Stop Nayuki from approaching the cat
        "seen140+47686",   # Accept the warm taiyaki
        "seen140+81280",   # Keep waiting in the cold or go inside
        "seen140+111786",  # Intervene on her behalf
        "seen140+134176",  # Eat now or wait until home
        "seen140+139206",  # Allow a second helping
        "seen140+206818",  # Imagine eating Ayu's cooking
        "seen140+220496",  # Go out while Nayuki and Akiko are away
        "seen140+221824",  # Choose a direction for the outing
        "seen140+277410",  # Leave the beef bowl behind
        "seen140+324570",  # Decide what to do with the noodles
        "seen160+41300",   # Look for the missing Mai
        "seen160+134504",  # Join the usual Saturday lunch
        "seen160+165324",  # Make a suggestion after pretending to think
        "seen160+192752",  # Respond to the lack of emotion
        "seen160+210736",  # Answer the question about today's plans
        "seen160+213314",  # Make plans for Sunday
        "seen166+37308",   # Stay near her home in the shopping district
        "seen166+86984",   # Imagine the possible trouble
        "seen166+94086",   # Choose a name
        "seen166+129518",  # Join Makoto in the bath or leave
        "seen166+152180",  # React to Makoto disrupting sleep
        "seen166+173214",  # Identify the girl at the school gate
        "seen166+237624",  # Choose how directly to start the conversation
        "seen166+261490",  # Call out to the girl standing alone
        "seen180+38766",   # Answer the question about cuteness
        "seen180+126268",  # Comment on Mai's effort
        "seen180+141946",  # Accept the shopping invitation
        "seen180+150326",  # React to drowsiness in class
        "seen180+183238",  # Give Nayuki an opinion
        "seen198+44548",   # React to her signal
        "seen198+85700",   # Respond to the difficulty of climbing the stairs
        "seen198+151766",  # Reflect on past feelings
        "seen198+178342",  # Find another plan
        "seen198+182060",  # Replace the embarrassing suggestion
        "seen198+220698",  # Intervene in the student council discussion
        "seen198+256796",  # Choose what to do after sitting down
        "seen198+312924",  # Explain the hoped-for reply
        "seen236+10306",   # Decide how to spend lunch break
        "seen248+46054",   # Choose a lunchtime activity
        "seen248+95380",   # Track the movement
        "seen248+107036",  # Ask about the nagging thought
        "seen248+262496",  # Interpret Mai's lesson
        "seen248+283000",  # Let Sayuri join in
        "seen288+14626",   # Recall Sayuri's surname
        "seen288+64960",   # React when Mai refuses to move
        "seen288+154606",  # Respond to movement on the right
        "seen288+168092",  # Catch up before the corner
        "seen288+177128",  # React to the shattering light
        "seen288+225202",  # Respond to the approach through the hole
        "seen401+10482",   # Comment on Nayuki's name
        "seen401+39282",   # Report exam preparation
        "seen401+40910",   # Respond to an unexpected study invitation
        "seen401+74122",   # React to the weak laugh
        "seen401+94478",   # Study Japanese alone or together
        "seen401+120402",  # Ask about Nayuki's birthday
        "seen401+140088",  # Plan the last exam review
        "seen401+237978",  # Consider a belated birthday present
        "seen410+65986",   # Rely on Ayu's earlier boast
        "seen410+147614",  # Continue teasing or stop
        "seen411+8322",    # Help with the unfinished drink
        "seen411+39560",   # Whether the guest is a nuisance
        "seen411+126388",  # Respond to the plea to save Akiko
        "seen411+191974",  # Admit or deny worrying
        "seen412+57466",   # Check outside the window
        "seen412+62080",   # Respond to the repeated knocking
        "seen420+30192",   # Accept or decline the snowball fight
        "seen420+57856",   # Respond to her embarrassed glance
        "seen420+152696",  # React as she runs off
        "seen420+209758",  # Predict whether she will come on Monday
        "seen420+285014",  # Promise to treat Shiori as an ordinary girl
        "seen422+36618",   # Respond to the offer to make an extra portion
        "seen422+84368",   # Eat the rabbits as punishment
        "seen422+120840",  # Describe the relationship
        "seen422+236812",  # Admit or deny the suspicion
    },
}


def localized_prompt(site, raw):
    pos = 10
    lines = []
    for codec, width in (("utf-16le", 2), ("utf-8", 1), ("utf-16le", 2)):
        size = unpack_from("<h", raw, pos)[0]
        pos += 2
        end = pos + (size * 2 if width == 2 else -size)
        if end <= pos or raw[end:end + width] != bytes(width):
            raise ValueError(f"Invalid prompt length at {site}")
        line = raw[pos:end].decode(codec)
        if line.splitlines() != [line]:
            raise ValueError(f"Expected one prompt line at {site}")
        lines.append(re.sub(r"^@[^@]+@", "", line))
        pos = end + width
    if len(raw) != pos + 5 or raw[pos] != 11:
        raise ValueError(f"Invalid prompt trailer at {site}")
    return lines[::-1]


def prompt_fields(site, records, sources, *, reviewed=False):
    if not sources or None in sources:
        raise ValueError(f"No local prompt at {site}")
    offsets = sorted(sources)
    prompts = [localized_prompt(site, records[o][1]) for o in offsets]
    lines = prompts[0]
    if any(p != lines for p in prompts):
        reason = "conditional"
    elif not reviewed or any(not any(c.isalnum() for c in line) for line in lines):
        reason = "omitted"
    else:
        return dict(promptOffsets=offsets, prompt=lines)
    return dict(promptOffsets=offsets, prompt=[None] * 3, promptGap=reason,
                promptDigests=[sha256(records[o][1]).hexdigest() for o in offsets])


def extract(data):
    digest = sha256(data).hexdigest()
    game = next((name for name, build in BUILDS.items() if build[2] == digest), None)
    if not game:
        raise ValueError("Unknown SCRIPT.PAK digest")
    root = Path(__file__).resolve().parents[1]
    model = json.loads((root / "formal" / "Steam" / f"{game}.json").read_bytes())
    if model["sha256"] != digest:
        raise ValueError("Model archive mismatch")
    missing = {}
    for key in model["with_carry"]["missing_guard_arms"]:
        scene, guard = key.split("+")
        pc, arm = guard.split(":")
        missing.setdefault(scene, set()).add((int(pc), arm == "True"))
    anchors, candidates, messages = {}, {}, {}
    for scene, chunk in scenes(data):
        records = decode(chunk)
        if not any(op == MENU for op, _, _ in records.values()):
            continue
        # Kanon seen180+185666 transfers to seen410 before the day changes.
        initial_day = 19 if game == "Kanon" and scene == "seen410" else None
        contexts = menu_contexts(records, 6001 if game == "Kanon" else 6003, initial_day, missing.get(scene, ()))
        month = 1 if game == "Kanon" else (8 if scene in ("seen501", "seen607") else 7)
        for pc, (op, raw, _) in records.items():
            if op != MENU:
                continue
            site = f"{scene}+{pc}"
            if site in model["with_carry"]["missing_menus"]:
                continue
            day, sources = contexts[pc]
            labels = choices(raw)
            anchors[site] = dict(build=model["build"], date=f"{month:02}-{day:02}",
                                 options=list(zip(labels["zh"], labels["en"], labels["ja"], strict=True)))
            if None in sources:
                raise ValueError(f"No local prompt at {site}")
            candidates[scene, pc] = sources
            messages[scene, pc] = {o: records[o] for o in sources}
    for key, sources in reachable_prompts(game, model["program"], candidates).items():
        site = f"{key[0]}+{key[1]}"
        fields = prompt_fields(site, messages[key], sources, reviewed=site in REVIEWED[game])
        if excluded := candidates[key] - sources:
            fields["excludedPromptOffsets"] = sorted(excluded)
        if fields.get("promptGap") == "conditional":
            fields["promptByPick"] = prompt_by_pick(game, model["program"], key, sources)
        anchors[site].update(fields)
    return anchors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pak", type=Path)
    print(json.dumps(extract(parser.parse_args().pak.read_bytes()), ensure_ascii=False, indent=2))
