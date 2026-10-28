# Art tools: which tool for which art

The project's rule for every art request (set by the user on 2026-10-29). Follow it unless the user says otherwise
for a specific request.

| Art | Tool |
|---|---|
| Map backgrounds, buildings, castle | A GPT image made by the user (the user supplies the file). Roads and paths are drawn in code from the game geometry. |
| Portraits, illustrations | A GPT image made by the user, or Qwen-Image / Qwen-Image-Edit once its test has passed. |
| In-field general sprites | The user's concept art → FLUX.2 klein with our soldier sprites as style references → pixel post-process (nearest-neighbor downscale, palette, outline, BiRefNet cutout). |
| Enemy sprites | Our existing enemy sprites as references → FLUX.2 klein. |
| Event art with no people (ink-wash objects, landscapes) | FLUX. |
| Attack / skill motion | Wan 2.2 image-to-video → automatic cleanup (palette lock, feet alignment, face and torso from the original sprite, stray pixels removed). |
| Idle / breathing motion | Frames generated in code. |
| Effects | Code particles + CC0 effect packs. |
| Music | OpenGameArt / Incompetech (CC0 / CC-BY) + ACE-Step candidates; the user picks. |

## Always

- Other people's or other games' art: words only, never as image input. The user's own art may be image input.
- Never use a model whose license excludes South Korea (e.g. the Hunyuan family).
- Record every model and asset license in `docs/credits.md`.
