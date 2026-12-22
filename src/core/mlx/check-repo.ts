import { isEmpty, isNil } from 'lodash-es'

import type { MlxRepoCheck, MlxRepoMatch } from './check-types'
import type { MlxLayout } from './mlx-layouts'
import { withoutSpareFiles } from './repo-evidence'
import type { RepoFacts, RepoFile } from './repo-facts'
import {
  findLayout,
  type Refusal,
  refuseFormat,
  refuseLayout,
  refuseUnknown,
} from './repo-refusals'

const GB = 1e9

/** Share of unified memory a model may use. Estimate of the macOS GPU limit. */
const MEMORY_LIMIT_SHARE = 0.75
const MEMORY_TIGHT_SHARE = 0.55

/** Room for latents and VAE work on top of the weights. Estimate. */
const WORKING_BYTES = 3 * GB

const DOWNLOAD_PATTERN = /\.(?:safetensors|json|jinja)$|(?:^|\/)merges\.txt$|^(?:LICENSE|NOTICE)/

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

  const match = matchOf(facts, layout)

  if (match.memoryBytes > memoryBytes * MEMORY_LIMIT_SHARE) {
    return {
      ...refuse({
        facts,
        refusal: 'memory',
        reason: `Needs about ${gb(match.memoryBytes)} for the model alone. This Mac has ${gb(memoryBytes)} in total.`,
      }),
      match,
    }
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
    match,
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
    match: null,
  }
}

function matchOf(facts: RepoFacts, layout: MlxLayout): MlxRepoMatch {
  const files = withoutSpareFiles(facts.files).filter((file) => {
    return DOWNLOAD_PATTERN.test(file.path)
  })

  const companion = layout.companion ?? null

  return {
    layoutId: layout.id,
    title: layout.title,
    kind: layout.kind,
    runtime: layout.runtime,
    isHidden: layout.kind === 'audio',
    files,
    companion,
    downloadBytes: sumBytes(files) + (companion?.bytes ?? 0),
    memoryBytes: memoryOf(files, layout),
  }
}

function memoryOf(files: readonly RepoFile[], layout: MlxLayout): number {
  const weights = files.filter((file) => {
    return file.path.endsWith('.safetensors')
  })

  if (!layout.isStaged) {
    return sumBytes(weights) + WORKING_BYTES
  }

  const isStage = (file: RepoFile): boolean => {
    return /^(?:transformer|connector)[.-]/.test(file.path)
  }

  // The prompt stage holds the companion encoder and the connector together.
  const stageBytes = weights.filter(isStage).map((file) => {
    if (!file.path.startsWith('connector')) {
      return file.bytes
    }

    return file.bytes + (layout.companion?.bytes ?? 0)
  })

  const others = weights.filter((file) => {
    return !isStage(file)
  })

  return Math.max(0, ...stageBytes) + sumBytes(others) + WORKING_BYTES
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

  if (match.memoryBytes > memoryBytes * MEMORY_TIGHT_SHARE) {
    limits.push(`Needs about ${gb(match.memoryBytes)} of memory. Close other apps first.`)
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
    limits.push(`The original license restricts use (${layout.sourceLicense}). Read it first.`)
  } else if (hasRestrictedLicense(facts)) {
    limits.push('The license restricts use. Read it before you download.')
  }

  return limits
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
