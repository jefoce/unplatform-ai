import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { copyRunTempFile } from '../../jobs/tool-run-outputs'

interface CopyOutputParams {
  source: string
  runId: string
  tempRoot?: string
}

/**
 * Places the encoded clip in the run temp folder, or under a caller root.
 */
export async function copyOutput(params: CopyOutputParams): Promise<string> {
  const { source, runId, tempRoot } = params

  if (isNil(tempRoot)) {
    return copyRunTempFile({ recordId: runId, source })
  }

  return copyToRoot({ source, root: tempRoot, runId })
}

interface CopyToRootParams {
  source: string
  root: string
  runId: string
}

async function copyToRoot(params: CopyToRootParams): Promise<string> {
  const { source, root, runId } = params
  const target = path.join(root, `${runId}${path.extname(source)}`)

  await fs.mkdir(root, { recursive: true })
  await fs.copyFile(source, target)

  return target
}
