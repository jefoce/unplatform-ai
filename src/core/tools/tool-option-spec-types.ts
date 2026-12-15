import type { ToolInputs } from './tool-inputs'

export type ToolOptionValue = number | string

export interface ToolOptionChoice {
  value: string
  label: string
  chipLabel: string
  detail: string
}

export interface ToolChoiceSpec {
  kind: 'choice'
  id: 'scale' | 'kind' | 'mode' | 'edge' | 'detail' | 'invert'
  label: string
  protocolName: string | null
  choices: readonly ToolOptionChoice[]
  defaultValue: string
  inputValue: (inputs: ToolInputs) => string
  inputPatch: (value: string) => Record<string, unknown>
  protocolValue: (value: string) => string
  choiceFromProtocol: (value: string) => string | null
}

export interface ToolNumberSpec {
  kind: 'number'
  id: 'strength' | 'focus'
  label: string
  protocolName: string | null
  min: number
  max: number
  step: number
  defaultValue: number | null
  inputValue: (inputs: ToolInputs) => number | null
  inputPatch: (value: number) => Record<string, unknown>
}

export type ToolOptionSpec = ToolChoiceSpec | ToolNumberSpec

export interface ResolvedToolChoice extends ToolOptionChoice {
  protocolValue: string
}

export interface ToolNumberRange {
  min: number
  max: number
  step: number
  defaultValue: number | null
}
