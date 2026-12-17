'use client'

import { isNil } from 'lodash-es'

import { toastError } from '@/lib/notify'

import { encodeMask } from './mask-encode'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskExportParams {
  target: MaskEditorTarget | null
  mask: Uint8Array | null
  hasContent: boolean
}

export interface MaskExportState {
  canExport: boolean
  onExport: () => void
}

function downloadMask(dataUrl: string, label: string): void {
  const name = label
    .replaceAll(/[\\/:*?"<>|]/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()

  const anchor = document.createElement('a')

  anchor.href = dataUrl
  anchor.download = `${name}.png`
  anchor.click()
}

export function useMaskExport(params: UseMaskExportParams): MaskExportState {
  const { target, mask, hasContent } = params

  const onExport = () => {
    if (isNil(target) || isNil(mask)) {
      return
    }

    void encodeMask({ mask, width: target.width, height: target.height })
      .then((dataUrl) => {
        downloadMask(dataUrl, target.label)
      })
      .catch((error: unknown) => {
        toastError(error)
      })
  }

  return { canExport: hasContent && !isNil(mask), onExport }
}
