"""Reviewed correspondences for the pinned ME_ALL scripts, in decimal bytes.

A negative PC denotes the false arm of goto_unless. Use the original test,
not a later correlated test or a common credits return.
"""

MISUZU = "seen241+415282"
BIRD = "seen163+9072"
DEPARTURE = "seen420+355798"
COMMON = "seen259+8348"
FIREWORKS = "seen130+213916"
QUIET = "quiet-prank-week"

EXITS = {
    "AIR": {
        "seen444+22870": (444, 39098),
        "seen241+289008": (304, 16061),
        "seen241+354840": (311, 6523),
        MISUZU: (311, 42580),
        "seen285+77772": (285, 154159),
        "seen501+289474": (503, 124681),
        "seen501+354776": (503, 181904),
        "seen501+483426": (506, 84603),
        "seen607+261632": (644, 132840),
        "seen610+295948": (614, 140959),
        "seen703+119682": (703, 120531),
        "seen163+10550": (163, 4261),
        "seen203+255008": (404, 20256),
        DEPARTURE: (440, 27445),
    },
    "Kanon": {
        COMMON: (259, 4333),
        "seen236+228286": (286, 11352),
        "seen236+346060": (326, 43282),
        "seen401+340446": (404, 24214),
        "seen288+225194": (308, 71434),
        "seen288+385918": (308, 157332),
        "seen248+235764": (269, 52558),
        "seen412+300626": (414, 41345),
        "seen412+307348": (419, 5094),
        "seen424+100862": (424, 67116),
        "seen424+110620": (429, 4463),
    },
}

EVENTS = {
    "AIR": {
        "ramen-redial": (180, 210233), "haruko-story": (190, 346365),
        "alley": (203, 161509), "alley-rematch": (203, 162757),
        "straw-prank": (230, 220705), "lab-coat": (305, 20945),
        "kitchen": (233, 230320), "cards": (233, 253348),
        "wet-shirt": (233, 19001), "haruko-shirt": (233, 25513),
        "return-stego": (233, 34958), "keep-stego": (233, -34958),
        "tadpole": (233, 22811), "tadpole-after-fitting": (233, 39428),
        "ramen-lunch": (233, -102491), "dinner-instead": (233, 102491),
        "bedroom-cake": (233, 166184), "living-room-cake": (233, -166184),
        "solar-doll": (231, 49091), "alien-doll": (231, 49261),
        "teatime-doll": (231, 49435), "dishwater": (233, -230320),
        "bedding": (233, -253348), "ice-cream-silence": (193, 86677),
        "ice-cream-show": (193, -86677), "cupboard": (193, 113839),
        "rice-cooker": (193, 126658), "fridge": (193, 143166),
        "fight-again": (193, -212413), "defend-again": (193, -221607),
        "flee-again": (193, -227626), "classmate-call": (291, 36397),
        "dictionary": (317, 204362), "lunch-delivery": (503, 142053),
        "bread": (203, 45064), "sweets": (203, 60110), "jump-rope": (203, 75037),
        "bike": (213, 54820), "cart": (213, -54820),
        "pretend-pain": (183, 141745), "pass-pain": (183, -141745),
        "focus": (203, 107666), "strength": (213, -21663),
    },
    "Kanon": {
        "second-taiyaki": (80, 148371), "club-followup": (120, 121972),
        "makoto-breakfast": (186, 10787), "bathroom-door": (186, 54403),
        "petition": (228, 10079), "sayuri-past": (268, 4953),
        "snowball-fight": (420, 43285), "nayuki-lunch": (402, 63961),
        QUIET: (150, -120504), "jam-at-breakfast": (411, 99262),
        "landscape": (420, 147243), "portrait": (420, 157756),
        "unpacking-spill": (70, 48875), "alarm-battle": (80, 14842),
        "waiting-in-snow": (90, 86899), "ayu-unpacking": (100, 70820),
        "konnyaku-morning": (110, 1921), "smoke-retort": (120, 2150),
        "books-and-buns": (120, 181904), "hair-in-mirror": (130, 948),
        "ice-cream": (130, 108794), "second-parfait": (140, 154128),
        "beef-bowls": (150, 106422), "midnight-noodles": (160, 1196),
        "lunch-detour": (160, 176513), "bonsai": (170, 16410),
        "miso-retort": (150, 133810), "amano-chat": (206, 9073),
        "snow-chime": (246, 26967), "paper-wakeup": (190, 25205),
        "after-practice": (400, 33719), "ceiling": (198, 37896),
        "outside-council": (228, 47889), "mai-balance": (268, 53928),
        "training-embrace": (278, 39407), "sayuri-nickname": (288, 14992),
        "cake-recalled": (402, 109630), "nayuki-door": (403, 2793),
        "ayu-kitchen": (410, 91443), "second-knock": (412, 72108),
        "shiori-guides": (420, 26778),
    },
}
