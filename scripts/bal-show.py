"""Compact view of a balance-par report (stdin)."""
import json, sys
r = json.load(sys.stdin)
keys = sys.argv[1:] or ['games', 'clearRate', 'survival', 'lossBy', 'lostAtTop', 'castle', 'drawsPerGame', 'ancientDrawnGames', 'legend4DrawnGames', 'firstRound', 'ancientsPerTeamAtEnd', 'coinsAtRoundStart']
for k in keys:
    if k == 'curve10':
        print('alive after', ' '.join(f"R{x}:{r['curve'][str(x)]}" for x in (10, 20, 30, 40, 50, 60)), '(target 60/36/22/13/8/5)')
    elif k in r:
        print(k, json.dumps(r[k], ensure_ascii=False))
if 'lostPerRound' in keys or not sys.argv[1:]:
    # games lost in each round (% of all games), R4-R30, and the share of survivors lost (hazard)
    rows = []
    for x in range(4, 61):
        v = r['rounds'].get(str(x))
        if not v: break
        lost = float(v.split('lost ')[1])
        alive = r['curve'][str(x - 1)] if x > 1 else 100
        rows.append(f"{x}:{lost:g}({100 * lost / alive:.0f})" if alive else f"{x}:-")
    print('lost%(hazard%)', ' '.join(rows))
