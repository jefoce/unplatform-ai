import { isNil } from 'lodash-es'

import type { ProviderKindId } from './providers/types'
import type { RecordSource } from './schemas/record-source'

export interface RecordSourcePreset {
  title: string
}

export interface RecordSourceRecord {
  provider: ProviderKindId
  preset: RecordSourcePreset
  source?: RecordSource
}

export interface SnapshotTitleRecord {
  preset: RecordSourcePreset
  presetSnapshot?: RecordSourcePreset
}

interface DisplayNameInput {
  prompt: string
}

export interface DisplayNameRecord {
  id: string
  preset: RecordSourcePreset
  input: DisplayNameInput
}

const RAW_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Longest prompt excerpt used as a record name when its title is a raw id.
 */
const SOURCE_NAME_PROMPT_MAX = 60

/**
 * True for a record id or an id-shaped title stored by an old record.
 */
export function isRawId(text: string): boolean {
  return RAW_ID_PATTERN.test(text)
}

/**
 * Title the record showed at create time, before its preset could leave the catalog.
 */
export function snapshotTitle(record: SnapshotTitleRecord): string {
  return record.presetSnapshot?.title ?? record.preset.title
}

/**
 * Name a history card shows, with a prompt excerpt when the title is an id.
 */
export function displayNameOf(record: DisplayNameRecord): string {
  const title = record.preset.title.trim()

  if (title !== '' && !isRawId(title)) {
    return title
  }

  const prompt = record.input.prompt.trim().replaceAll(/\s+/g, ' ')

  if (prompt !== '') {
    return prompt.slice(0, SOURCE_NAME_PROMPT_MAX)
  }

  return 'the source'
}

export function recordSource(record: RecordSourceRecord): RecordSource {
  if (record.source) {
    return record.source
  }

  return {
    kind: record.provider,
    instanceId: 'openrouter',
    badge: null,
    presetTitle: record.preset.title,
    workflowName: null,
    endpointLabel: null,
    local: false,
  }
}

/** `[CU1] Title`, or the plain title without a badge. */
export function sourceTitle(source: RecordSource): string {
  if (isNil(source.badge)) {
    return source.presetTitle
  }

  return `[${source.badge}] ${source.presetTitle}`
}
