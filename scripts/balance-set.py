"""Set numbers in config/balance.ts by path (balance pass helper; the file keeps its comments and layout).
    python balance-set.py 'team.startCoins=10' 'enemies.killCoins.normal=0' 'draw.tierWeights=[50, 30, 10, 8, 1.5, 0.5]'
A path is a chain of keys inside BALANCE (or SKILLS for BALANCE.skills); the value replaces the text after `key:`
up to the end of that value (number, [array] or {object}) on the line where the key is found inside its parent.
"""
import re, sys

P = 'D:/ai-game/samguk-td/config/balance.ts'
s = open(P, encoding='utf-8').read()


def block_end(text, i):
    """index after the value starting at i (number, array, object)."""
    if text[i] in '[{':
        depth, j = 0, i
        while True:
            if text[j] in '[{':
                depth += 1
            elif text[j] in ']}':
                depth -= 1
                if depth == 0:
                    return j + 1
            j += 1
    m = re.match(r"[-+0-9._e]+", text[i:])
    return i + m.end()


for arg in sys.argv[1:]:
    path, val = arg.split('=', 1)
    keys = path.split('.')
    pos = s.index('export const BALANCE = {')
    end = block_end(s, s.index('{', pos))
    for k in keys:
        m = re.compile(r'(?<![\w.])' + re.escape(k) + r'\s*:\s*').search(s, pos, end)
        assert m, (arg, k)
        vstart = m.end()
        vend = block_end(s, vstart)
        pos, end = vstart, vend
    s = s[:pos] + val + s[end:]
    print('set', path, '=', val)
open(P, 'w', encoding='utf-8').write(s)
