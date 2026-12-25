import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SystemAdapter } from '@/server/system/types'

const adapter = vi.hoisted(() => {
  return {
    canChooseFiles: vi.fn(async () => {
      return true
    }),
    chooseFiles: vi.fn(async () => {
      return ['/adapter/picked.png']
    }),
    chooseFolder: vi.fn(async () => {
      return null
    }),
    chooseSavePath: vi.fn(async () => {
      return null
    }),
    reveal: vi.fn(async () => {}),
  }
})

vi.mock('@/server/system/darwin', () => {
  return { darwin: adapter }
})

vi.mock('@/server/system/linux', () => {
  return { linux: adapter }
})

vi.mock('@/server/system/win32', () => {
  return { win32: adapter }
})

const ROOT = path.join(process.cwd(), '.cache', `system-choose-files-${process.pid}`)
const CHOOSE_FILE = path.join(ROOT, 'e2e-choose.txt')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_E2E = process.env.E2E
const PREVIOUS_CAN_CHOOSE_FILES = process.env.E2E_CAN_CHOOSE_FILES
const PREVIOUS_SMOKE_FOLDER = process.env.UNPLATFORM_SMOKE_FOLDER

const OPTS: Parameters<SystemAdapter['chooseFiles']>[0] = {
  kinds: ['image'],
  multiple: true,
  prompt: 'Choose media files',
}

const FOLDER_OPTS: Parameters<SystemAdapter['chooseFolder']>[0] = {
  prompt: 'Choose a folder',
}

process.env.STORAGE_ROOT = ROOT

let getSystem: () => SystemAdapter

beforeAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(ROOT, { recursive: true })
  getSystem = (await import('@/server/system')).getSystem
})

beforeEach(async () => {
  delete process.env.E2E
  delete process.env.E2E_CAN_CHOOSE_FILES
  delete process.env.UNPLATFORM_SMOKE_FOLDER
  await fs.rm(CHOOSE_FILE, { force: true })
  adapter.canChooseFiles.mockReset()
  adapter.canChooseFiles.mockResolvedValue(true)
  adapter.chooseFiles.mockClear()
  adapter.chooseFolder.mockClear()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (isNil(PREVIOUS_ROOT)) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }

  if (isNil(PREVIOUS_E2E)) {
    delete process.env.E2E
  } else {
    process.env.E2E = PREVIOUS_E2E
  }

  if (isNil(PREVIOUS_CAN_CHOOSE_FILES)) {
    delete process.env.E2E_CAN_CHOOSE_FILES
  } else {
    process.env.E2E_CAN_CHOOSE_FILES = PREVIOUS_CAN_CHOOSE_FILES
  }

  if (isNil(PREVIOUS_SMOKE_FOLDER)) {
    delete process.env.UNPLATFORM_SMOKE_FOLDER
  } else {
    process.env.UNPLATFORM_SMOKE_FOLDER = PREVIOUS_SMOKE_FOLDER
  }
})

describe('getSystem choose files', () => {
  it('honours the E2E capability override when the stub file is absent', async () => {
    process.env.E2E = '1'
    process.env.E2E_CAN_CHOOSE_FILES = '1'
    adapter.canChooseFiles.mockResolvedValueOnce(false)

    await expect(getSystem().canChooseFiles()).resolves.toBe(true)
    expect(adapter.canChooseFiles).not.toHaveBeenCalled()
  })

  it('turns the E2E capability off even when the stub file exists', async () => {
    await fs.writeFile(CHOOSE_FILE, `${path.join(ROOT, 'picked.png')}\n`)
    process.env.E2E = '1'
    process.env.E2E_CAN_CHOOSE_FILES = '0'

    await expect(getSystem().canChooseFiles()).resolves.toBe(false)
    expect(adapter.canChooseFiles).not.toHaveBeenCalled()
  })

  it('keeps the stub file behavior when the capability override is unset', async () => {
    await fs.writeFile(CHOOSE_FILE, `${path.join(ROOT, 'picked.png')}\n`)
    process.env.E2E = '1'
    adapter.canChooseFiles.mockResolvedValueOnce(false)

    await expect(getSystem().canChooseFiles()).resolves.toBe(true)
    expect(adapter.canChooseFiles).not.toHaveBeenCalled()
  })

  it('uses the adapter outside E2E even when the capability override is set', async () => {
    process.env.E2E_CAN_CHOOSE_FILES = '1'
    adapter.canChooseFiles.mockResolvedValueOnce(false)

    await expect(getSystem().canChooseFiles()).resolves.toBe(false)
    expect(adapter.canChooseFiles).toHaveBeenCalledTimes(1)
  })

  it('returns one path per non-blank line in E2E mode', async () => {
    const first = path.join(ROOT, 'first.png')
    const second = path.join(ROOT, 'second.png')

    await fs.writeFile(CHOOSE_FILE, `\n ${first} \n\n${second}\n`)
    process.env.E2E = '1'

    await expect(getSystem().chooseFiles(OPTS)).resolves.toEqual([first, second])
    expect(adapter.chooseFiles).not.toHaveBeenCalled()
  })

  it('ignores the stub file outside E2E and uses the adapter', async () => {
    await fs.writeFile(CHOOSE_FILE, `${path.join(ROOT, 'ignored.png')}\n`)

    await expect(getSystem().chooseFiles(OPTS)).resolves.toEqual(['/adapter/picked.png'])
    expect(adapter.chooseFiles).toHaveBeenCalledTimes(1)
  })
})

describe('getSystem choose folder', () => {
  it('returns the first stub folder in E2E mode', async () => {
    const folder = path.join(ROOT, 'picked-folder')

    await fs.writeFile(CHOOSE_FILE, `\n ${folder} \n`)
    process.env.E2E = '1'

    await expect(getSystem().chooseFolder(FOLDER_OPTS)).resolves.toBe(folder)
    expect(adapter.chooseFolder).not.toHaveBeenCalled()
  })

  it('ignores the stub file outside E2E and uses the adapter', async () => {
    await fs.writeFile(CHOOSE_FILE, `${path.join(ROOT, 'ignored-folder')}\n`)

    await expect(getSystem().chooseFolder(FOLDER_OPTS)).resolves.toBeNull()
    expect(adapter.chooseFolder).toHaveBeenCalledTimes(1)
  })

  it('returns the smoke folder once and consumes the env', async () => {
    const folder = path.join(ROOT, 'smoke-folder')

    process.env.UNPLATFORM_SMOKE_FOLDER = folder

    await expect(getSystem().chooseFolder(FOLDER_OPTS)).resolves.toBe(folder)
    expect(adapter.chooseFolder).not.toHaveBeenCalled()
    expect(process.env.UNPLATFORM_SMOKE_FOLDER).toBeUndefined()
  })
})
