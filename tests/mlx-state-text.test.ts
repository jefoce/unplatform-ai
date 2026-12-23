import { describe, expect, it } from 'vitest'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { mlxStateText } from '@/features/settings/mlx-state-text'

function textOf(state: MlxModelView['state'], bytesDone: number): string {
  return mlxStateText({ state, bytesDone, bytesTotal: 2048 } as MlxModelView)
}

describe('mlx download text', () => {
  it('says how far a download is, and what it waits for', () => {
    expect(textOf('queued', 0)).toMatch(/^Waiting · .* of 2/)
    expect(textOf('downloading', 1024)).toMatch(/^1.* of 2/)
    expect(textOf('paused', 1024)).toMatch(/^Paused · 1.* of 2/)
    expect(textOf('downloading', 2048)).toMatch(/^Checking the files · 2/)
    expect(textOf('installed', 2048)).toMatch(/^2[^·]*$/)
  })
})
