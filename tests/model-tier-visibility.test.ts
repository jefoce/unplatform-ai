import { describe, expect, it } from 'vitest'

import { MODEL_TIER_IDS_BY_ROLE, type ModelRole } from '@/core/models/model-constants'
import { findBuiltinModel } from '@/server/models/manifest'

// Smooth motion names its one built-in pack Balanced so the UI can show a tier.
const UNTIERED_ROLES: ModelRole[] = ['face_detect', 'depth', 'lip_sync', 'text_to_speech']

describe('model tier visibility', () => {
  it('lists the tier ids each role shows', () => {
    expect(MODEL_TIER_IDS_BY_ROLE.upscale).toEqual(['fast', 'quality', 'anime'])
    expect(MODEL_TIER_IDS_BY_ROLE.matting).toEqual(['fast', 'balanced', 'quality'])
    expect(MODEL_TIER_IDS_BY_ROLE.segment).toEqual(['fast', 'balanced'])
    expect(MODEL_TIER_IDS_BY_ROLE.restore).toEqual(['faces', 'denoise', 'colorize'])
    expect(MODEL_TIER_IDS_BY_ROLE.clean_up).toEqual(['fast', 'quality'])
    expect(MODEL_TIER_IDS_BY_ROLE.interpolate).toEqual(['balanced'])

    for (const role of UNTIERED_ROLES) {
      expect(MODEL_TIER_IDS_BY_ROLE[role]).toEqual([])
    }
  })

  it('finds the built-in model for each tool role', () => {
    const models = [
      { id: 'migan-512', role: 'clean_up' },
      { id: 'lama-fp32', role: 'clean_up' },
      { id: 'gfpgan-1-4', role: 'restore' },
      { id: 'nafnet-sidd', role: 'restore' },
      { id: 'ddcolor-tiny', role: 'restore' },
      { id: 'yunet', role: 'face_detect' },
      { id: 'rife-4', role: 'interpolate' },
      { id: 'upscale-quality', role: 'upscale' },
      { id: 'depth-anything-3-small', role: 'depth' },
      { id: 'wav2arkit', role: 'lip_sync' },
      { id: 'supertonic-3', role: 'text_to_speech' },
    ]

    for (const entry of models) {
      expect(findBuiltinModel(entry.id)?.role).toBe(entry.role)
    }
  })
})
