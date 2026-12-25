import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EnginePack } from '@/core/engines/engine-pack'

import { renamePath } from '../fs/atomic-file'
import { removeTreeIn } from '../fs/remove-tree'
import {
  type CudaRuntimePlan,
  parseRuntimeMarker,
  type RuntimeMarker,
  runtimeMarkerText,
} from './cuda-runtime-plan'
import { EnginePackError } from './errors'

const PACKAGE_ENTRIES = ['package.json', 'dist', 'lib'] as const
const BINDING_FILE = 'onnxruntime_binding.node'

interface BuildOverlayParams {
  plan: CudaRuntimePlan
  pack: EnginePack
}

interface CopyEntriesParams {
  sourceRoot: string
  targetRoot: string
}

interface CopyFileParams {
  source: string
  target: string
}

interface ReplaceRuntimeDirParams {
  storageRoot: string
  target: string
  tempDir: string
  version: string
}

export async function buildOverlay(params: BuildOverlayParams): Promise<void> {
  const { plan, pack } = params

  await copyEntries({ sourceRoot: plan.appPackageRoot, targetRoot: plan.root })
  await copyEntries({ sourceRoot: plan.commonPackageRoot, targetRoot: plan.commonDir })
  await copyNativeFiles(params)
  await linkProviders(plan)
  await fs.writeFile(plan.markerPath, runtimeMarkerText(pack), { mode: 0o600 })
}

export async function isRuntimeCurrent(plan: CudaRuntimePlan, pack: EnginePack): Promise<boolean> {
  const raw = await fs.readFile(plan.markerPath, 'utf8').catch(() => {
    return null
  })

  if (isNil(raw)) {
    return false
  }

  const marker = parseRuntimeMarker(raw)

  if (isNil(marker)) {
    return false
  }

  if (!markerMatches(marker, pack)) {
    return false
  }

  if (!(await runtimeFilesExist(plan))) {
    return false
  }

  return providerLinksExist(plan)
}

export async function replaceRuntimeDir(params: ReplaceRuntimeDirParams): Promise<void> {
  const { storageRoot, target, tempDir, version } = params
  const runtimeRoot = path.join(storageRoot, 'runtime')
  const backup = path.join(path.dirname(target), `.${version}.old-${randomUUID()}`)
  const hasTarget = await pathExists(target)

  await removeTreeIn({ root: runtimeRoot, dir: backup })

  if (hasTarget) {
    await renamePath(target, backup)
  }

  try {
    await renamePath(tempDir, target)
  } catch (error) {
    if (hasTarget) {
      await renamePath(backup, target)
    }

    throw error
  }

  await removeTreeIn({ root: runtimeRoot, dir: backup }).catch(() => {})
}

function markerMatches(marker: RuntimeMarker, pack: EnginePack): boolean {
  if (marker.version !== pack.version) {
    return false
  }

  if (marker.platform !== 'linux' || marker.arch !== 'x64') {
    return false
  }

  if (marker.packSha256 !== pack.archiveSha256) {
    return false
  }

  return marker.files.join('\0') === pack.files.join('\0')
}

async function runtimeFilesExist(plan: CudaRuntimePlan): Promise<boolean> {
  if (!(await isFile(plan.indexJs)) || !(await isFile(path.join(plan.binDir, BINDING_FILE)))) {
    return false
  }

  return isFile(path.join(plan.commonDir, 'package.json'))
}

async function providerLinksExist(plan: CudaRuntimePlan): Promise<boolean> {
  for (const name of plan.providerFiles) {
    const link = await fs.lstat(path.join(plan.binDir, name)).catch(() => {
      return null
    })

    if (isNil(link) || !link.isSymbolicLink()) {
      return false
    }
  }

  return true
}

async function copyEntries(params: CopyEntriesParams): Promise<void> {
  const { sourceRoot, targetRoot } = params

  for (const entry of PACKAGE_ENTRIES) {
    const source = path.join(/*turbopackIgnore: true*/ sourceRoot, entry)

    if (!(await pathExists(source))) {
      continue
    }

    const target = path.join(/*turbopackIgnore: true*/ targetRoot, entry)

    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
    await fs.cp(source, target, { recursive: true })
  }
}

async function copyNativeFiles(params: BuildOverlayParams): Promise<void> {
  const { plan, pack } = params

  const entries = await fs.readdir(plan.appBinDir, { withFileTypes: true }).catch(() => {
    return []
  })

  const files = entries.filter((entry) => {
    return entry.isFile() && !entry.isSymbolicLink() && !pack.files.includes(entry.name)
  })

  if (
    !files.some((entry) => {
      return entry.name === BINDING_FILE
    })
  ) {
    throw new EnginePackError('file', `Bundled onnxruntime is missing ${BINDING_FILE}`)
  }

  await fs.mkdir(plan.binDir, { recursive: true, mode: 0o700 })

  for (const entry of files) {
    await copyOrLink({
      source: path.join(plan.appBinDir, entry.name),
      target: path.join(plan.binDir, entry.name),
    })
  }
}

async function linkProviders(plan: CudaRuntimePlan): Promise<void> {
  for (const name of plan.providerFiles) {
    const target = path.join(plan.binDir, name)
    const source = path.resolve(plan.packDir, name)

    await fs.symlink(source, target)
  }
}

async function copyOrLink(params: CopyFileParams): Promise<void> {
  const { source, target } = params

  try {
    await fs.link(source, target)

    return
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw error
    }
  }

  await fs.copyFile(source, target)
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

async function isFile(file: string): Promise<boolean> {
  const stats = await fs.stat(file).catch(() => {
    return null
  })

  return !isNil(stats) && stats.isFile()
}
