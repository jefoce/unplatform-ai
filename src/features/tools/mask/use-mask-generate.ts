'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { toastError } from '@/lib/notify'

import { closeMaskEditor, type MaskEditorRequest } from './mask-editor-store'
import { encodeMask } from './mask-encode'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskGenerateParams {
  request: MaskEditorRequest | null
  target: MaskEditorTarget | null
  masks: Uint8Array[]
  hasContent: boolean
}

export interface MaskGenerateState {
  isGeneratorMode: boolean
  generateReason: string | null
  canGenerate: boolean
  isGenerating: boolean
  onGenerate: () => void
}

/**
 * Generate action for the image generator mask mode. Null outside that mode.
 */
export function useMaskGenerate(params: UseMaskGenerateParams): MaskGenerateState {
  const { request, target, masks, hasContent } = params
  const generate = request?.generate ?? null
  const [isGenerating, setIsGenerating] = useState(false)

  const isGeneratorMode = !isNil(generate)
  const generateReason = generate?.reason ?? null

  const canGenerate =
    !isNil(generate) && isNil(generateReason) && hasContent && !isGenerating && !isNil(target)

  const onGenerate = () => {
    if (!canGenerate || isNil(generate) || isNil(target)) {
      return
    }

    setIsGenerating(true)

    void Promise.all(
      masks.map((mask) => {
        return encodeMask({ mask, width: target.width, height: target.height })
      }),
    )
      .then((pngs) => {
        generate.onGenerate(pngs)
        closeMaskEditor()
      })
      .catch(toastError)
      .finally(() => {
        setIsGenerating(false)
      })
  }

  return { isGeneratorMode, generateReason, canGenerate, isGenerating, onGenerate }
}
