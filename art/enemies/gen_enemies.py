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

FACTIONS = {  # index = BALANCE.factions (황건적, 동탁군, 원소군, 남만, 오환, 몽고군)
    "yellow": ("Yellow Turban rebel", "ragged brown and beige peasant clothes, a bright yellow headband (yellow turban), straw sandals"),
    "dong": ("soldier of Dong Zhuo's army", "black and dark crimson clothes, a red head scarf, a brutal scowl"),
    "yuan": ("soldier of Yuan Shao's army", "olive green and gold-trimmed clothes, a gold-trimmed cap"),
    "nanman": ("Nanman jungle tribal warrior", "very dark skin with white tribal face paint, a tall headdress of bright red and teal feathers, a striped animal-hide loincloth, bone necklace and colorful bead ornaments, bare chest, barefoot"),
    "wuhuan": ("Wuhuan steppe nomad", "pale skin, a big round grey-white fur hat, a long grey and white fur coat, grey wolf-fur collar, light grey felt boots, cold northern steppe look"),
    "mongol": ("Mongol horse warrior", "a deep blue-grey deel coat with gold trim and a gold sash, a pointed helmet with a brown fur brim, leather boots, a composite bow case at the hip"),
}
ARMOR = {
    "yellow": "a rusty iron helmet with a yellow headband, patched leather armor with yellow cloth",
    "dong": "a black iron helmet with a red plume, heavy black lamellar armor with crimson trim",
    "yuan": "a bronze helmet, heavy bronze-gold lamellar armor over olive green",
    "nanman": "a woven rattan armor with red and teal paint, a round rattan shield, a horned animal-skull helmet with a big red and teal feather crest, bone ornaments",
    "wuhuan": "a pointed iron helmet with white fur trim, grey iron scale armor over a white wolf-fur coat",
    "mongol": "a tall pointed iron helmet with a brown fur brim and a red tassel, dark blue-grey lamellar armor with gold trim over a deel coat",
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
        "mongol": "a Mongol shaman in a blue-grey deel with a fur hat, holding a small drum and a horse-hair staff",
    },
}
BOSSES = {  # boss rounds 10..60: one enemy general each (name shown above the HP bar)
    10: ("strategist", "Zhang Jiao, leader of the Yellow Turbans: an old Taoist sorcerer with a long grey beard, yellow robes and a tall yellow hat, holding a glowing staff"),
    20: ("sword", "Hua Xiong: a big brutal warrior in heavy black and crimson armor with a horned helmet, holding a huge broadsword"),
    30: ("sword", "Dong Zhuo: a huge fat tyrant in rich black and gold armor with a red cape and a black beard, holding a big sword"),
    40: ("spear", "Yuan Shao: a grand noble general with a big strong build, ornate gold-and-crimson armor with dragon engravings, a huge flowing crimson cape, a tall gold crested helmet, holding a large crimson war banner on a long spear"),
    50: ("cavalry", "Meng Huo, king of the Nanman: a tribal king with dark skin, a golden horned crown and a lion-skin cape, sitting on top of a huge grey war elephant that is much bigger than a horse, the elephant has long white tusks, a long trunk and big ears, a red saddle blanket"),
    60: ("cavalry", "Chu Ak, the final boss: a huge dark warlord with a massive build, black spiked armor with crimson trim, a long tattered crimson cape, a horned black helmet, glowing red eyes, a dark aura, standing in a big black iron war chariot with spiked wheels pulled by a black horse with red eyes, the strongest and most menacing enemy"),
    70: ("cavalry", "Genghis Khan: a fierce stern middle-aged Mongol ruler with an intense glare, a thin long drooping black mustache and a long narrow black goatee, black braids with gold rings beside his face, a big round grey-brown fox-fur hat with a red horse-hair plume on top (no horns), a massive fur mantle over his shoulders with a thick fur collar, ornate leather lamellar armor with a bronze-gold chest plate and a round gold medallion, iron scale armor below, a quiver of arrows on his back, raising a curved saber high, riding a large brown steppe war horse with gold-decorated tack"),  # pick: SEED=7201
}
CATS = ["sword", "spear", "cavalry", "bow", "strategist"]

ENEMY = ("Image 1 shows a chibi pixel-art soldier. Draw a new character in exactly the same pixel art style: {style}. "
         "The new character is an ENEMY: {look}. Hostile, menacing expression. Weapon small enough to stay fully inside "
         "the image. Plain pure white background, single character, full body.")

# 몽고군: a second style image from our own enemy set (never an outside image)
STYLE_REF = {"soldier": "wuhuan_cavalry_s_k_00006_.png", "boss": "boss_60_k_00009_.png"}
ENEMY_REF = ("Image 1 is the style reference: a chibi pixel-art soldier. Image 2 is another enemy from the same game, a "
             "second style reference for outline, shading, pixel size, proportions and framing only: do not copy its "
             "identity, clothes or colors. Draw a new character in exactly this pixel art style: {style}. The new "
             "character is an ENEMY: {look}. Hostile, menacing expression. Weapon small enough to stay fully inside the "
             "image. Plain pure white background, single character, full body, nothing cropped.")


def mounted(uid):
    """몽고군 soldiers on horseback (all but the shaman); 징기스칸 too."""
    return uid == "boss_70" or (uid.startswith("mongol_") and "_strategist_" not in uid)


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
    # 몽고군 (rounds 61-70): image 2 = one of OUR OWN finished enemy renders (오환 rider / 추악) for the style only
    G.GENERAL_WORDS = ENEMY_REF
    extra = os.environ.get("LOOK", "")
    for uid in sys.argv[1:]:
        # the elephant and the chariot are not horses: only keep image 1's framing
        G.RIDE = " The whole mount stays inside the image, same framing as image 1." if uid in ("boss_50", "boss_60") else ride
        cat, l = look(uid)
        if extra:
            l = extra
        # 몽고군 ride: sword, spear and bow on horseback too (the cavalry reference and the ride line); the shaman walks
        u = {"cat": "cavalry" if mounted(uid) else cat, "look": l + (", riding a small sturdy steppe horse" if mounted(uid) and cat != "cavalry" else "")}
        if uid.startswith("mongol_") or uid == "boss_70":
            u["styleref"] = STYLE_REF["boss" if uid.startswith("boss_") else "soldier"]
        G.U = {uid: u}
        G.run(G.klein(uid), uid)


if __name__ == "__main__":
    main()
