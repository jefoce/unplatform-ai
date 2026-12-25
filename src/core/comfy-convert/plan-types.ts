import { type Closure } from './closure'
import { type FlatGraph, type FlatNode, type ModeOverrides } from './flat-graph'
import { type BundleChoice, type FrameRule, type MediaKind } from './node-table'
import type { DurationRange } from './plan-duration'
import { type Target } from './trace'

type QuestionKind =
  'models' | 'result' | 'choice' | 'prompt' | 'extras' | 'input' | 'role' | 'length'

export interface QuestionOption {
  value: string
  label: string
}

/** One line on the check screen. The default is what happens when the user just presses Create. */
export interface Question {
  id: string
  kind: QuestionKind

  /** Empty for a question about the whole workflow. */
  model: string
  text: string
  options: QuestionOption[]
  isMulti: boolean
  defaults: string[]
}

export type Answers = Readonly<Record<string, readonly string[]>>

export const MEDIA_ROLES = ['reference', 'start', 'end'] as const

export type MediaRole = (typeof MEDIA_ROLES)[number]

export interface MediaPlan {
  flat: FlatNode
  kind: MediaKind
  role: MediaRole
}

export const LENGTH_UNITS = ['seconds', 'frames'] as const

export type LengthUnit = (typeof LENGTH_UNITS)[number]

/** What the node accepts, in its own unit. Null when it does not say. */
interface LengthLimits {
  unit: LengthUnit
  min: number | null
  max: number | null

  /** Seconds between two accepted lengths. Frame steps are part of the frame rule. */
  step: number | null
}

export interface LengthPlan {
  target: Target
  unit: LengthUnit

  /** The box takes seconds with a decimal point. */
  isDecimal: boolean

  /** A formula sits between the box and the node. */
  hasFormula: boolean
  value: number
  frames: FrameRule
  limits: LengthLimits
}

/** @internal */
export const MODEL_ROLES = ['generate', 'upscale', 'interpolate', 'remove_background'] as const

export type ModelRole = (typeof MODEL_ROLES)[number]

interface PictureSize {
  width: number
  height: number
}

export interface ModelPlan {
  id: string
  name: string
  kind: 'image' | 'video'
  output: FlatNode

  /** Which output of a private bundle is the result. Null when the save node gets it directly. */
  bundle: BundleChoice | null

  /** True when the pipeline only edits a file: sharpen, upscale, trim. */
  isUtility: boolean

  /** Where the app shows it: next to the models, or as a tool for finished files. */
  role: ModelRole
  isSelected: boolean

  /** Reason this pipeline cannot become a model. */
  blocked: string | null
  modes: ModeOverrides
  closure: Closure

  /** Boxes that all get the prompt from the app. */
  prompts: Target[]
  negative: Target | null
  media: MediaPlan[]
  splitters: FlatNode[]
  width: Target[]
  height: Target[]
  size: PictureSize | null
  length: LengthPlan | null

  /** The lengths the app offers. Set together with the frame rate. */
  duration: DurationRange
  fpsTargets: Target[]
  fps: number
  seeds: Target[]
  notes: string[]
}

export interface WorkflowPlan {
  models: ModelPlan[]

  /** Things about the whole file the user should know. */
  warnings: string[]
  questions: Question[]
}

export interface PlanParams {
  graph: FlatGraph
  fileName: string
  answers: Answers
}

export interface Cluster {
  outputs: FlatNode[]

  /** All nodes run, because the author saved this part switched off. */
  isSavedOff: boolean
}

export interface PlanModelParams extends PlanParams {
  cluster: Cluster
  questions: Question[]
}

export interface ModelContext extends PlanModelParams {
  id: string
  output: FlatNode

  /** Things the user should know, shown under the model. */
  notes: string[]
}

/** The answer the user gave, or the default. Adds the question to the list. */
export function ask(context: ModelContext, question: Omit<Question, 'model'>): readonly string[] {
  context.questions.push({ ...question, model: context.id })

  return context.answers[question.id] ?? question.defaults
}
