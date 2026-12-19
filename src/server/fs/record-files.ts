import 'server-only'

import path from 'node:path'

import { listJsonFileNames } from './json-file'
import { isUuid } from './media-ref'

/**
 * Names of `<uuid>.json` record files in one directory.
 * Side files are skipped.
 */
export async function listRecordFileNames(dir: string): Promise<string[]> {
  const names = await listJsonFileNames(dir)

  return names.filter((name) => {
    return isUuid(path.basename(name, '.json'))
  })
}
