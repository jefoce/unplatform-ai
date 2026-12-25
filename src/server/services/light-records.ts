import 'server-only'

import { isNil, mapValues } from 'lodash-es'

import type { InputSnapshot } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'

interface WithSnapshot {
  inputsSnapshot?: InputSnapshot
}

/** Lists are polled, so they carry the hash of a 3D reference but not its whole scene. */
export function lightRecords<T extends WithSnapshot>(records: readonly T[]): T[] {
  return records.map((record) => {
    if (isNil(record.inputsSnapshot)) {
      return record
    }

    return { ...record, inputsSnapshot: mapValues(record.inputsSnapshot, withoutSettings) }
  })
}

export function lightUploads(uploads: readonly UploadItem[]): UploadItem[] {
  return uploads.map(withoutSettings)
}

function withoutSettings<T extends Pick<UploadItem, 'scene'>>(item: T): T {
  if (isNil(item.scene?.settings)) {
    return item
  }

  return { ...item, scene: { ...item.scene, settings: undefined } }
}
