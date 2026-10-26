"""Compact view of a balance-par report (stdin)."""
import json, sys
r = json.load(sys.stdin)
keys = sys.argv[1:] or ['games', 'clearRate', 'survival', 'lossBy', 'lostAtTop', 'castle', 'drawsPerGame', 'ancientDrawnGames', 'legend4DrawnGames', 'firstRound', 'ancientsPerTeamAtEnd', 'coinsAtRoundStart']
for k in keys:
    print(k, json.dumps(r[k], ensure_ascii=False))
