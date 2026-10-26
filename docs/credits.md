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
