"""The 2-player map, version 2: the user's GPT image art/ref/gpt-map/map2p_v2_empty.png (made by the user, OK to use),
drawn for this layout (7x5 cell grids on the plazas, two stone strips beside the corridor, wooden barracks bars, the
castle at the corridor's end, bridges at the spawn lanes). The same fitting as build_gpt2p.py (v1, kept in _v1/):
but with ONE uniform scale + offset (each drawn cell, ~59.7 px, onto a 48 px game cell; the art is not warped, nothing
is repainted); the castle cut out (BiRefNet) as its own sprite. No banner fix (v2's banners have no "$" symbol).
    python build_gpt2p_v2.py      (ComfyUI running)
Writes art/map/gpt2p.webp, gpt2p_castle.{webp,json}, _gpt2p_debug.png (the game geometry over the art).
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_gpt2p as v1  # noqa: E402

v1.SRC = v1.os.path.join(v1.ROOT, "art", "ref", "gpt-map", "map2p_v2_empty.png")
# ONE uniform scale and offset (no warp: roads, river and plazas keep their shapes), least squares over the drawn cell
# lines (plaza A x 269..686, B 988..1404, rows 223..520) and the strips (749..804 / 869..924, rows down to 699):
# game = 0.80370 * art + (-72.39, -34.31); residuals: plaza cells within 1.1 px, strip edges within 2.2 px
S, OX, OY = 0.803696, -72.392, -34.310
v1.X_PIECES = [(0, 1200, [(0, -OX / S), (1200, (1200 - OX) / S)])]
v1.Y_KNOTS = [(0, -OY / S), (720, (720 - OY) / S)]
v1.SIDE_DY = 0
v1.CASTLE = (380, 528, 820, 720)
v1.banners = lambda a: a  # nothing to fix

if __name__ == "__main__":
    v1.main()
