"""Enemy sprites in the approved unit style: FLUX.2 klein multi-reference with the approved category reference
(art/ref/approved/src) as the style image. Reuses art/units/gen_units.py (same workflow).
    python gen_enemies.py list               -> ids
    python gen_enemies.py <id> ...           -> raw/<id>_k_NNNNN_.png (batch 4)
Ids: <faction>_<category>_<kind> (kind: s = soldier for normal / rare, a = armored for elite / legend), boss_<round>.
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "units"))
import gen_units as G  # noqa: E402

FACTIONS = {  # index = BALANCE.factions (황건적, 동탁군, 원소군, 남만, 오환)
    "yellow": ("Yellow Turban rebel", "ragged brown and beige peasant clothes, a bright yellow headband (yellow turban), straw sandals"),
    "dong": ("soldier of Dong Zhuo's army", "black and dark crimson clothes, a red head scarf, a brutal scowl"),
    "yuan": ("soldier of Yuan Shao's army", "olive green and gold-trimmed clothes, a gold-trimmed cap"),
    "nanman": ("Nanman jungle tribal warrior", "very dark skin with white tribal face paint, a tall headdress of bright red and teal feathers, a striped animal-hide loincloth, bone necklace and colorful bead ornaments, bare chest, barefoot"),
    "wuhuan": ("Wuhuan steppe nomad", "pale skin, a big round grey-white fur hat, a long grey and white fur coat, grey wolf-fur collar, light grey felt boots, cold northern steppe look"),
}
ARMOR = {
    "yellow": "a rusty iron helmet with a yellow headband, patched leather armor with yellow cloth",
    "dong": "a black iron helmet with a red plume, heavy black lamellar armor with crimson trim",
    "yuan": "a bronze helmet, heavy bronze-gold lamellar armor over olive green",
    "nanman": "a woven rattan armor with red and teal paint, a round rattan shield, a horned animal-skull helmet with a big red and teal feather crest, bone ornaments",
    "wuhuan": "a pointed iron helmet with white fur trim, grey iron scale armor over a white wolf-fur coat",
}
WEAPON = {
    "sword": "holding a curved saber",
    "spear": "holding a spear upright",
    "cavalry": "holding a lance",
    "bow": "holding a short bow",
    "strategist": {
        "yellow": "a Taoist sorcerer holding a paper talisman and a wooden staff",
        "dong": "a sinister advisor in a dark robe holding a black fan",
        "yuan": "an advisor in a long robe holding a bamboo scroll",
        "nanman": "a tribal shaman holding a skull staff",
        "wuhuan": "a steppe shaman holding a small drum",
    },
}
BOSSES = {  # boss rounds 10..60: one enemy general each (name shown above the HP bar)
    10: ("strategist", "Zhang Jiao, leader of the Yellow Turbans: an old Taoist sorcerer with a long grey beard, yellow robes and a tall yellow hat, holding a glowing staff"),
    20: ("sword", "Hua Xiong: a big brutal warrior in heavy black and crimson armor with a horned helmet, holding a huge broadsword"),
    30: ("sword", "Dong Zhuo: a huge fat tyrant in rich black and gold armor with a red cape and a black beard, holding a big sword"),
    40: ("spear", "Yuan Shao: a grand noble general with a big strong build, ornate gold-and-crimson armor with dragon engravings, a huge flowing crimson cape, a tall gold crested helmet, holding a large crimson war banner on a long spear"),
    50: ("cavalry", "Meng Huo, king of the Nanman: a tribal king with dark skin, a golden horned crown and a lion-skin cape, sitting on top of a huge grey war elephant that is much bigger than a horse, the elephant has long white tusks, a long trunk and big ears, a red saddle blanket"),
    60: ("cavalry", "Chu Ak, the final boss: a huge dark warlord with a massive build, black spiked armor with crimson trim, a long tattered crimson cape, a horned black helmet, glowing red eyes, a dark aura, standing in a big black iron war chariot with spiked wheels pulled by a black horse with red eyes, the strongest and most menacing enemy")
}
CATS = ["sword", "spear", "cavalry", "bow", "strategist"]

ENEMY = ("Image 1 shows a chibi pixel-art soldier. Draw a new character in exactly the same pixel art style: {style}. "
         "The new character is an ENEMY: {look}. Hostile, menacing expression. Weapon small enough to stay fully inside "
         "the image. Plain pure white background, single character, full body.")


def look(uid):
    if uid.startswith("boss_"):
        cat, desc = BOSSES[int(uid[5:])]
        return cat, "a big boss enemy commander, " + desc
    fac, cat, kind = uid.split("_")
    name, clothes = FACTIONS[fac]
    w = WEAPON[cat][fac] if cat == "strategist" else WEAPON[cat]
    body = ARMOR[fac] if kind == "a" else clothes
    who = f"an elite armored {name}" if kind == "a" else f"a {name}"
    return cat, f"{who}, {body}, {w}"


def ids():
    out = [f"{f}_{c}_{k}" for f in FACTIONS for c in CATS for k in ("s", "a")]
    return out + [f"boss_{r}" for r in BOSSES]


def main():
    if sys.argv[1:] == ["list"]:
        print(" ".join(ids()))
        return
    G.RAW = os.path.join(HERE, "raw")
    G.SOLDIER = ENEMY
    ride = G.RIDE
    for uid in sys.argv[1:]:
        # the elephant and the chariot are not horses: only keep image 1's framing
        G.RIDE = " The whole mount stays inside the image, same framing as image 1." if uid in ("boss_50", "boss_60") else ride
        cat, l = look(uid)
        G.U = {uid: {"cat": cat, "look": l}}
        G.run(G.klein(uid), uid)


if __name__ == "__main__":
    main()
