#!/bin/bash
# Balance pass helper: set the HP curve from "round:multiplier" points, run N games, show the survival curve.
# Boss rounds spawn only the boss, so a point on a boss round (10, 20, ..., 60) sets that boss alone.
#   bash scripts/bal-curve.sh "1:1 5:1 6:3 10:1.5 ..." [games=200] [bot=smart]
cd "$(dirname "$0")/.."
PY=/d/ai-game/_tools/ComfyUI/ComfyUI_windows_portable/python_embeded/python.exe
pts=""
for p in $1; do pts+="[${p%%:*}, ${p##*:}], "; done
$PY scripts/balance-set.py "enemies.hpCurve=[${pts%, }]" > /dev/null
npx tsx scripts/balance-par.ts --games "${2:-200}" --bot "${3:-smart}" 2>/dev/null | PYTHONIOENCODING=utf-8 $PY scripts/bal-show.py clearRate avgRound curve10 hazard bossKillRate lostPerRound
