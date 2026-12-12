import { isNil } from 'lodash-es'

export const BRAND_KEYS = [
  'openai',
  'google',
  'flux',
  'bytedance',
  'alibaba',
  'minimax',
  'comfyui',
] as const

export type BrandKey = (typeof BRAND_KEYS)[number]

export interface Brand {
  key: BrandKey
  label: string
}

export const BRANDS: Record<BrandKey, Brand> = {
  openai: { key: 'openai', label: 'OpenAI' },
  google: { key: 'google', label: 'Google Gemini' },
  flux: { key: 'flux', label: 'Black Forest Labs FLUX' },
  bytedance: { key: 'bytedance', label: 'ByteDance' },
  alibaba: { key: 'alibaba', label: 'Alibaba Qwen' },
  minimax: { key: 'minimax', label: 'MiniMax' },
  comfyui: { key: 'comfyui', label: 'ComfyUI' },
}

const FAMILY_BRANDS: Record<string, BrandKey> = {
  openai: 'openai',
  gemini: 'google',
  flux: 'flux',
  seedance: 'bytedance',
  seedream: 'bytedance',
  wan: 'alibaba',
  minimax: 'minimax',
}

interface TitleBrand {
  match: RegExp
  key: BrandKey
}

const TITLE_BRANDS: readonly TitleBrand[] = [
  { match: /gpt.?image/i, key: 'openai' },
  { match: /nano banana|gemini/i, key: 'google' },
  { match: /flux/i, key: 'flux' },
  { match: /seedream|seedance/i, key: 'bytedance' },
  { match: /qwen|happy.?wan|\bwan\b/i, key: 'alibaba' },
  { match: /minimax/i, key: 'minimax' },
]

export interface BrandOfParams {
  family?: string | null
  id?: string | null
  title?: string | null
  isTool?: boolean
}

/**
 * Brand for one preset or tool, null for a custom endpoint that keeps its badge.
 */
export function brandOf(params: BrandOfParams): Brand | null {
  const { family, id, title, isTool = false } = params

  if (isTool) {
    return BRANDS.comfyui
  }

  if (!isNil(family)) {
    const key = FAMILY_BRANDS[family]

    if (!isNil(key)) {
      return BRANDS[key]
    }
  }

  const text = `${id ?? ''} ${title ?? ''}`

  for (const entry of TITLE_BRANDS) {
    if (entry.match.test(text)) {
      return BRANDS[entry.key]
    }
  }

  return null
}

/**
 * Brands allowed to use the neutral icon even when a file exists.
 */
export const NEUTRAL_BRANDS: readonly BrandKey[] = []
