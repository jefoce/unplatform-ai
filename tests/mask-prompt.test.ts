import { describe, expect, it } from 'vitest'

import {
  areaPromptLine,
  type AreaPromptLineParams,
  buildMaskPrompt,
  type MaskPromptArea,
  type MaskPromptParams,
  type MaskPromptRef,
} from '@/core/mask/prompt'

const area: MaskPromptArea = {
  number: 1,
  rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
  refId: 'ref-1',
}

const refs: MaskPromptRef[] = [{ id: 'ref-1', label: 'Image 2', versionId: null }]

const lineParams: AreaPromptLineParams = {
  area,
  transport: 'guide',
  refs,
  labelTemplate: '<{kind}_{n}>',
}

const promptParams: MaskPromptParams = {
  transport: 'guide',
  areas: [area],
  refs,
  labelTemplate: '<{kind}_{n}>',
  userText: 'Keep the background.',
}

describe('mask prompt contract', () => {
  it('has TODO bodies', () => {
    expect(() => {
      return areaPromptLine(lineParams)
    }).toThrow('TODO areaPromptLine')

    expect(() => {
      return buildMaskPrompt(promptParams)
    }).toThrow('TODO buildMaskPrompt')
  })
})
