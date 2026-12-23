import 'server-only'

import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

const COMMAND_TIMEOUT_MS = 3000
const LDCONFIG_MAX_BUFFER = 1024 * 1024
const CUDA_12_LIBRARIES = ['libcudart.so.12', 'libcublas.so.12', 'libcublasLt.so.12'] as const
const CUDNN_9_LIBRARIES = ['libcudnn.so.9'] as const
const KNOWN_LIB_DIRS = ['/usr/local/cuda/lib64', '/usr/lib/x86_64-linux-gnu'] as const

/**
 * True when an NVIDIA driver is present, by procfs or by nvidia-smi.
 */
export async function detectNvidiaDriver(): Promise<boolean> {
  if (await pathExists('/proc/driver/nvidia')) {
    return true
  }

  return commandSucceeds('nvidia-smi', ['-L'])
}

/**
 * CUDA 12 loader libraries needed by the provider.
 */
export async function detectCuda12(): Promise<boolean> {
  const names = await loaderLibraryNames()

  return librariesPresent(names, CUDA_12_LIBRARIES)
}

/**
 * cuDNN 9 loader library needed by the CUDA provider.
 */
export async function detectCudnn9(): Promise<boolean> {
  const names = await loaderLibraryNames()

  return librariesPresent(names, CUDNN_9_LIBRARIES)
}

async function loaderLibraryNames(): Promise<Set<string>> {
  const names = new Set<string>()
  const cache = await commandOutput('ldconfig', ['-p'])

  for (const line of cache.split(/\r?\n/)) {
    addCacheLine(names, line)
  }

  for (const dir of await libraryDirs()) {
    const entries = await fs.readdir(dir).catch(() => {
      return [] as string[]
    })

    for (const entry of entries) {
      names.add(entry)
    }
  }

  return names
}

function addCacheLine(names: Set<string>, line: string): void {
  const tokens = line
    .trim()
    .split(/\s+/)
    .filter((token) => {
      return token !== ''
    })

  const first = tokens[0]

  if (!isNil(first)) {
    names.add(first)
  }

  const arrow = tokens.indexOf('=>')

  if (arrow !== -1) {
    const target = tokens[arrow + 1]

    if (!isNil(target)) {
      names.add(path.basename(target))
    }
  }
}

async function libraryDirs(): Promise<string[]> {
  const dirs = new Set<string>(KNOWN_LIB_DIRS)

  const local = await fs.readdir('/usr/local').catch(() => {
    return [] as string[]
  })

  for (const name of local) {
    if (name.startsWith('cuda-12')) {
      dirs.add(path.join('/usr/local', name, 'lib64'))
    }
  }

  return [...dirs]
}

function librariesPresent(found: ReadonlySet<string>, required: readonly string[]): boolean {
  const names = [...found]

  return required.every((name) => {
    return names.some((candidate) => {
      return candidate === name || candidate.startsWith(`${name}.`)
    })
  })
}

function commandSucceeds(command: string, args: readonly string[]): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(command, [...args], { timeout: COMMAND_TIMEOUT_MS }, (error) => {
      resolve(isNil(error))
    })
  })
}

function commandOutput(command: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      command,
      [...args],
      { timeout: COMMAND_TIMEOUT_MS, maxBuffer: LDCONFIG_MAX_BUFFER },
      (error, stdout) => {
        if (isNil(error)) {
          resolve(stdout)

          return
        }

        resolve('')
      },
    )
  })
}

async function pathExists(target: string): Promise<boolean> {
  return fs.stat(target).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}
