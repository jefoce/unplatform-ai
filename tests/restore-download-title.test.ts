import { describe, expect, it } from 'vitest'

import {
  RESTORE_KINDS,
  RESTORE_MODEL_IDS,
  restoreDownloadTitle,
  restoreTitleForKind,
} from '@/core/tools/restore'

describe('restore download title', () => {
  it('names the Faces option for the restorer pack', () => {
    expect(restoreDownloadTitle(['gfpgan-1-4'])).toBe('Download Faces model?')
  })

  it('names the Faces option when only the detector pack is missing', () => {
    expect(restoreDownloadTitle(['yunet'])).toBe('Download Faces model?')
  })

  it('names the Denoise option for the denoiser pack', () => {
    expect(restoreDownloadTitle(['nafnet-sidd'])).toBe('Download Denoise model?')
  })

  it('names the Colorize option for the colorizer pack', () => {
    expect(restoreDownloadTitle(['ddcolor-tiny'])).toBe('Download Colorize model?')
  })

  it('returns null for packs no Restore option owns', () => {
    expect(restoreDownloadTitle(['realesr-x4v3'])).toBeNull()
  })

  it('names one Restore option without model ids', () => {
    expect(restoreTitleForKind('faces')).toBe('Download Faces model?')
  })

  it('derives the kind for every listed restore model id', () => {
    for (const kind of RESTORE_KINDS) {
      for (const id of RESTORE_MODEL_IDS[kind]) {
        expect(restoreDownloadTitle([id])).toBe(restoreTitleForKind(kind))
      }
    }
  })
})
