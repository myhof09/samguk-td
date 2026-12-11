# Credits and licenses (art tools)

Models in the shared ComfyUI (`D:\ai-game\_tools\ComfyUI`), not in this repo. Licenses checked on the official
Hugging Face / GitHub pages; all allow commercial use of the generated images (the OpenRAIL licenses add use
restrictions, e.g. no illegal or harmful use; they do not claim the outputs).

| What | Source | License | Size |
|---|---|---|---|
| SDXL base 1.0 (`sd_xl_base_1.0.safetensors`) | huggingface.co/stabilityai/stable-diffusion-xl-base-1.0 | CreativeML Open RAIL++-M | 6.9 GB |
| Pixel Art XL LoRA (`pixel-art-xl.safetensors`) by nerijs | huggingface.co/nerijs/pixel-art-xl | CreativeML Open RAIL-M | 171 MB |
| Animagine XL 4.0 Opt (`animagine-xl-4.0-opt.safetensors`) by Cagliostro Research Lab | huggingface.co/cagliostrolab/animagine-xl-4.0 | CreativeML Open RAIL++-M, unmodified (model card: commercial use permitted; the licensor claims no rights in outputs) | 6.9 GB |
| FLUX.2 [klein] 4B, fp8 (`flux-2-klein-4b-fp8.safetensors`) by Black Forest Labs | huggingface.co/black-forest-labs/FLUX.2-klein-4b-fp8 | Apache-2.0 (open weights for commercial use; the 9B variants are non-commercial and NOT used) | 4.1 GB |
| Qwen3-4B text encoder + FLUX.2 VAE for klein (`qwen_3_4b.safetensors`, `flux2-vae.safetensors`), ComfyUI repack | huggingface.co/Comfy-Org/Flux-2-Klein-4B | Apache-2.0 | 8.0 GB + 336 MB |
| BiRefNet background removal (`birefnet.safetensors`), ComfyUI repack of ZhengPeng7/BiRefNet | huggingface.co/Comfy-Org/BiRefNet (original: huggingface.co/ZhengPeng7/BiRefNet) | MIT | 444 MB |
| ControlNet OpenPose SDXL 1.0 by xinsir | huggingface.co/xinsir/controlnet-openpose-sdxl-1.0 | Apache-2.0 | 2.5 GB |
| comfyui_controlnet_aux (OpenPose preprocessor nodes) by Fannovel16 | github.com/Fannovel16/comfyui_controlnet_aux | Apache-2.0 | code |
| Wan 2.2 TI2V-5B (image → short video, `wan2.2_ti2v_5B_fp16.safetensors`) by Wan-AI (Alibaba), ComfyUI repack; test only (`art/anim/`), nothing in the game | huggingface.co/Comfy-Org/Wan-2.2 (original: huggingface.co/Wan-AI/Wan2.2-TI2V-5B; code: github.com/Wan-Video/Wan2.2) | Apache-2.0 (weights and code; the model card claims no rights over generated content) | 10.0 GB |
| TRELLIS image-large (image → 3D mesh) by Microsoft, own venv at `D:\ai-game\_tools\TRELLIS` (mesh only; `gen_one.py`, `render8.py` for 8-direction test renders); test only, nothing in the game | huggingface.co/JeffreyXiang/TRELLIS-image-large (code: github.com/microsoft/TRELLIS) | MIT (weights and code) | 3.1 GB |
| Blender 5.2.2 LTS (rig, walk cycle, 8-direction renders: `D:\ai-game\_tools\TRELLIS\bl_walk.py`); test only | blender.org, installed by the user at `D:\blender` | GPL-3.0 (the tool; renders and files made with it belong to us) | tool |
| DINOv2 ViT-L/14 with registers (TRELLIS's image encoder, fetched by torch.hub) by Meta | github.com/facebookresearch/dinov2 | Apache-2.0 | 1.2 GB |
| Wan 2.2 VAE + UMT5-XXL text encoder fp8 (`wan2.2_vae.safetensors`, `umt5_xxl_fp8_e4m3fn_scaled.safetensors`), same repack | huggingface.co/Comfy-Org/Wan-2.2 (UMT5 original: huggingface.co/google/umt5-xxl, Apache-2.0) | Apache-2.0 | 1.4 GB + 6.7 GB |
| Qwen-Image 2512, fp8 (`qwen_image_2512_fp8_e4m3fn.safetensors`) by Qwen (Alibaba), ComfyUI repack; test only (`art/portraits/qwen_test.py`), nothing in the game | huggingface.co/Comfy-Org/Qwen-Image_ComfyUI (original: huggingface.co/Qwen/Qwen-Image-2512) | Apache-2.0 | 20.4 GB |
| Qwen-Image-Edit 2511, fp8 mixed (`qwen_image_edit_2511_fp8mixed.safetensors`), ComfyUI repack; the global edition's English logo (`art/ref/gpt-ui/logo_en.png`, from the user's own Korean logo: only the words changed; `art/ui/logo_en.py`, cut out with BiRefNet), otherwise test only | huggingface.co/Comfy-Org/Qwen-Image-Edit_ComfyUI (original: huggingface.co/Qwen/Qwen-Image-Edit-2511) | Apache-2.0 | 20.5 GB |
| ChatGPT/Codex built-in image generation (model not exposed): the 증강 개인 lobby mode icon `src/assets/ui/gpt/mode_aug.webp` (2026-12-07; our own mode icons `mode_solo/hex/vs/co2/co4` as the style references; magenta key, 72x72; prompt in drafts/modeicon/log.json) | the user's ChatGPT login via Codex | OpenAI output terms (the user owns the outputs) | 4 KB |
| Qwen-Image-Edit 2511 Lightning 4-step LoRA (`Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors`) by lightx2v; 2026-12-08 증강 개인 archer illustration test only (`art/ref/comfy-test/`, Qwen-Image-Edit 2511 above; inputs our own pixel portraits + our own GPT sheet `art/ref/aug-portraits-gpt-v2.png`), nothing in the game | huggingface.co/lightx2v/Qwen-Image-Edit-2511-Lightning | Apache-2.0 (model page tag, checked 2026-12-08) | 0.85 GB |
| GPT image (user-directed, Codex image tool; ChatGPT/Codex built-in image generation, model not exposed): the 20 증강 개인 archer illustrations (2026-12-08; wiring into the game CANCELLED by the user the same day: nothing of it is in the game; `art/aug-portraits/build.py`, sheets + prompts in `art/aug-portraits/sheets/`; the pixel portraits they replace: `art/ref/pixel-portraits-backup/`, unchanged in the game). Inputs: costume reference = our own pixel portraits; style reference = our own sheet `art/ref/aug-portraits-gpt-v3.png` (ref_v3) only for every later batch. Earlier sheets: `aug-portraits-gpt-v1.png` used another game's portrait art (ref_style.png) as a style-only input at the user's request - never used, never used again; `-v2.png` our pixel portraits only; `-v3.png` (the 5 panels 황충 / 손상향 / 사이카 마고이치 / 이순신 / 오다 노부나가 in the final set) = v2 revised with v2 + our pixel portraits + that same ref_style.png as a shading-depth-only input | the user's ChatGPT login via Codex | OpenAI output terms (the user owns the outputs) | - (not shipped) |
| GPT image (user-directed, Codex image tool; ChatGPT/Codex built-in image generation, model not exposed): the 10 증강 개인 Western archers (2026-12-08) - their pixel characters `art/aug-portraits/sheets/west_pix1-2.png` (style input: our own pixel characters `art/generals_src`; costume input: our own illustration sheets `west_w1-3.png`, themselves made with our own `art/ref/aug-portraits-gpt-v3.png` as the only style input; no other game's art), cut with a chroma key + our own `art/units/build_gpt_sprites.py` rules into the field sprites `art/sprites/generals/<id>.png` (`art/aug-portraits/build_west_sprites.py`; no Pixel Snapper) and the portraits `src/assets/portraits/<id>.webp` (`build_west_portraits.py`: the anime face detector above, `art/portraits/build_portraits.py` framing); prompts in `art/aug-portraits/sheets/prompt_*.txt` | the user's ChatGPT login via Codex | OpenAI output terms (the user owns the outputs) | 10 sprites + 10 portraits |
| GPT image (the user's own ChatGPT images): the 30 증강 개인 archer shooting animations (2026-12-09; `art/ref/shoot-grids/shoot1-8.png`, 8 frames each, shoot8 6), cut / keyed / put on one baseline with **sprite-gen 4.3.0** `slice-sheet` (Apache-2.0), scaled / feet-aligned / palette-locked to each field sprite by our own `art/units/build_shoot.py`, checked with Sprite Aligner `heads` (ours) -> `art/sprites/shoot/<id>.png + .json` | the user's ChatGPT login | OpenAI output terms (the user owns the outputs) | 30 atlases, 4.1 MB |
| GPT image (user-directed, Codex image tool; ChatGPT/Codex built-in image generation, model not exposed): the 일기토 arena floor `art/duel/duel_floor.webp` (2026-12-10; candidate A of 3, 864x672 WebP from `duel_floor_raw.png`; style reference = our own map art only, a crop of `art/map/gptvs.webp` = `art/duel/style_ref.png`; prompt / date / log in `art/duel/gen_duel_floor.py`, `duel_floor_log.json`) | the user's ChatGPT login via Codex | OpenAI output terms (the user owns the outputs) | 134 KB |
| Qwen2.5-VL 7B text encoder fp8 + Qwen-Image VAE (`qwen_2.5_vl_7b_fp8_scaled.safetensors`, `qwen_image_vae.safetensors`), same repack | huggingface.co/Comfy-Org/Qwen-Image_ComfyUI (original: huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct, Apache-2.0) | Apache-2.0 | 9.4 GB + 0.25 GB |
| Anime face detector `face_detect_v1.4_n` (YOLOv8, ONNX) by deepghs; finds the faces for the portrait crops (`art/portraits/detect_faces.py`), in `D:/ai-game/_tools/anime-face` with its own Python venv | huggingface.co/deepghs/anime_face_detection | MIT (model card) | 12 MB |
| FLUX.1 schnell / dev (GGUF Q4_K_S), already installed | black-forest-labs | schnell: Apache-2.0; dev: FLUX.1 [dev] Non-Commercial License (not re-checked in this test: read its terms on outputs before shipping dev-made art) | 6.8 GB each |
| FLUX.1-Turbo-Alpha LoRA (`FLUX.1-Turbo-Alpha.safetensors`) by Alimama Creative, already installed | huggingface.co/alimama-creative/FLUX.1-Turbo-Alpha | FLUX.1 [dev] Non-Commercial License (a LoRA for FLUX.1 dev): experiments only, never in a shipped asset (D:\ai-game\_tools\TOOLS.md) | 0.66 GB |
| RealESRGAN x4plus (`RealESRGAN_x4plus.pth`) by Xintao Wang et al., already installed (upscale_models) | github.com/xinntao/Real-ESRGAN | BSD-3-Clause | 64 MB |

**NoobAI-XL** (Laxhar, v-pred 1.0 and eps 1.1): **not used** (decision; not downloaded).
samguk-td is meant to stay a free, non-commercial web game (no ads, donations, paid items, sponsorships or sales).
The model card (same text for v-pred 1.0 and eps 1.1, huggingface.co/Laxhar/noobai-XL-Vpred-1.0 and
huggingface.co/Laxhar/noobai-XL-1.1) adds these terms to the Fair AI Public License 1.0-SD; original wording:

> ## II. Commercial Prohibition
>
> We prohibit any form of commercialization, including but not limited to monetization or commercial use of the model, derivative models, or model-generated products.

> ## III. Open Source Community
>
> To foster a thriving open-source community,users MUST comply with the following requirements:
>
> - Open source derivative models, merged models, LoRAs, and products based on the above models.
> - Share work details such as synthesis formulas, prompts, and workflows.
> - Follow the fair-ai-public-license to ensure derivative works remain open source.

Section II alone would allow a free game, but section III would require open-sourcing a product based on the model
and publishing its prompts and workflows. That does not fit this private project, so NoobAI-XL is not used.

## Sound effects (CC0)

All game SFX are built by `art/audio/build_sfx.py` from the CC0 files below (trimmed, layered, pitched, normalised)
into one sprite, `src/assets/audio/sfx.ogg` (Opus) / `sfx.mp3`. Downloaded only from the official pages; the raw
packs stay local (`art/audio/kenney/`, `art/audio/oga/`, gitignored). CC0 = public domain dedication
(creativecommons.org/publicdomain/zero/1.0): no attribution required; credited here anyway.

| Source (official page) | Author | License | Used for (sprite names) |
|---|---|---|---|
| kenney.nl/assets/impact-sounds | Kenney | CC0 | impactPunch / Soft / Plank / Wood / Metal / Plate: atk_spear, atk_cavalry, atk_xbow, hit_arrow, sk_guanyu, sk_lubu, sk_sunce, sk_machao, sk_rare_*, sk_xiahoudun, castle_hit |
| kenney.nl/assets/interface-sounds | Kenney | CC0 | pluck_001/002 (atk_bow, sk_rare_bow), confirmation_002 (merge), error_004 (warn: 출진 준비 countdown) |
| kenney.nl/assets/rpg-audio | Kenney | CC0 | metalClick (atk_xbow) |
| kenney.nl/assets/casino-audio | Kenney | CC0 | cards-pack-take-out-1, card-slide-3 (draw) |
| kenney.nl/assets/music-jingles | Kenney | CC0 | jingles_PIZZI04 (tierup), jingles_HIT11 (tierup_ancient), jingles_SAX07 (defeat) |
| kenney.nl/assets/ui-audio | Kenney | CC0 | click1 (click) |
| opengameart.org/content/20-sword-sound-effects-attacks-and-clashes | StarNinjas | CC0 | sword.1/3/5/7 (atk_sword_a/b, sk_guanyu, sk_lubu), sword_clash.4 (sk_zhangliao) |
| opengameart.org/content/air-whoosh | pyranostudios | CC0 | whoosh2 (atk_spear, sk_guanyu, sk_zhangliao, sk_zhaoyun, sk_rare_spear) |
| opengameart.org/content/fantasy-weapons-and-apparel-sfx-library | vehicle | CC0 | arrow-feathers-01 (atk_bow) |
| opengameart.org/content/horse-trotting | ezduzziteh | CC0 | Trot (atk_cavalry, sk_lubu_charge, sk_machao, sk_rare_cavalry) |
| opengameart.org/content/horde-war-drums-loop | William Hector | CC0 | one hit / bar (round, sk_caocao) |
| opengameart.org/content/80-cc0-rpg-sfx | rubberduck | CC0 | spell_01/02, spell_fire_06, blade_01-03, creature_roar_02/03, creature_misc_05, item_gem_01, item_coins_01 |
| opengameart.org/content/100-cc0-sfx | rubberduck | CC0 | gong_01/02 (boss, boss_final, sk_caocao, tierup_ancient) |
| opengameart.org/content/25-cc0-bang-firework-sfx | rubberduck | CC0 | cannon_03, bang_02, shot_01 (sk_lubu_charge, sk_zhouyu, sk_sunce) |
| opengameart.org/content/freeze-spell-0 | artisticdude | CC0 | freeze (sk_zhugeliang) |
| opengameart.org/content/rain-long-thunder | wuxiascrub | CC0 | rain-thunder (sk_zhugeliang, boss_final) |
| opengameart.org/content/earthquake-and-open-sesame | mieki256 | CC0 | shake (sk_zhangfei) |
| opengameart.org/content/catching-fire | themightyglider | CC0 | flame (sk_zhouyu) |
| opengameart.org/content/fire-crackling | Antum Deluge | CC0 | fire-1 (sk_zhouyu, sk_luxun) |
| opengameart.org/content/classic-fanfare-lick | fvcalderan | CC0 | fanfare_3 (victory) |

One SFX is not from a pack: `duel` (the 일기토 banner's war drums, 2026-11-17) is our own output of ACE-Step 1.5 (MIT,
generated locally; prompt `duel_sting` in `art/audio/gen_music.py`, seed 101, its first 3.4 s), no attribution needed.
The Kenney CC0 HIT jingles were the other candidate (all under 1.2 s with one hit).

**증강 개인 SFX (2026-12-07)**: `art/audio/build_aug_sfx.py` builds a second sprite, `src/assets/audio/augsfx.ogg` / `.mp3` /
`.json` (loaded only when an 증강 개인 game starts), from the same CC0 packs (already listed above: nothing new downloaded)
plus tones and noise sweeps made with numpy (our own output, no license); 2026-12-08: shot accents `sa_20`-`sa_29` for the 10 Western archers from the same packs. Extra files used beyond the rows above:

| Source (official page) | Author | License | Used for (augsfx names) |
|---|---|---|---|
| kenney.nl/assets/impact-sounds | Kenney | CC0 | impactMetal / Plate / Tin / Wood / Soft / Punch / Glass / Generic: shot accents `sa_*`, hits `h_*`, crits `c_*`, kill, railgun_crack, meteor_hit, explosion |
| kenney.nl/assets/interface-sounds | Kenney | CC0 | pluck_001/002, tick_001/002, confirmation_002/004 (shot base `shot_a/b`, `sa_*`, pick, orbs) |
| kenney.nl/assets/casino-audio | Kenney | CC0 | cards-pack-take-out-1, card-fan-1, card-place-2, card-shuffle, card-slide-5 (offer, pick, reroll) |
| kenney.nl/assets/music-jingles | Kenney | CC0 | jingles_PIZZI04 (combo) |
| kenney.nl/assets/rpg-audio | Kenney | CC0 | metalClick (`sa_9`, `sa_21`); metalLatch + metalClick with impact-sounds impactMetal_light_002 (`trap_snap`, 팔진도's snap, 2026-12-11) |
| opengameart.org/content/80-cc0-rpg-sfx | rubberduck | CC0 | spell_01/02, spell_fire_*, blade_01, wood_*, stones_*, item_gem_*, item_misc_02, creature_* (accents, hits, dragon, phoenix, beam, prism, syn) |
| opengameart.org/content/100-cc0-sfx | rubberduck | CC0 | bell_01-03, gong_01/02, explosion, hit_02, spring_03 (accents, crits, combo, syn, meteor_hit, explosion) |
| opengameart.org/content/25-cc0-bang-firework-sfx | rubberduck | CC0 | bang_02/03/05/07, shot_01/02, cannon_04 (gun-family accents / hits / crits, lightning, railgun_crack) |
| opengameart.org/content/air-whoosh | pyranostudios | CC0 | whoosh2 (shot base, accents, tornado) |
| opengameart.org/content/rain-long-thunder | wuxiascrub | CC0 | rain-thunder (lightning) |
| opengameart.org/content/earthquake-and-open-sesame | mieki256 | CC0 | shake (quake) |

**증강 개인 bow shots (2026-12-11)**: six sound effects the user downloaded from Pixabay, cut to the shot, faded and
loudness-matched by `art/audio/build_aug_sfx.py` (BOW) into the same `augsfx` sprite (`bow_<general index>_<k>`); each is
the shot of one general only. **Pixabay Content License** (pixabay.com/service/license-summary): free for commercial use,
no attribution required (credited here anyway), no standalone redistribution - the raw files stay local in
`art/audio/pixabay/` (gitignored) and ship only mixed into the game's sprite. Pages by the Pixabay sound ID in the file
name (author = the file name's uploader; the pages were not re-opened here: Pixabay refuses automated requests):

| Pixabay page | Author | Used for |
|---|---|---|
| pixabay.com/sound-effects/burning-arrow-05-85092/ | freesound_community | 주유 (`bow_16_0`) |
| pixabay.com/sound-effects/kinetic-tension-release-a-procedural-arrow-launch-563450/ | joe_bou_khalil | 아라시 (`bow_28_0`) |
| pixabay.com/sound-effects/arrow-swish-03-306040/ | djartmusic | 하후연 (`bow_1_0`) |
| pixabay.com/sound-effects/wind-swoosh-short-289744/ | freesoundeffects | 아탈란테 (`bow_26_0`) |
| pixabay.com/sound-effects/arrow-408434/ | freesound_gamestudio | 이성계 (`bow_15_0`) |
| pixabay.com/sound-effects/arrows-fly-by-101468/ | freesound_community | 로빈 후드 (`bow_20_0`-`2`: 3 passes of the file) |

### 제천대성 (rounds 81-90) credit lines

The authors' own wording, as their pages ask:

- Music: Imperial China Cinematic by Shane Ivers - https://www.silvermansound.com (CC BY 4.0)
- "Big Mojo", "Tabuk", "Killers", "Magistar" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License, http://creativecommons.org/licenses/by/4.0/
- "Fantasy Choir 2" by cesisco (opengameart.org), CC0 (attribution optional)
- 제천대성 I-III and 齊天大聖 I-II / 제천대성 손오공 (wk_ace4-6, wb_ace1 / 4 / 5): generated locally with ACE-Step 1.5 (MIT;
  our own output, no attribution needed; prompts in `art/audio/gen_music.py`)

### 산해경 (rounds 91-99) / 치우천왕 (100) credit lines

- "Eastminster", "Asian Drums", "Corruption", "Final Count", "Halls of the Undead", "Long Road Ahead" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License, http://creativecommons.org/licenses/by/4.0/
- 산해경 I-III and 치우천왕 I-II / 蚩尤 I-II (sh_ace1-3, cy_ace1-4): generated locally with ACE-Step 1.5 (MIT; our own
  output, no attribution needed; prompts in `art/audio/gen_music.py`, `art/audio/candidates/shanhai|chiyou`)

## Music tools

| What | Source | License | Size |
|---|---|---|---|
| ACE-Step 1.5 turbo (`acestep_v1.5_turbo.safetensors`), ComfyUI repack | huggingface.co/Comfy-Org/ACE-Step-1.5 (original: huggingface.co/ACE-Step/Ace-Step1.5, MIT) | Apache-2.0 (repack card) / MIT (original) | 4.79 GB |
| ACE-Step 1.5 text encoder Qwen3 0.6B (`qwen_0.6b_ace15.safetensors`) | same repo | same | 1.19 GB |
| ACE-Step 1.5 VAE (`ace_1.5_vae.safetensors`) | same repo | same | 0.34 GB |
| ACE-Step 1.5 audio-code LM Qwen3 1.7B (`qwen_1.7b_ace15.safetensors`), installed | same repo | same | 3.5 GB |

Installed: the 1.7B language model for audio codes (above). Not downloaded: the 4B one (8.4 GB; ComfyUI's blueprint
uses it, which would bring the set over 10 GB).
Music candidates: `art/audio/candidates/<track>/list.md`.

## Music

Built by `art/audio/build_music.py` from the picked candidates (trimmed, loudness-normalised, re-encoded; boss
tracks made into seamless loops). Downloaded from the authors' OpenGameArt pages and Kevin MacLeod's incompetech.com. Tracks marked ACE-Step are our
own output of ACE-Step 1.5 (no attribution needed) and are not listed. CC-BY: attribution required (shown in the
game's 크레딧 window).

| Work | Author | Source | License | Used for |
|---|---|---|---|---|
| AsianOriental1 | Tozan | opengameart.org/content/asianoriental1 | CC0 | lobby |
| Liyan | elerya | opengameart.org/content/liyan | CC-BY 3.0 | lobby |
| Orien | Tozan | opengameart.org/content/orien | CC0 | lobby |
| Orient Peace Valley | Tozan | opengameart.org/content/orient-peace-valley | CC0 | lobby |
| RPG - Misty Mountains | Hitctrl | opengameart.org/content/rpg-misty-mountains | CC-BY 3.0 | lobby |
| AsianOriental2 | Tozan | opengameart.org/content/asianoriental2 | CC0 | block1 |
| Kingdom of a Million Elephants under a White Parasol | Spring Spring | opengameart.org/content/kingdom-of-a-million-elephants-under-a-white-parasol | CC0 | block1 |
| RPG Orient 17 | Tozan | opengameart.org/content/rpg-orient-17 | CC0 | block1 |
| Sunrise in the Dynasty | Yottabyte1024 | opengameart.org/content/sunrise-in-the-dynasty | CC-BY 3.0 | block1 |
| Views From Atop the Jade King's Throne | Hitctrl | opengameart.org/content/views-from-atop-the-jade-kings-throne | CC-BY 3.0 | block1 |
| Drums of Dawn | Magnesus | opengameart.org/content/drums-of-dawn | CC-BY 3.0 | block2 |
| Light Battle Theme | Alexandr Zhelanov | opengameart.org/content/light-battle-theme | CC-BY 4.0 | block2 |
| Ritual | brainiac256 | opengameart.org/content/ritual | CC-BY 3.0 | block2 |
| Samurai Nights | Majadroid | opengameart.org/content/samurai-nights | CC-BY 3.0 | block2 |
| Massive Battle | Eldritch Grim | opengameart.org/content/massive-battle | CC0 | block3 |
| Revenge | TAD | opengameart.org/content/revenge | CC-BY 4.0 | block3 |
| Samurai | TAD | opengameart.org/content/samurai | CC-BY 4.0 | block3 |
| Taiko Drums (seamless loop) | congusbongus (from jobro) | opengameart.org/content/taiko-drums-seamless-loop | CC-BY 3.0 | block3 |
| Determined Pursuit | Emma_MA | opengameart.org/content/determined-pursuit-epic-orchestra-loop | CC0 | block4 |
| Invasion of Chaos | Alexandr Zhelanov | opengameart.org/content/invasion-of-chaos | CC-BY 3.0 | block4 |
| Never-ceasing Militarism | Spring Spring | opengameart.org/content/never-ceasing-militarism | CC-BY 3.0 | block4 |
| War Theme (ver 2) | Spring Spring | opengameart.org/content/war-theme | CC0 | block4 |
| Battle March (loop) | PlayOnLoop.com | opengameart.org/content/battle-march-epic-orchestral-music-loop | CC-BY 3.0 | block5 |
| Cinematic Percussion Loop 2 | Marwan Antonios | opengameart.org/content/cinematic-percussion-loop | CC0 | block5 |
| Fantasy Armies | Alexandr Zhelanov | opengameart.org/content/fantasy-armies | CC-BY 3.0 | block5 |
| The Fallen Samurai | Pro Sensory | opengameart.org/content/the-last-samurai | CC0 | block5 |
| Epic Endgame Cinematic | cynicmusic | opengameart.org/content/epic-endgame-cinematic | CC0 | block6 |
| It's Our Battle | Alexandr Zhelanov | opengameart.org/content/its-our-battle | CC-BY 3.0 | block6 |
| Lament of the War | Cethiel | opengameart.org/content/laments-of-the-war | CC0 | block6 |
| Rise of Spirit | Alexandr Zhelanov | opengameart.org/content/rise-of-spirit | CC-BY 3.0 | block6 |
| Boss Koto | G_P | opengameart.org/content/bosskoto | CC0 | boss20 |
| Dramatic Boss Encounter | cynicmusic | opengameart.org/content/dramatic-boss-encounter | CC0 | boss30 |
| Little War March or To Death with a Smile | Alexandr Zhelanov | opengameart.org/content/little-war-march-or-to-death-with-a-smile | CC-BY 4.0 | boss40 |
| Epic Boss Battle | Juhani Junkala (SubspaceAudio) | opengameart.org/content/boss-battle-music | CC0 | boss50 |
| Blackmoor Colossus (loop, vocals) | Matthew Pablo | opengameart.org/content/colossal-boss-battle-theme | CC-BY 3.0 | final |
| Death of a Ninja (Game Over) | Joth | opengameart.org/content/death-of-a-ninja-game-over | CC0 | defeat |
| Tribal Music (Endless Expanse, Green Forests, Life of the Tribe, The Great Oasis) | Alexandr Zhelanov | opengameart.org/content/tribal-music | CC-BY 4.0 | mongol |
| Theme of Agrual | Matthew Pablo | opengameart.org/content/theme-of-agrual | CC-BY 3.0 | mongol |
| Generic 2-Minute Asian Arrangement | Spring Spring | opengameart.org/content/generic-2-minute-asian-arrangement | CC-BY 3.0 | mongol |
| Cartoon Battle | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | mongol |
| Five Armies | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | mongol |
| A Slave To No One | InspectorJ | opengameart.org/content/a-slave-to-no-one-rpg-orchestral-essentials-boss-music | CC-BY 3.0 | genghis |
| Winter Legion | Kemono | opengameart.org/content/winter-legion | CC-BY 3.0 | genghis |
| Stronghold | Tausdei | opengameart.org/content/stronghold-0 | CC-BY 4.0 | genghis |
| Final Battle of the Dark Wizards | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | genghis |
| Hitman | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | genghis |
| Ancient Temple | Alexandr Zhelanov | opengameart.org/content/ancient-temple | CC-BY 4.0 | terracotta |
| Dark Shrine Loop | qubodup | opengameart.org/content/dark-shrine-loop | CC0 | terracotta |
| The Desecrated Temple | Insydnis | opengameart.org/content/the-descecrated-temple | CC-BY 3.0 | terracotta |
| Oppressive Gloom | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | terracotta |
| Mountain Emperor | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | terracotta |
| Dream Raid (Part I, II, III) | Matthew Pablo | opengameart.org/content/dream-raid-cinematic-action-soundtrack | CC-BY 3.0 | qinshihuang |
| Leap Into Eternity (Live Orchestra) | Matthew Pablo | opengameart.org/content/leap-into-eternity-live-orchestra | CC-BY 3.0 | qinshihuang |
| Crusade | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | qinshihuang |
| Rising Game | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | qinshihuang |
| Truth of the Legend | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | qinshihuang |
| Imperial China Cinematic | Shane Ivers | silvermansound.com/free-music/imperial-china-cinematic | CC-BY 4.0 | wukong (81-89) |
| Big Mojo | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | wukong (81-89) |
| Tabuk | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | wukong (81-89) |
| Killers | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | wukong_boss (90) |
| Magistar | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | wukong_boss (90) |
| Fantasy Choir 2 | cesisco | opengameart.org/content/fantasy-choir-3-orchestral-pieces | CC0 | wukong_boss (90) |
| Eastminster | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | shanhai (91-99) |
| Asian Drums | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | shanhai (91-99) |
| Corruption | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | chiyou (100) |
| Final Count | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | chiyou (100) |
| Halls of the Undead | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | chiyou (100) |
| Long Road Ahead | Kevin MacLeod (incompetech.com) | incompetech.com/music/royalty-free/music.html | CC-BY 4.0 | final_win (round 100 cleared; its last ~60 s) |

## Fonts (title screen)

Subset to the title screen's glyphs by `art/fonts/subset.py` (WOFF in `src/assets/fonts/`; sources in the
gitignored `art/fonts/src/`). The SIL Open Font License 1.1 allows embedding in a web page and subsetting (a
modified version); the fonts are not sold. Checked 2026-10-27.

| Work | Author | Source | License | Used for |
|---|---|---|---|---|
| KCC안중근체 (KCC-Ahnjunggeun) | 한국저작권위원회 (Korea Copyright Commission) | gongu.copyright.or.kr/gongu/wrt/wrt/view.do?wrtSn=13214025&menuNo=200023 | OFL (출처표시: 한국저작권위원회 공유마당) | "삼국지( )" in the title, the title buttons, the 일기토 banner's Korean (duel-ko.woff) |
| Yuji Boku | The Yuji Project Authors (Kinuta Font Factory) | github.com/google/fonts/tree/main/ofl/yujiboku | OFL 1.1 | 三國志 in the title (KCC안중근체 has no 三 國 志); 一騎討 on the 일기토 banner and the duel champions' names in the 도감 (duel-hanja.woff; 傕 蹋 not in it: the fallback font) |
| Noto Sans KR (Black) | Google / Adobe (Noto project) | github.com/notofonts/noto-cjk (the Windows-installed variable font, its own OFL 1.1 name table) | OFL 1.1 | the kingdom flags' hanja 魏 蜀 吳 (U+5433) 群雄 (`kingdom-hanja.woff`; Yuji Boku has no U+5433); 다케다 신겐's 風林火山 effect glyphs (`scripts/fx-glyphs.py` -> `art/fx-accents/glyph_*.png`, drawn into the skill atlas) |

**KCC안중근체:** based on 안중근 의사's handwriting (〈장부가〉 manuscript), made and distributed by 한국저작권위원회.
The official 공유마당 page and the 공공누리 listing (kogl.or.kr) give the license as OFL: free use, commercial use and
changes allowed, the font file itself not sold, the source credited (출처표시). The file's own name table only says
"© 2019 Korea Copyright Commission. All rights reserved." (no license field); the OFL terms are from the official
listings. The user downloaded the font from the official page (usage agreement and survey) on 2026-10-27; the
Windows TTF is the source of the subset. "랜덤타워디펜스" is in the normal UI font. Nanum Brush Script, the stand-in
before the KCC font arrived, is no longer used.

## Event card art

| Card | Made from | Notes |
|---|---|---|
| 도원결의, 악래와 호치, 강동의 호랑이 | the user's GPT paintings (v2, 3:2, `art/events/*_v2.png` -> 1152x768 WebP), since 2026-10-29 | the red seals drawn in code (KCC안중근체 / Yuji Boku) |
| 오호대장군 | the user's GPT painting (`art/ref/gpt-events/five_gpt.png`, 2026-10-31) with the five names 張飛 趙雲 關羽 馬超 黃忠 in it (correct, kept) | the five small red stamps under the names held garbled pseudo-characters: painted out with FLUX.2 klein 4B (Apache-2.0), only each stamp's box pasted back, every other pixel original (`art/tools/five_gpt.py`); 960x640 WebP. The earlier card (five paintings of unrecorded origin, `art/ref/five/`) is no longer in the game |
| 조합 9종: 오자양장, 위의 모사, 촉한의 지낭, 북벌의 선봉, 강동의 충신, 강동의 호걸, 하비성의 맹세, 하북 제패, 서량의 바람 | the user's GPT sheet (`art/ref/gpt-events/sheet-9.png`, 2026-10-31) from our prompt pack (`D:/ai-game/_art_tests/lc-madlife/samguk-events/prompts/03-nine-cards.md`, words only, our 도원결의 painting as the style reference), cut in its table order | `art/tools/gencombo.py gpt`: the card shape from the middle, the red seal with each event's hanja drawn in code (Yuji Boku; Noto Sans KR Black where Yuji Boku lacks a character: 邳, 吳) |
| 동오 4대 도독, 조씨·하후씨 종친 | the user's earlier GPT sheet (`art/ref/e8b41730-….png`, 10 cells): the burning warships cell and the throne hall under lightning (blue 魏 banners), the pairing approved by the user on 2026-10-31 | the same build (a 625x250 cell: the card is cut from its middle and upscaled ~1.7x, slightly soft) |

No FLUX.1 dev art is in the game or in this project's art folders any more (checked 2026-10-31): the FLUX dev combo cards (2026-10-29), the old FLUX event drafts (`art/events/_old`), the FLUX dev drafts and tests (`art/raw/combos`, `art/raw/events`, the `dev` / `final_` renders in `art/raw/soldiers` and `art/raw/map`, the old map atlas built from them (`art/map/atlas.*`, `_preview.png`, `_build/`; unused since the GPT maps), the `_d_` arena textures) were moved to `D:/ai-game/_art_tests/samguk-flux-dev/` (experiments only, never shipped).

## 제천대성 손오공 (rounds 81-90)

| Art | Made from | Notes |
|---|---|---|
| 화과산 원숭이병, 소머리 요괴병, 둔갑 요괴, 작은 요괴, 우마왕 (`wukong_<kind>` in `art/enemies_atlas`) | the user's own GPT sheet (`art/ref/gpt-sheets/f3f2bec9-….png`), supplied 2026-10-30 | cut by alpha and scaled only (`art/enemies/cut_wukong.py`), no redraw |
| 산해경 (91-100): 구미호, 필방 (불씨 = a small 필방), 상류, 삼족오, 청동 형제, 사흉 도철 · 혼돈 · 도올 · 궁기, 치우천왕 (`shanhai_<kind>`, `boss_100` in `art/enemies_atlas`) | **GPT image (user-generated)**: the user's three GPT sheets `art/ref/일반괴수5종.png` (3x2, 5 figures), `사흉중간보스.png` (2x2), `치우천왕.png` (supplied 2026-11-01) | `art/enemies/cut_shanhai.py`: each panel cut inside its frame, BiRefNet (ComfyUI) cutout, scaled like the 81-90 art (enemies 80 px, 사흉 120 px, boss 168 px at 2x); no redraw, no generative step. The originals in `art/ref/` are not imported, so not in the bundle |
| 치우천왕 info-card portrait (`src/assets/portraits/boss_100.webp`) | **GPT image (user-generated)**: the user's GPT image `art/ref/치우초상.png` (supplied 2026-11-01) | `art/enemies/cut_shanhai.py portrait`: framed like boss_90 (`build_portraits.portrait`, 144 px; face box set by hand, the face detector finds none on his mask); no redraw. The original in `art/ref/` is not imported, so not in the bundle |
| Ranking seals 1위-4위 (jade, gold, silver, bronze; `src/assets/ui/seals/seal_<rank>_<24|48>.png`) | **GPT image (user-generated)**: the user's GPT image `art/ref/rank_seals.png` (4 seals on #00FF00, supplied 2026-11-03) | `art/ui/build_rank_seals.py`: cut by a flood fill from the image border only (the jade seal is green: no global colour key; no jade pixel removed), snapped to its pixel grid (`_tools/pixel/sprite_strip.py`), 10 flat colours per seal (k-means), lone pixels removed, the front panel's pattern redrawn in code as one 回纹 band (the same on all four), a 1-px outline, one highlight; 48 / 24 px by an area mode downsample. No generative step. The original in `art/ref/` is not imported, so not in the bundle |
| 손오공 (boss 90: walking sprite, 여의봉 poses wind-up / impact / recover) | the user's GPT sheets (`f23432d5-….png`, `6fa69de7-….png`) | the poses share one scale and anchor; the walking sprite sized to the same face width (anime face detector) |
| 손오공 info-card portrait (`src/assets/portraits/boss_90.webp`) | the user's GPT sheet (`f23432d5-….png`, right square) | framed like the generals' portraits (`art/portraits/build_portraits.py` rule) |
| 여의봉 ground-impact effect (`fx_slam_0..2`) | the user's GPT sheet (`60d3b679-….png`) | cut by alpha, scaled |
| 조선 12 + 일본 13 generals (portraits `src/assets/portraits/<id>.webp`, in-field sprites `art/sprites/generals/<id>.png`): 이성계 권율 곽재우 김시민 이억기 변이중 김덕령 정운 사명대사 정기룡 류성룡 이장손 / 오다 노부나가 우에스기 겐신 다케다 신겐 혼다 다다카쓰 사나다 유키무라 모리 모토나리 도쿠가와 이에야스 핫토리 한조 야마가타 마사카게 이이 나오마사 사이카 마고이치 시바타 가쓰이에 야마모토 간스케 | **GPT image (user-generated)**: the user's four GPT sheets `art/ref/조선1.png`, `조선2.png`, `일본1.png`, `일본2.png` (supplied 2026-11-01, 7 + 5 + 7 + 6 figures, left to right, top row first) | `art/portraits/cut_new_sheets.py`: cells found from the sheets' border lines, each cut out with BiRefNet (ComfyUI, MIT-class model already listed above), then the same detector / framing / scaling as every portrait (`detect_faces.py`, `build_portraits.py`, `art/units/build_gpt_sprites.py`); no redraw, no generative step. The originals in `art/ref/` are never imported, so they are not in the deployed bundle |
| 조선 12 + 일본 13 weapon icons (`src/assets/weapons/<id>.png`, `large/<id>.webp`): 대우전 독전검 천강홍의장군기 현자총통 각궁 화차 쌍철퇴 정충검 선장 환도 징비록 비격진천뢰 / 다네가시마 산초모 군배 톤보키리 십문자창 삼시 금선 마표 닌자도 적비창 적귀창 야타가라스 철포 병할창 딱따구리 병법서 | **GPT image (user-generated)**: the user's four GPT weapon sheets `art/ref/조선무기1.png`, `조선무기2.png`, `일본무기1.png`, `일본무기2.png` (supplied 2026-11-01; black background, one weapon per cell, in the order of the portrait sheets) | `art/weapons/cut_new_weapon_sheets.py`: equal grid cells, each cut out with BiRefNet (ComfyUI), then `art/weapons/cut_weapons.py` as for every weapon (128 px icon + 512 px WebP); no redraw. The originals in `art/ref/` are not imported, so not in the bundle |
| 조합 8종 (조선·일본): 임진 3대첩, 행주의 화약, 홍의장군과 의병, 삼도 수군, 가와나카지마, 도쿠가와 가신단, 나가시노, 전국의 창 (`art/events/combo_<id>.png`) | **GPT image (user-generated)**: the user's four GPT sheets `art/ref/조선조합1.png`, `조선조합2.png`, `일본조합1.png`, `일본조합2.png` (supplied 2026-11-01; two square cells each, left then right), cells kept in `art/ref/gpt-events/combo_<id>.png` | `art/tools/gencombo_sheets.py`: the cell cut from the sheet, then `gencombo.card` like every GPT card (575x421 from the middle, the red seal with the four hanja drawn in code: Yuji Boku / Noto Sans KR Black); no redraw. The originals in `art/ref/` are not imported, so not in the bundle |

## 백귀야행 (rounds 101-110) enemy art (2026-11-14)

도깨비 / 강시 / 오니, the 9 mini-bosses (4 walk frames + wind-up / cast / recover each) and 염라대왕 (walk, skill
motion, info-card portrait): made by Codex in the art repo (D:/ai-game/art/samguk-td/yokai110, only the files of its
qc/release.json), integrated by `art/enemies/add_yokai.py` (mid-bosses scaled 192 -> 140, smooth). References were
the user's own samguk-td enemy art only; the Codex image-generation batch (23 generations) was approved by the user
for this batch. No third-party art, no Hunyuan, no non-commercial FLUX.

| Model / tool / input | License / terms | Use |
| --- | --- | --- |
| FLUX.2 klein **4B** fp8, `flux-2-klein-4b-fp8.safetensors` | [Apache-2.0](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) | New enemy masters and consistent motion rendering from our references |
| Qwen3 4B text encoder, `qwen_3_4b.safetensors` | Apache-2.0 | FLUX.2 text conditioning |
| FLUX.2 VAE, `flux2-vae.safetensors` | Apache-2.0 (installed tool inventory) | FLUX.2 image encoding / decoding |
| Animagine XL 4.0 Opt | [CreativeML Open RAIL++-M](https://huggingface.co/cagliostrolab/animagine-xl-4.0) | SDXL pose-guide rendering |
| SDXL base 1.0 + SDXL VAE | CreativeML Open RAIL++-M | 768px single-subject OpenPose studies; Animagine 512px studies were visually rejected |
| ChatGPT/Codex built-in image generation (exact model not reported by CLI) | OpenAI output terms, user owns outputs (tool inventory) | Dokkaebi review plus the 23-generation batch explicitly approved by user, approval message a1e166ee-16b0-4890-98b8-dc8537ff6551; no extra generations authorized |
| xinsir ControlNet OpenPose SDXL 1.0 | Apache-2.0 | Reusable edited COCO-18 skeletons, exact stance / contact / action guides |
| Sprite Aligner | Our tool (myhof09/sprite-aligner) | Keying, despill, common-scale alignment, key verification and strip exports |
| `style_batch.py`, `style_kit.py` and `yokai110_batch.py` | Project-owned | Single drawing queue, immutable source candidates, picks, shared post-process, final pivots / metadata |
| Existing samguk-td enemy / Chiyou art | User-owned GPT-generated game art; existing project credits apply | Style / scale / portrait-format reference only |
| deepghs anime_face_detection face_detect_v1.4_n | MIT | CPU face localization for Chiyou-compatible portrait framing |

## 24 new generals and 19 조합 cards (2026-11-14)

Portraits (144 px), field sprites (192 px) and 조합 cards (575 x 421): made by Codex in the art repo
(D:/ai-game/art/samguk-td/roster24, the files of its release.json only; the user approved sending our own samguk-td art
as references to the Codex image generation for this batch). Weapon icons of the 24: the user's own GPT art
(art/ref/gpt-weapons, cut by art/weapons/cut_weapons.py). No third-party art, no Hunyuan, no non-commercial FLUX.

## 무기 각성 (2026-10-30)

| Art | Made from | Notes |
|---|---|---|
| 일기토 item icons, 40 horses + 10 horse gear (`art/items/items.webp`, packed by `scripts/build-items.py`) | **ChatGPT / Codex image generation** (the user owns the outputs; OpenAI terms) through `_tools/codex-image/codex_batch.py sheet` (item sheets, 5x2); style reference: our own weapon art (`art/ref/조선무기1.png`; the user approved sending it); prompts / dates / models / reference hashes in `D:/ai-game/_art_tests/codex-image/duel_items/log.json` | background removal BiRefNet (MIT), key check Sprite Aligner (ours); no pixel / palette post-processing |
| 일기토 champions, 50 x base / strike (`art/champions/champions.webp`, packed by `scripts/build-champions.py`) | **ChatGPT / Codex image generation** (the user owns the outputs; OpenAI terms) through `_tools/codex-image/codex_batch.py sheet`, 10 sheets of 5x2; style references: our own enemy art (boss_10_gpt.png, 진시황.png; the user approved sending them), pose references: DWPose skeletons (ComfyUI controlnet_aux, DWPose weights Apache-2.0) edited per pose; prompts / dates / models / reference hashes in `D:/ai-game/_art_tests/codex-image/duel_champions/log.json` | background removal BiRefNet (MIT), alignment Sprite Aligner (ours); no pixel / palette post-processing |
| 세종대왕 mythic portrait and field sprite (`src/assets/portraits/mythic/sejong.webp`, `art/sprites/mythic/sejong.png`, built by `art/mythic/sejong/build_sejong.py`), 2026-11-21 | **ChatGPT / Codex image generation** (the user owns the outputs; OpenAI terms) through `_tools/codex-image/codex_batch.py`'s Codex call (one 4x2 image: 4 takes, take 1 used); style references: our own sheets (`art/mythic/ref_mythic_b.png`, `art/mythic/out/raw/mythic_b.png`; the user approved sending them); prompt / date / model / reference hashes in `art/mythic/sejong/log.json` | green key + despill and resize in our script |
| 광개토대왕릉비 sprite: intact / cracked / crumbling / rubble (`art/fx-stele/stele.webp`, built by `art/fx-stele/build_stele.py`), 2026-11-21 | **ChatGPT / Codex image generation** (the user owns the outputs; OpenAI terms) through `_tools/codex-image/codex_batch.py sheet` (one 5x2 item sheet: 3 takes of the 3 states + rubble; take A used); style references: our own map / enemy art (`art/map/gpt2p_castle.webp`, `art/enemies/raw/boss_10_gpt.png`; the user approved sending them); prompt / date / model / reference hashes in `D:/ai-game/_art_tests/codex-image/stele/out/log.json` | green key + despill and resize in our script; its landing / crumbling effects: pixelfx `impacts/heavy-landing`, `explosions/dirt-explosion` (MIT) recoloured, in sa-fx recipes (`scripts/fx-recipes.ts`) |
| Play app icon candidates, 10 text-free emblems (5 dragons, 5 war banners; the 4 candidates d1 / d2 / d3 / b4 in `art/appicon/out/candidates.png`, built by `art/appicon/build_appicon.py`), 2026-11-22 | **ChatGPT / Codex image generation** (the user owns the outputs; OpenAI terms) through `_tools/codex-image/codex_batch.py sheet` (one 5x2 item sheet); references: our own logo `src/assets/ui/gpt/logo_en.webp` and the 三國 banner `src/assets/ui/gpt/lobby_emblem.webp` (the user approved sending the logo art for this batch only); prompt / date / model / reference hashes in `D:/ai-game/_art_tests/codex-image/appicon/out/log.json` | green key + despill (d1 re-cut wider from the raw sheet); the background layer (dark crimson gradient, gold glow) is drawn in code; adaptive layers and the 512 store icon by the build script |
| Lobby / room-creation UI art (`src/assets/ui/gpt/`: lobby_emblem, lobby_cornerflag, act_mkroom / act_daily / act_quick / act_solo, nav_records / nav_ranking / nav_credits / nav_gate, mode_solo / mode_hex / mode_vs / mode_co2 / mode_co4, camp_bg; built by `art/ui/lobby_art/build_lobby_art.py`), 2026-11-21 | **ChatGPT / Codex image generation** (the user owns the outputs; OpenAI terms) through `_tools/codex-image/codex_batch.py sheet` (2 item sheets, 5x2) and one camp-background request through the same script's Codex call; style references: our own UI art (`art/ref/gpt-ui/icon_ranking.png`, `art/ref/gpt-ui2/icon_merge.png`, `art/ref/gpt-ui/icon_howto.png`, `art/ref/gpt-ui/title_bg.png`; the user approved sending them for this batch); prompts / dates / models / reference hashes in `D:/ai-game/_art_tests/codex-image/samguk-ui/out/log.json` and `.../bg/log.json` | green key + despill and resize in our script; no pixel / palette post-processing |
| 신화 (mythic) art, the 12 ancients' mythic portraits + field sprites (`src/assets/portraits/mythic/`, `art/sprites/mythic/`, cut by `art/mythic/build_mythic.py`) | **ChatGPT / Codex image generation** (the user owns the outputs; OpenAI terms) through `_tools/codex-image/codex_batch.py sheet` (4x2 upgrade sheets, 3 sheets, 2026-11-19); content references: our own general portraits and field sprites (`art/mythic/build_refs.py`; the user approved sending them for this batch); prompts in `art/mythic/sheets.yaml`, dates / models / reference hashes in `art/mythic/out/log.json` (not committed) | soft chroma key + green unmix (ours, numpy); no pixel / palette post-processing |
| 53 weapon icons (`src/assets/weapons/<id>.png`) and their badges | GPT image generation by 매드라이프, contributed via the GitHub repo myhof09/lc-madlife (`results/`), allowed for use in this game; the originals are kept in `art/ref/gpt-weapons/<장수명>.png` (1024 px) | trimmed and centered by `art/weapons/cut_weapons.py`, no redraw. The badge (`weaponBadge`) adds a bold outline and a gold frame; a long thin weapon's badge shows its head end. A general without a file falls back to a placeholder drawn in code |
| awakening moment, weapon spirits, trails, gold glow (`src/game/weaponfx.ts`) | drawn in code (Phaser graphics; the spirit is the weapon icon tinted gold) | |

## 축성 field art (2026-11-08)

| Asset | Source | Notes |
|---|---|---|
| Hex ground tiles (4), hex wall in 3 damage states, palisade border (top / middle / bottom), spawn flag (`art/map/hex/*.png`) | ChatGPT/Codex image generation (one sheet, `art/map/hex/sheet_1.png`; prompt, date and model in `art/map/hex/log.json`); our own map art (`art/map/gptvs.webp`, `gptvs_castle.webp`) as the style reference only | OpenAI output terms: the user owns the outputs. Cut from the #00FF00 sheet with Pillow |
| The forest, camp gate and barracks bar around the field | the user's GPT 2인 경쟁 / 1인 map (`art/map/gptvs.webp`), crops composed in code (`src/game/mapart-hex.ts`) | |

## Title screen and menu art (2026-10-30)

| Art | Made from | Notes |
|---|---|---|
| Title background, logo (삼국지 (三國志) 랜덤 타워 디펜스), the six title icons (랭킹, 장수 도감, 게임 방법, 설정, 크레딧, 패치 내역; 설정 / 도움말 also in the in-game menu) | GPT image generation by 매드라이프, allowed for use in this game; originals in `art/ref/gpt-ui/` | light WebP copies by `art/ui/build_gpt_ui.py` (scaled only, no redraw) in `src/assets/ui/gpt/` |

## In-game HUD kit (2026-10-30)

| Art | Made from | Notes |
|---|---|---|
| Panel frame, card frame, portrait frame, buttons (primary / normal / disabled) and 14 HUD icons (뽑기, 합성, 강화, 잠금, 판매, 병영, 금, 성, 처치, 피해량, 웨이브, 메뉴, 전체 화면, 나가기) | GPT image generation by 매드라이프, allowed for use in this game; originals in `art/ref/gpt-ui2/` | `art/ui/build_gpt_ui.py`: frames and buttons trimmed and halved, icons 96 px, WebP (`src/assets/ui/gpt2/`), no redraw; used as 9-slice border-images and button icons (`src/game/hudkit.ts`, `src/style.css` "HUD kit") |

## ONE store listing (`store/onestore/`)

| Asset | Made from | Notes |
|---|---|---|
| App icon (`icon_512.png`, `icon_192.png`) | the user's GPT title background and logo (`art/ref/gpt-ui/`), cropped, darkened toward the bottom and placed (`store/onestore/build_icon.py`) | no redraw |
| 5 screenshots | the game itself (onestore build), captured by `scripts/storeshots.cjs` | the bots play; no event-card art in a shot |

## Fonts (global edition, 简体中文 / 日本語)

Loaded only by the global build (`EDITION=global`, `src/i18n/fonts.ts`); the web and ONE store builds do not contain them.
Subset to the characters of `src/i18n/lang/zh.json` / `ja.json` by `art/fonts/subset_global.py` (WOFF2 in
`src/assets/fonts-global/`; the variable TTFs are in the gitignored `art/fonts/src/`, weight pinned to 500). SIL OFL 1.1
allows embedding and subsetting. Downloaded 2026-11-01 from github.com/google/fonts.

| Font | Author | Source | License | Used for |
|---|---|---|---|---|
| Noto Sans SC | Google / Adobe (Noto project) | github.com/google/fonts/tree/main/ofl/notosanssc | OFL 1.1 | the whole UI in 简体中文 |
| Noto Sans JP | Google / Adobe (Noto project) | github.com/google/fonts/tree/main/ofl/notosansjp | OFL 1.1 | the whole UI in 日本語 |

## Fonts (the lobby and its windows, every edition)

Self-hosted, no third-party request: `art/fonts/subset_ui.py` subsets the variable TTF (gitignored `art/fonts/src/`,
from the npm package `pretendard` 1.3.9, downloaded 2026-11-22) to the game's own characters and the 2,350 common
Hangul syllables, weight axis 400-800, into `src/assets/fonts/ui-latin.woff2` and `ui-hangul.woff2`. "Pretendard" is a
Reserved Font Name under its OFL, so the subset (a modified version) is renamed **Samguk Sans** in the font's name table
and in the CSS. SIL OFL 1.1 allows embedding, subsetting and renaming; the font is not sold. The full licence text is
in the package (`dist/LICENSE.txt`).

| Font | Author | Source | License | Used for |
|---|---|---|---|---|
| Pretendard (as "Samguk Sans", subset) | Kil Hyung-jin | github.com/orioncactus/pretendard | OFL 1.1 (Reserved Font Name Pretendard) | all text of the lobby, its sheets and every window (records, ranking, credits, settings ...) |

## Fonts (the 증강 개인 card panel, every edition)

Self-hosted. `art/fonts/subset_aug.py` subsets the same source TTFs (gitignored `art/fonts/src/`) to the characters of the
card texts (`src/data/aug-text/*.json`) and the panel's UI strings, pinned to weights 400 and 500, into
`src/assets/fonts/aug-<ko|zh|ja>-<400|500>.woff2` (about 38-40 / 86 / 90 KB a weight; loaded only when the card panel shows,
zh / ja only in those languages). The Pretendard subset is renamed **Samguk Sans** in its name table (Reserved Font Name).

| Font | Author | Source | License | Used for |
|---|---|---|---|---|
| Pretendard (as "Samguk Sans", subset) | Kil Hyung-jin | github.com/orioncactus/pretendard | OFL 1.1 (Reserved Font Name Pretendard) | the 증강 개인 cards in 한국어 / English |
| Noto Sans SC (subset) | Google / Adobe (Noto project) | github.com/google/fonts/tree/main/ofl/notosanssc | OFL 1.1 | the 증강 개인 cards in 简体中文 |
| Noto Sans JP (subset) | Google / Adobe (Noto project) | github.com/google/fonts/tree/main/ofl/notosansjp | OFL 1.1 | the 증강 개인 cards in 日本語 |

## Effect tools (code)

Vendored code that makes effect art. The rendered sheets (`art/fx-pixelfx/`) are made by running it; the code itself is
not in the game build. Full license text and attributions: [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

| Tool | Author | Source | License | Used for |
|---|---|---|---|---|
| pixelfx (commit a841596, 2026-10-31; `tools/pixelfx/`) | Patch, Hugo Duprez (Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez) | github.com/patch-gg/pixelfx | MIT | pixel effect sheets (`npm run fx:render`, `art/fx-pixelfx/`); the 28 recolored accents inside the generals' signature skill effects (`scripts/fx-accents.mjs` -> `art/fx-accents/`, rendered into the skill atlas `art/fx/`; docs/fx-signature.md) |
| pixelfx effect sheets for the 증강 개인 phase 2 block / zone effects (2026-12-07; `art/fx-pixelfx/<name>/`, 35 sheets rendered with `npm run fx:render <category/name> --fps 12`, packed to WebP q82 with Pillow; drawn by `src/game/aug-fx.ts` together with two baked textures, a ring and a soft line, made in code) | Patch, Hugo Duprez | github.com/patch-gg/pixelfx | MIT | arcane-orb, black-hole, blizzard-vortex, burning, confused, crit-hit, divine-shield, eclipse, fire-breath, fire-ring, freeze, heavy-landing, holy-pillar, ice-shatter, implosion, magic-circle-cast, mana-burst, meteor, muzzle-pistol, poison-cloud, poof, portal, power-star, quake, rage, shield-block, small-explosion, smoke-bomb, spell-charge, spin-slash, teleporter-pad, thorns, time-stop, tornado, void-orb |
| 증강 개인 general arrows (2026-12-07): hit / crit sheets `art/fx-pixelfx/aug-hit`, `aug-crit` (pixelfx `impacts/hit-spark`, `impacts/crit-hit` - Sprite Fusion-adapted, MIT - rendered with a grey palette, tinted per general in `src/game/aug-genfx.ts`); the late crit shockwave `art/fx-aug/aug-shock` (our own sa-fx recipe `art/fx-aug/aug-shock.safx.json`, rendered by Sprite Aligner `tools/cli.mjs fx`); trails code-drawn | ours + pixelfx (above) | - | MIT (pixelfx parts) / ours | 증강 개인 mode |
| 증강 개인 보스 길들이기 (2026-12-11): the strike `art/fx-pixelfx/aug-tamehit` and the going `aug-tamegone` (our own sa-fx recipes `art/fx-aug/aug-tamehit.safx.json` / `aug-tamegone.safx.json`, rendered by Sprite Aligner `tools/cli.mjs fx` via `scripts/safx-atlas.mjs`); the tamed boss is the game's own enemy sprite | ours | - | ours | 증강 개인 mode |
| pixelfx `src/core/sim.js` and the effects marked so: adapted from Sprite Fusion's pixel art VFX | Hugo Duprez | www.spritefusion.com/pixel-art-vfx | MIT | (part of pixelfx) |
| pixelfx `src/core/act.js`: adapted from Hollow Crown | rehan-remade | github.com/rehan-remade/hollow-crown | MIT | (part of pixelfx) |

The Patch Pixel font (pixelfx `gallery/fonts`) is **not** MIT: not vendored, never used.

## 증강 개인 card frames and block icons (2026-12-06)

| Art | Source | Processing |
|---|---|---|
| Card frames silver / gold / prism (`art/ui/aug/frame_*.webp`, 960x1400, boxes in `frames.json`) | **Gemini image (user-generated)**: the user's three images `art/ref/aug-frame-silver.png`, `aug-frame-gold.png`, `aug-frame-prism.png` (supplied 2026-12-06; the originals are not imported, so not in the bundle) | `art/ui/aug/build_frames.py`: chroma-green key with despill (prism: cut on its outline, the baked glow dropped; it is drawn in code), the Gemini star mark cropped away, upscaled with RealESRGAN x4plus (BSD-3-Clause, listed above) and resized to one size; no redraw |
| 93 block icons (`art/ui/aug/icons/<block>_128.webp` / `_256.webp`, `index.json`; + `lubu` 인중여포 2026-12-11, sheet `sheetrL0_s7000` seed 7000, cut by `cut_one.py`) | **FLUX.2 klein 4B fp8** (Black Forest Labs, Apache-2.0, listed above) in the local ComfyUI, text prompts only (no image input): 4x4 sheets, 4 steps, euler / simple, cfg 1; prompts, seeds and the workflow in `art/ui/aug/icons/` (`prompts.json`, `workflow_api.json`, `picks.json`) | `art/ui/aug/icons/cut_icons.py`: alpha from the white ink, BiRefNet (MIT, listed above) mask only to drop specks, centred with equal padding; white only (colours in code) |
