import { isNil } from 'lodash-es'

import { isCustomPresetId } from './presets/custom'

export const BRAND_KEYS = ['openai', 'google', 'bfl', 'bytedance', 'qwen', 'minimax'] as const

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
}

const FAMILY_BRANDS: Record<string, BrandKey> = {
  openai: 'openai',
  gemini: 'google',
  flux: 'bfl',
  seedance: 'bytedance',
  seedream: 'bytedance',
  wan: 'qwen',
  minimax: 'minimax',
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
