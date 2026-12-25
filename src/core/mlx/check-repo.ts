import { isEmpty, isNil } from 'lodash-es'

import { baseNamesOf } from './base-models'
import type { MlxRepoCheck, MlxRepoMatch } from './check-types'
import { estimateMlxMemoryBytes, isH3Base } from './memory'
import type { MlxLayout } from './mlx-layouts'
import { isRunnableBase, runnableBase } from './model-options'
import { withoutSpareFiles } from './repo-evidence'
import type { RepoFacts, RepoFile } from './repo-facts'
import { fallbackOf } from './repo-fallback'
import { isDownloadable } from './repo-files'
import {
  findClosedLayout,
  findLayout,
  type Refusal,
  refuseFormat,
  refuseLayout,
  refuseUnknown,
} from './repo-refusals'
import { canStreamRun } from './streaming'

const GB = 1e9

/** Share of unified memory a model may use. Estimate of the macOS GPU limit. */
const MEMORY_LIMIT_SHARE = 0.75
const MEMORY_TIGHT_SHARE = 0.55

/** Room for latents and VAE work on top of the weights. Estimate. */
const WORKING_BYTES = 3 * GB

/** What most people draw first. A larger one needs more, and the tab says so then. */
const FIRST_IMAGE = {
  kind: 'image',
  width: 1024,
  height: 1024,
  seconds: null,
  hasReferences: false,
  adapterBytes: 0,
  decoder: null,
  isEnlarged: false,
  isH3: false,
  isStreamed: false,
} as const

const NO_RUNNER_REASON = 'The layout is known, but the engine has nothing that runs this model yet.'

const FIRST_VIDEO = { ...FIRST_IMAGE, kind: 'video', width: 832, height: 480, seconds: 5 } as const

const STREAMS_TEXT = 'it reads the model from the SSD while it runs. That can take longer.'
const SWAPS_TEXT = 'it will use swap: slow, and it wears the SSD.'

interface CheckRepoParams {
  facts: RepoFacts
  memoryBytes: number
}

/**
 * Decides from repo facts alone if the pinned engine can load a repo.
 * Tags only claim a format. File names and tensor names have to prove the layout.
 */
export function checkRepo(params: CheckRepoParams): MlxRepoCheck {
  const { facts, memoryBytes } = params
  const closedLayout = findClosedLayout(facts)

  if (!isNil(closedLayout)) {
    return accept({ facts, layout: closedLayout, memoryBytes })
  }

  const formatRefusal = refuseFormat(facts)

  if (!isNil(formatRefusal)) {
    return refuse({ facts, ...formatRefusal })
  }

  const layout = findLayout(facts)

  if (isNil(layout)) {
    return refuse({ facts, ...refuseUnknown(facts) })
  }

  const layoutRefusal = refuseLayout(facts, layout)

  if (!isNil(layoutRefusal)) {
    return refuse({ facts, ...layoutRefusal })
  }

  return accept({ facts, layout, memoryBytes })
}

interface AcceptParams {
  facts: RepoFacts
  layout: MlxLayout
  memoryBytes: number
}

/** The engine can load the repo. Memory and limits decide the rest. */
function accept(params: AcceptParams): MlxRepoCheck {
  const { facts, layout, memoryBytes } = params
  const match = matchOf(facts, layout)

  if (!match.isRunnable) {
    return { ...refuse({ facts, refusal: 'no-runner', reason: NO_RUNNER_REASON }), match }
  }

  const limits = limitsOf({ facts, layout, match, memoryBytes })
  const hasNoLimits = isEmpty(limits)
  const result = hasNoLimits ? 'works' : 'limited'

  return {
    repoId: facts.repoId,
    revision: facts.revision,
    result,
    refusal: null,
    reason: null,
    limits,
    license: facts.license,
    isGated: facts.isGated,
    match,
    fallback: fallbackOf(facts),
    installedAs: null,
  }
}

interface RefuseParams extends Refusal {
  facts: RepoFacts
}

function refuse(params: RefuseParams): MlxRepoCheck {
  const { facts, refusal, reason } = params

  return {
    repoId: facts.repoId,
    revision: facts.revision,
    result: 'unsupported',
    refusal,
    reason,
    limits: [],
    license: facts.license,
    isGated: facts.isGated,
    match: null,
    fallback: fallbackOf(facts),
    installedAs: null,
  }
}

