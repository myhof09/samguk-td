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
| FLUX.1 schnell / dev (GGUF Q4_K_S), already installed | black-forest-labs | schnell: Apache-2.0; dev: FLUX.1 [dev] Non-Commercial License (not re-checked in this test: read its terms on outputs before shipping dev-made art) | 6.8 GB each |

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

## Music tools

| What | Source | License | Size |
|---|---|---|---|
| ACE-Step 1.5 turbo (`acestep_v1.5_turbo.safetensors`), ComfyUI repack | huggingface.co/Comfy-Org/ACE-Step-1.5 (original: huggingface.co/ACE-Step/Ace-Step1.5, MIT) | Apache-2.0 (repack card) / MIT (original) | 4.79 GB |
| ACE-Step 1.5 text encoder Qwen3 0.6B (`qwen_0.6b_ace15.safetensors`) | same repo | same | 1.19 GB |
| ACE-Step 1.5 VAE (`ace_1.5_vae.safetensors`) | same repo | same | 0.34 GB |

Not downloaded: the 1.7B / 4B language models for audio codes (3.7 / 8.4 GB; ComfyUI's blueprint uses the 4B,
which would bring the set over 10 GB).
Music candidates (not in the game yet): `art/audio/candidates/<track>/list.md`.
