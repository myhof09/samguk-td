# AGENTS.md

Every agent (Codex, OpenCode, any other) follows the same rules as Claude. Before any work, read and follow:

1. `D:\ai-game\CLAUDE.md`
2. `CLAUDE.md` in this folder

They are the single source of rules; this file only points to them.

## Work split
- Claude: multi-file code changes, debugging, design decisions, VFX (pixelfx + sa-fx), reviewing others' output.
- Codex: all art, only through the art repo's style_batch.py (picks.json records). Never draw outside it.
- DeepSeek (tools/deepseek_gen.py): bulk text (dialogue, quest text, item descriptions, NPC gossip), translations, data/test-data drafts, small single-file scripts.
- Qwen (local, free, same script): simple repetitive jobs (formatting, lists, data filling, log summaries).

## Rules
1. Each agent writes only in its own area: art → art repo; code → game repo; DeepSeek/Qwen → drafts folder first, never straight into the game.
2. Claude spot-checks a sample of DeepSeek/Qwen output and integrates it; it doesn't rewrite it.
3. Never let two agents edit the same file at once.
4. Start a fresh agent session after each finished task; progress lives in HANDOFF.md.
5. Screenshots only when truly needed; keep reports short.
6. Secrets: API keys only in .env (gitignored); never print, paste or commit them.
7. Ask me before deploys, git push, deletes, global installs or anything touching secrets.
