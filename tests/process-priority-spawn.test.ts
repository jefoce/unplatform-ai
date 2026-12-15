import os from 'node:os'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  lowerProcessPriority,
  niceBinary,
  niceSpawnPlan,
} from '../src/server/tools/onnx/process-priority'

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('niceSpawnPlan', () => {
  it('wraps the command with nice on linux and macOS', () => {
    expect(
      niceSpawnPlan({
        command: '/usr/bin/node',
        args: ['engine.mjs'],
        platform: 'linux',
        mode: 'below',
        nicePath: '/usr/bin/nice',
      }),
    ).toEqual({
      command: '/usr/bin/nice',
      args: ['-n', String(BELOW_NORMAL), '/usr/bin/node', 'engine.mjs'],
      isWrapped: true,
    })

    expect(
      niceSpawnPlan({
        command: '/usr/bin/ffmpeg',
        args: ['-i', 'in.mp4', '-y', 'out.mp4'],
        platform: 'darwin',
        mode: 'below',
        nicePath: '/usr/bin/nice',
      }).isWrapped,
    ).toBe(true)
  })

  it('keeps a direct spawn on windows for process-wide priority', () => {
    expect(
      niceSpawnPlan({
        command: 'node.exe',
        args: ['engine.mjs'],
        platform: 'win32',
        mode: 'below',
        nicePath: '/usr/bin/nice',
      }),
    ).toEqual({ command: 'node.exe', args: ['engine.mjs'], isWrapped: false })
  })

  it('skips the wrapper when e2e forces normal priority', () => {
    expect(
      niceSpawnPlan({
        command: '/usr/bin/node',
        args: ['engine.mjs'],
        platform: 'linux',
        mode: 'normal',
        nicePath: '/usr/bin/nice',
      }),
    ).toEqual({ command: '/usr/bin/node', args: ['engine.mjs'], isWrapped: false })
  })

  it('falls back to a direct spawn when nice is missing', () => {
    expect(
      niceSpawnPlan({
        command: '/usr/bin/node',
        args: ['engine.mjs'],
        platform: 'linux',
        mode: 'below',
        nicePath: null,
      }),
    ).toEqual({ command: '/usr/bin/node', args: ['engine.mjs'], isWrapped: false })
  })
})

describe('niceBinary', () => {
  it('finds nice on posix and never on windows', () => {
    expect(
      niceBinary('win32', () => {
        return true
      }),
    ).toBeNull()

    expect(
      niceBinary('linux', (file) => {
        return file === '/bin/nice'
      }),
    ).toBe('/bin/nice')

    expect(
      niceBinary('darwin', () => {
        return false
      }),
    ).toBeNull()
  })
})

describe('lowerProcessPriority', () => {
  it('skips normal mode and invalid pids', () => {
    vi.stubEnv('E2E', '1')
    vi.stubEnv('E2E_ENGINE_PRIORITY', 'normal')
    const setPriority = vi.fn()

    expect(lowerProcessPriority({ pid: 4321, setPriority, label: 'ffmpeg' })).toBe(false)
    expect(setPriority).not.toHaveBeenCalled()
    vi.unstubAllEnvs()
    expect(lowerProcessPriority({ pid: undefined, setPriority, label: 'ffmpeg' })).toBe(false)
  })

  it('applies below normal priority with the calling label', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const setPriority = vi.fn(() => {
      throw new Error('not permitted')
    })

    expect(lowerProcessPriority({ pid: 4321, setPriority, label: 'ffmpeg' })).toBe(false)
    expect(warn.mock.calls[0]?.[0]).toContain('ffmpeg 4321')
    warn.mockRestore()
  })
})
