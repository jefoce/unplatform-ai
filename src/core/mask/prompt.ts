import type { MaskAreaRect } from './areas'
import type { MaskTransport } from './transport'

export interface MaskPromptRef {
  id: string
  label: string
  versionId: string | null
}

export interface MaskPromptArea {
  number: number
  rect: MaskAreaRect
  refId: string | null
}

export interface AreaPromptLineParams {
  area: MaskPromptArea
  transport: MaskTransport
  refs: MaskPromptRef[]
  labelTemplate: string
}

export interface MaskPromptParams {
  transport: MaskTransport
  areas: MaskPromptArea[]
  refs: MaskPromptRef[]
  labelTemplate: string
  userText: string
}

export interface MaskPromptResult {
  prompt: string
  areaLines: string[]
}

export function areaPromptLine(_params: AreaPromptLineParams): string {
  throw new Error('TODO areaPromptLine')
}

export function buildMaskPrompt(_params: MaskPromptParams): MaskPromptResult {
  throw new Error('TODO buildMaskPrompt')
}