function matchOf(facts: RepoFacts, layout: MlxLayout): MlxRepoMatch {
  const files = withoutSpareFiles(facts.files).filter((file) => {
    return isDownloadable(file.path)
  })

  const companion = layout.companion ?? null
  const base = runnableBase(baseNamesOf(facts)) ?? layout.defaultBase

  return {
    layoutId: layout.id,
    title: layout.title,
    base,
    kind: layout.kind,
    runtime: layout.runtime,
    isHidden: layout.kind === 'audio',
    isRunnable: isRunnableBase(base),
    files,
    companion,
    downloadBytes: sumBytes(files) + (companion?.bytes ?? 0),
    memoryBytes: memoryOf({ files, layout, base }),
  }
}

interface MemoryParams {
  files: readonly RepoFile[]
  layout: MlxLayout
  base: string
}

function memoryOf(params: MemoryParams): number {
  const { files, layout, base } = params

  const weights = files.filter((file) => {
    return file.path.endsWith('.safetensors')
  })

  if (layout.kind === 'image') {
    return estimateMlxMemoryBytes({
      ...FIRST_IMAGE,
      base,
      weightsBytes: sumBytes(weights) + (layout.companion?.bytes ?? 0),
    })
  }

  if (!layout.isStaged) {
    return sumBytes(weights) + WORKING_BYTES
  }

  const stages = { transformer: 0, prompt: layout.companion?.bytes ?? 0 }
  let sharedBytes = 0

  for (const file of weights) {
    if (/^transformer[/.-]/.test(file.path)) {
      stages.transformer += file.bytes
    } else if (/^(?:text_encoder|connector)[/.]/.test(file.path)) {
      stages.prompt += file.bytes
    } else {
      sharedBytes += file.bytes
    }
  }

  return Math.max(stages.transformer, stages.prompt) + sharedBytes + WORKING_BYTES
}

interface LimitsParams {
  facts: RepoFacts
  layout: MlxLayout
  match: MlxRepoMatch
  memoryBytes: number
}

function limitsOf(params: LimitsParams): string[] {
  const { facts, layout, match, memoryBytes } = params
  const limits: string[] = []

  const limitBytes = memoryBytes * MEMORY_LIMIT_SHARE

  if (match.memoryBytes > limitBytes) {
    const canFit = firstRunFits(match, limitBytes)
    const outcome = canFit ? STREAMS_TEXT : SWAPS_TEXT

    limits.push(
      `Needs about ${gb(match.memoryBytes)} of memory. This Mac has ${gb(memoryBytes)}, so ${outcome}`,
    )
  } else if (match.memoryBytes > memoryBytes * MEMORY_TIGHT_SHARE) {
    limits.push(`Needs about ${gb(match.memoryBytes)} of memory. Close other apps first.`)
  }

  if (isEmpty(facts.headers)) {
    limits.push(
      'The files open after you agree to the terms of the author, so they were not checked yet.',
    )
  }

  if (!isNil(layout.companion)) {
    limits.push(
      `Also downloads its text encoder (${gb(layout.companion.bytes)}), shared by all ${layout.title} models.`,
    )
  }

  if (hasEditBase(facts)) {
    limits.push('Edits images only. Needs a reference image.')
  }

  if (!isNil(layout.sourceLicense)) {
    limits.push(
      layout.licenseNote ?? `The original license restricts use (${layout.sourceLicense}).`,
    )
  } else if (hasRestrictedLicense(facts)) {
    limits.push('The license restricts use. Read it before you download.')
  }

  return limits
}

/** Whether a first run fits when the engine reads the layers from the disk. */
function firstRunFits(match: MlxRepoMatch, limitBytes: number): boolean {
  const { base, kind } = match
  const first = kind === 'video' ? FIRST_VIDEO : FIRST_IMAGE

  const shape = {
    ...first,
    base,
    weightsBytes: match.downloadBytes,
    isH3: isH3Base(base),
    isStreamed: true,
  }

  const canStream = canStreamRun({
    base,
    loadBits: null,
    isUnverified: false,
    hasReferenceModel: false,
  })

  return canStream && estimateMlxMemoryBytes(shape) <= limitBytes
}

function hasEditBase(facts: RepoFacts): boolean {
  return facts.tags.some((tag) => {
    return tag.startsWith('base_model:') && /-(?:edit|kontext)\b/i.test(tag)
  })
}

function hasRestrictedLicense(facts: RepoFacts): boolean {
  const { id } = facts.license

  return isNil(id) || id === 'other' || id === 'unknown' || id.includes('-nc')
}

function sumBytes(files: readonly RepoFile[]): number {
  return files.reduce((total, file) => {
    return total + file.bytes
  }, 0)
}

function gb(bytes: number): string {
  return `${Math.round(bytes / GB)} GB`
}
