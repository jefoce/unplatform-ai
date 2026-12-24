import type { MlxCompanion, MlxModelKind, MlxRuntime } from './mlx-layouts'
import type { RepoFile, RepoLicense } from './repo-facts'

export const MLX_CHECK_RESULTS = ['works', 'limited', 'unsupported'] as const

type MlxCheckResult = (typeof MLX_CHECK_RESULTS)[number]

export const MLX_REFUSALS = [
  'not-found',
  'gated',
  'no-weights',
  'not-mlx',
  'wrong-task',
  'other-layout',
  'no-runner',
  'incomplete',
  'memory',
] as const

export type MlxRefusal = (typeof MLX_REFUSALS)[number]

/** A repo the pinned engine can load. The files are what a download would fetch. */
export interface MlxRepoMatch {
  layoutId: string
  title: string

  /** Original model, which decides variant, steps and inputs. */
  base: string
  kind: MlxModelKind
  runtime: MlxRuntime
  companion: MlxCompanion | null

  /** Audio runs in the engine, and the UI does not offer it yet. */
  isHidden: boolean

  /** False for a layout the engine will load but has no runner for yet. */
  isRunnable: boolean
  files: readonly RepoFile[]
  downloadBytes: number

  /** Estimate from file sizes, not a measurement. */
  memoryBytes: number
}

/** Files to fetch when nothing proves that the engine loads the repo. */
export interface MlxRepoFallback {
  files: readonly RepoFile[]
  downloadBytes: number

  /** Our best guess of how to run it. Null when there is none. */
  base: string | null
}

export interface MlxRepoCheck {
  repoId: string
  revision: string | null
  result: MlxCheckResult
  refusal: MlxRefusal | null
  reason: string | null
  limits: readonly string[]
  license: RepoLicense | null

  /** The author asks the user to agree to terms before the files open. */
  isGated: boolean
  match: MlxRepoMatch | null
  fallback: MlxRepoFallback | null

  /** Name of a model on this Mac with the same weights. */
  installedAs: string | null
}
