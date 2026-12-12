import type { RecordPreset } from '../schemas/generation-record'
import type { ToolRecord } from '../schemas/tool-record'
import { toolKindForRole, toolRunLabel } from './tool-catalog'

/**
 * Preset a new item stores, titled like the placeholder it replaces.
 */
export function toolItemPreset(record: Pick<ToolRecord, 'role' | 'inputs'>): RecordPreset {
  const kind = toolKindForRole(record.role) ?? record.role

  return { id: kind, title: toolRunLabel(record.role, record.inputs), slug: kind }
}
