/**
 * What an add-on does when it is more than a look or a speed-up. The engine runs each its own way.
 *
 * `slots` and `sheet` let LTX-2.5 see reference pictures, `detail` draws a finished clip once more.
 * `reference-model` is the version of MiniMax-H3 made for references, and `reference-speed` a
 * speed LoRA for that version. `reference-motion` steadies its movement,
 * and runs only in a clip drawn in two sizes. `decoder` replaces the picture decoder of an image model.
 */
export const LORA_ROLES = [
  'slots',
  'sheet',
  'detail',
  'reference-model',
  'reference-speed',
  'reference-motion',
  'decoder',
] as const

export type LoraRole = (typeof LORA_ROLES)[number]
