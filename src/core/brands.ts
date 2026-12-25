import { isNil } from 'lodash-es'

import { isCustomPresetId } from './presets/custom'

export const BRAND_KEYS = [
  'alibaba',
  'antgroup',
  'baidu',
  'bfl',
  'briaai',
  'bytedance',
  'comfyui',
  'google',
  'ideogram',
  'krea',
  'lightricks',
  'meta',
  'minimax',
  'openai',
  'qwen',
  'sensenova',
] as const

export type BrandKey = (typeof BRAND_KEYS)[number]

export interface Brand {
  key: BrandKey
  label: string
}

const BRANDS: Record<BrandKey, Brand> = {
  openai: { key: 'openai', label: 'OpenAI' },
  google: { key: 'google', label: 'Google Gemini' },
  bfl: { key: 'bfl', label: 'Black Forest Labs FLUX' },
  bytedance: { key: 'bytedance', label: 'ByteDance' },
  qwen: { key: 'qwen', label: 'Alibaba Qwen' },
  minimax: { key: 'minimax', label: 'MiniMax' },
  meta: { key: 'meta', label: 'Meta' },
  alibaba: { key: 'alibaba', label: 'Alibaba' },
  antgroup: { key: 'antgroup', label: 'Ant Group' },
  baidu: { key: 'baidu', label: 'Baidu' },
  briaai: { key: 'briaai', label: 'Bria' },
  comfyui: { key: 'comfyui', label: 'ComfyUI' },
  ideogram: { key: 'ideogram', label: 'Ideogram' },
  krea: { key: 'krea', label: 'Krea' },
  lightricks: { key: 'lightricks', label: 'Lightricks' },
  sensenova: { key: 'sensenova', label: 'SenseNova' },
}

const FAMILY_BRANDS: Record<string, BrandKey> = {
  openai: 'openai',
  gemini: 'google',
  flux: 'bfl',
  seedance: 'bytedance',
  seedream: 'bytedance',
  wan: 'qwen',
  minimax: 'minimax',
  meta: 'meta',
}

interface TitleBrand {
  match: RegExp
  key: BrandKey
}

const TITLE_BRANDS: readonly TitleBrand[] = [
  { match: /gpt.?image/i, key: 'openai' },
  { match: /nano banana|gemini/i, key: 'google' },
  { match: /flux/i, key: 'bfl' },
  { match: /seedream|seedance/i, key: 'bytedance' },
  { match: /qwen|happy.?wan|\bwan\b/i, key: 'qwen' },
  { match: /minimax/i, key: 'minimax' },
  { match: /^meta:|muse/i, key: 'meta' },
]

export interface BrandOfParams {
  family?: string | null
  id?: string | null
  title?: string | null
  isTool?: boolean
}

/**
 * Brand for one OpenRouter preset.
 * Tools keep their own icon and local endpoints keep their badge, so both get null.
 */
export function brandOf(params: BrandOfParams): Brand | null {
  const { family, id, title, isTool = false } = params

  if (isTool || (!isNil(id) && isCustomPresetId(id))) {
    return null
  }

  if (!isNil(family)) {
    const key = FAMILY_BRANDS[family]

    if (!isNil(key)) {
      return BRANDS[key]
    }
  }

  const text = `${id ?? ''} ${title ?? ''}`

  const entry = TITLE_BRANDS.find((candidate) => {
    return candidate.match.test(text)
  })

  if (!isNil(entry)) {
    return BRANDS[entry.key]
  }

  return null
}
