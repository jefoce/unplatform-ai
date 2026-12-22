/** A LoRA with the settings its author or mflux documents for it. */
export interface LoraRecipe {
  title: string
  note: string

  /** Original models it was made for, in lower case. */
  bases: readonly string[]
  repoId: string
  revision: string
  path: string
  bytes: number
  scale: number
  steps: number
  guidance: number
  scheduler: string | null
}

const LIGHTNING = {
  title: 'Lightning, 8 steps',
  scale: 1,
  steps: 8,
  guidance: 1,
  scheduler: null,
  bytes: 849_608_296,
}

/**
 * Speed LoRAs: fewer steps at close to full quality. None was run in this app yet.
 * The mflux READMEs of MOSS-Image, Qwen, Qwen 2.1 and SenseNova name theirs.
 */
export const LORA_RECIPES: readonly LoraRecipe[] = [
  {
    title: 'Viggle Turbo, 6 steps',
    note: 'About 6 times fewer steps than the standard 40.',
    bases: ['qwen/qwen-image-2.1'],
    repoId: 'Viggle/Qwen-Image-2.1-viggle-turbo',
    revision: '009a44a895ef85f7e643c80fdca9543795248867',
    path: 'Qwen-Image-2.1-viggle-turbo-v0.2.1-6step-lora-r128.safetensors',
    bytes: 679_604_800,
    scale: 1,
    steps: 6,
    guidance: 1,
    scheduler: 'viggle_turbo',
  },
  {
    ...LIGHTNING,
    note: '8 steps instead of 20.',
    bases: ['qwen/qwen-image-2512'],
    repoId: 'lightx2v/Qwen-Image-2512-Lightning',
    revision: '4609161e308ce82018a42c2a0c9b107e865bb751',
    path: 'Qwen-Image-2512-Lightning-8steps-V1.0-bf16.safetensors',
  },
  {
    ...LIGHTNING,
    note: '8 steps instead of 20.',
    bases: ['qwen/qwen-image'],
    repoId: 'lightx2v/Qwen-Image-Lightning',
    revision: 'd468c534b360e0754c6bf9e38ed49e1e09cd2e2a',
    path: 'Qwen-Image-Lightning-8steps-V2.0-bf16.safetensors',
  },
  {
    ...LIGHTNING,
    note: '8 steps instead of 20.',
    bases: ['qwen/qwen-image-edit-2511'],
    repoId: 'lightx2v/Qwen-Image-Edit-2511-Lightning',
    revision: '107d238d68b8387e32843d0b4a2e24ceb0d3ad86',
    path: 'Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors',
  },
  {
    title: 'DMD, 8 steps',
    note: '8 steps instead of 50.',
    bases: ['openmoss-team/moss-image-sft'],
    repoId: 'lodestones/MOSS-Image-SFT-8-steps-dmd',
    revision: 'f95df83b5e90ae91ea412434b3f9b7f1c8c6314f',
    path: 'lora.safetensors',
    bytes: 1_189_176_800,
    scale: 1,
    steps: 8,
    guidance: 1,
    scheduler: null,
  },
  {
    title: 'SenseTime, 8 steps',
    note: '8 steps instead of 50.',
    bases: ['sensenova/sensenova-u1.5-8b-mot'],
    repoId: 'sensenova/SenseNova-U1.5-8B-MoT-LoRAs',
    revision: 'ff23360313d9e9b7f290ec4be4fa22863e96c7e3',
    path: 'SenseNova-U1.5-8B-MoT-LoRA-8step-V2.safetensors',
    bytes: 814_867_052,
    scale: 1,
    steps: 8,
    guidance: 1,
    scheduler: null,
  },
]

/** The recipe behind a file the user picks, however they found it. */
export function recipeOf(repoId: string, path: string): LoraRecipe | null {
  return (
    LORA_RECIPES.find((recipe) => {
      return recipe.repoId.toLowerCase() === repoId.toLowerCase() && recipe.path === path
    }) ?? null
  )
}
