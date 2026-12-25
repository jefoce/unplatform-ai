import 'server-only'

import { isNil } from 'lodash-es'

import { readEditStackStrict } from '../repos/edit-stacks'

/**
 * Whether a stack names this version after an append failed.
 * An append writes the stack first and the record summary after it, so it can fail with the
 * version already saved. An unreadable stack counts as saved: a spare file does no harm, a
 * version without its file is a lost result.
 */
export async function isVersionCommitted(recordId: string, versionId: string): Promise<boolean> {
  try {
    const stack = await readEditStackStrict(recordId)

    if (isNil(stack)) {
      return false
    }

    return stack.versions.some((version) => {
      return version.id === versionId
    })
  } catch {
    return true
  }
}
