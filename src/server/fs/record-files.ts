import 'server-only'

import path from 'node:path'

import { listJsonFileNames, listJsonFileNamesStrict } from './json-file'
import { isUuid } from './media-ref'

function isRecordFileName(name: string): boolean {
  return isUuid(path.basename(name, '.json'))
}

/**
 * Names of `<uuid>.json` record files in one directory.
 * Side files are skipped.
 */
export async function listRecordFileNames(dir: string): Promise<string[]> {
  return (await listJsonFileNames(dir)).filter(isRecordFileName)
}

/** Like `listRecordFileNames`, but a directory that cannot be read throws. */
export async function listRecordFileNamesStrict(dir: string): Promise<string[]> {
  return (await listJsonFileNamesStrict(dir)).filter(isRecordFileName)
}
