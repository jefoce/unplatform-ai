import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-save-dialog-'))
const film = path.join(root, 'job.mp4')

const mocks = vi.hoisted(() => {
  return { choose: vi.fn(), exec: vi.fn() }
})

vi.mock('@/server/system', () => {
  return {
    getSystem: () => {
      return { chooseSavePath: mocks.choose }
    },
  }
})

vi.mock('@/server/editor/export-jobs', () => {
  return {
    exportFile: () => {
      return { file: film, name: 'Trip.mp4' }
    },
  }
})

vi.mock('node:child_process', async (original) => {
  return { ...(await original<object>()), execFile: mocks.exec }
})

const { saveExportWithDialog } = await import('@/server/editor/save-export')
const { darwin } = await import('@/server/system/darwin')
const { win32 } = await import('@/server/system/win32')

type Done = (error: Error | null, result?: { stdout: string; stderr: string }) => void

/** The last argument of `execFile` gets the answer. */
function answer(stdout: string): void {
  mocks.exec.mockImplementation((...args: unknown[]) => {
    const done = args.at(-1) as Done

    done(null, { stdout, stderr: '' })
  })
}

function script(): string {
  return (mocks.exec.mock.calls[0]?.[1] as string[]).join('\n')
}

beforeEach(async () => {
  vi.clearAllMocks()
  await fs.writeFile(film, 'film')
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('saving an export with the dialog of the system', () => {
  it('copies the file to the picked place and replaces what the dialog asked about', async () => {
    const target = path.join(root, 'Trip.mp4')

    await fs.writeFile(target, 'old')
    mocks.choose.mockResolvedValue(target)

    expect(await saveExportWithDialog('job')).toEqual({ isSaved: true })
    expect(mocks.choose.mock.calls[0]?.[0]).toMatchObject({ name: 'Trip.mp4' })
    expect(await fs.readFile(target, 'utf8')).toBe('film')
  })

  it('saves nothing when the dialog is canceled', async () => {
    mocks.choose.mockResolvedValue(null)

    expect(await saveExportWithDialog('job')).toEqual({ isSaved: false })
  })

  it('adds a missing extension, but never replaces a file the dialog did not ask about', async () => {
    const picked = path.join(root, 'Beach v1.2')

    mocks.choose.mockResolvedValue(picked)
    await saveExportWithDialog('job')
    expect(await fs.readFile(`${picked}.mp4`, 'utf8')).toBe('film')

    await fs.writeFile(`${picked}.mp4`, 'old')
    await expect(saveExportWithDialog('job')).rejects.toThrow('already exists')
    expect(await fs.readFile(`${picked}.mp4`, 'utf8')).toBe('old')
  })

  it('says so when the place cannot be written to', async () => {
    mocks.choose.mockResolvedValue(path.join(root, 'gone', 'Trip.mp4'))

    await expect(saveExportWithDialog('job')).rejects.toThrow('cannot write to that location')
  })
})

describe('the name in a dialog script', () => {
  it('stays text on a Mac', async () => {
    answer('/Users/me/A "b" .mp4\n')

    const picked = await darwin.chooseSavePath({ prompt: 'Save', name: 'A "b" & do.mp4' })

    expect(script()).toContain('default name "A \\"b\\" & do.mp4"')
    expect(picked).toBe('/Users/me/A "b" .mp4')
  })

  it('stays text on Windows, with curly quotes too', async () => {
    answer('')

    const picked = await win32.chooseSavePath({ prompt: 'Save', name: 'Mia\u2019s $(day).mp4' })

    expect((mocks.exec.mock.calls[0]?.[1] as string[]).at(-1)).toContain(
      "'Mia\u2019\u2019s $(day).mp4'",
    )

    expect(picked).toBeNull()
  })
})
