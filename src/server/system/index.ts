import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import type { Dict } from '@/core/utility-types'

import { HttpError } from '../errors'
import { globalState } from '../global-state'
import { STORAGE_ROOT } from '../paths'
import { darwin } from './darwin'
import { linux } from './linux'
import type { SystemAdapter } from './types'
import { win32 } from './win32'

class DialogBusyError extends HttpError {
  constructor() {
    super(409, 'A dialog is already open')
    this.name = 'DialogBusyError'
  }
}

const ADAPTERS: Dict<SystemAdapter> = { darwin, win32, linux }

const dialog = globalState('dialog', () => {
  return { open: false }
})

/** Returns the adapter for this OS, or the Linux fallback. */
export function getSystem(): SystemAdapter {
  const adapter = ADAPTERS[process.platform] ?? linux

  return {
    canChooseFiles: async () => {
      const canChooseFilesOverride = e2eCanChooseFiles()

      if (!isNil(canChooseFilesOverride)) {
        return canChooseFilesOverride
      }

      if (process.env.E2E === '1' && !isEmpty(await readE2EChooser())) {
        return true
      }

      return adapter.canChooseFiles()
    },
    chooseFiles: async (opts) => {
      if (process.env.E2E === '1') {
        const stub = await readE2EChooser()

        if (!isEmpty(stub)) {
          return stub
        }
      }

      return withDialog(() => {
        return adapter.chooseFiles(opts)
      })
    },
    chooseFolder: async (opts) => {
      const smokeFolder = process.env.UNPLATFORM_SMOKE_FOLDER

      if (!isNil(smokeFolder) && !isEmpty(smokeFolder)) {
        // A smoke run has no native dialog. Consume the env so the stub answers once.
        delete process.env.UNPLATFORM_SMOKE_FOLDER

        return smokeFolder
      }

      if (process.env.E2E === '1') {
        const stub = await readE2EChooser()

        if (!isEmpty(stub)) {
          return stub[0] ?? ''
        }
      }

      return withDialog(() => {
        return adapter.chooseFolder(opts)
      })
    },
    chooseSavePath: async (opts) => {
      if (process.env.E2E === '1') {
        const stub = await readE2EChooser()

        if (!isEmpty(stub)) {
          return stub[0] ?? null
        }
      }

      return withDialog(() => {
        return adapter.chooseSavePath(opts)
      })
    },
    reveal: (path) => {
      return adapter.reveal(path)
    },
  }
}

/**
 * Explicit file chooser capability for e2e, undefined keeps the stub file behavior.
 */
function e2eCanChooseFiles(): boolean | undefined {
  if (process.env.E2E !== '1') {
    return undefined
  }

  const value = process.env.E2E_CAN_CHOOSE_FILES?.trim()

  if (value === '1') {
    return true
  }

  if (value === '0') {
    return false
  }

  return undefined
}

/**
 * E2E chooser paths, one absolute path per line. Empty outside E2E or with no file.
 */
async function readE2EChooser(): Promise<string[]> {
  const text = await fs.readFile(path.join(STORAGE_ROOT, 'e2e-choose.txt'), 'utf8').catch(() => {
    return null
  })

  if (isNil(text)) {
    return []
  }

  return text
    .split(/\r?\n/)
    .map((line) => {
      return line.trim()
    })
    .filter((line) => {
      return !isEmpty(line)
    })
}

/** Serializes dialogs and maps killed commands to a timeout response. */
async function withDialog<T>(task: () => Promise<T>): Promise<T> {
  if (dialog.open) {
    throw new DialogBusyError()
  }

  dialog.open = true

  try {
    return await task()
  } catch (error) {
    if (isTimeout(error)) {
      throw new HttpError(504, 'Dialog timed out')
    }

    throw error
  } finally {
    dialog.open = false
  }
}

interface CommandTimeoutError {
  killed?: boolean
  code?: string
}

function isTimeout(error: unknown): boolean {
  const err = error as CommandTimeoutError

  return err.killed === true || err.code === 'ETIMEDOUT'
}
