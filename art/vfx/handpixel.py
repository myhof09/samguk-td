"""Hand-placed pixel projectiles: the ONE allowed exception to "no code-drawn art" (the AI renders of a 16 px
arrow and a 12 px crossbow bolt turn to mush when downscaled; see docs/art.md). Pointing right, unit-sprite
palette (dark brown outline, warm wood, steel head).
    python handpixel.py  ->  hand/proj_arrow.png (16 x 5), hand/proj_bolt.png (12 x 4), hand/proj_cannon.png (8 x 8)
"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PAL = {
    ".": None,
    "o": (42, 30, 22),  # outline / nock
    "S": (214, 172, 110),  # shaft (pale wood)
    "s": (168, 122, 70),  # shaft shade
    "H": (214, 222, 228),  # steel head
    "h": (150, 160, 170),  # steel shade
    "W": (238, 234, 222),  # feather
    "w": (190, 182, 166),  # feather shade
    "R": (178, 52, 44),  # red feather tip (reads as fletching at 1x)
    "V": (196, 168, 104),  # bolt vanes (leather)
    "v": (150, 124, 72),
    "K": (34, 34, 38),  # iron cannonball (이순신's 천자총통)
    "k": (64, 66, 72),
    "L": (128, 132, 140),  # highlight
}
ARROW = [  # dark outline along the shaft (like the units) so it reads on any ground
    "RWWo........oo..",
    "oWWWooooooooHHo.",
    "oSSSSSSSSSSSHHHo",
    "owwwooooooooHho.",
    "Rwwo........oo..",
]
BOLT = [
    "VVvooooooooo",
    "oSSSSSSSSHHo",
    "ossssssssHHh",
    "VVvoooooooo.",
]

CANNON = [  # round iron ball, dark with one small highlight top-left (light from the top-left like the units)
    "..oooo..",
    ".oKLkKo.",
    "oKLLkKKo",
    "oKkkKKKo",
    "oKKKKKKo",
    "oKKKKKKo",
    ".oKKKKo.",
    "..oooo..",
]


def draw(rows):
    im = Image.new("RGBA", (len(rows[0]), len(rows)), (0, 0, 0, 0))
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if PAL[c]:
                im.putpixel((x, y), PAL[c] + (255,))
    return im


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "hand"), exist_ok=True)
    draw(ARROW).save(os.path.join(HERE, "hand", "proj_arrow.png"))
    draw(BOLT).save(os.path.join(HERE, "hand", "proj_bolt.png"))
    draw(CANNON).save(os.path.join(HERE, "hand", "proj_cannon.png"))
    print("ok")
