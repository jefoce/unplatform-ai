import { describe, expect, it, vi } from 'vitest'

import { convertWorkflow, convertWorkflowFile } from '@/core/comfy-convert/convert'
import { COMFY_WORKFLOW_MAX_BYTES } from '@/core/constants'

import { textToImage, workflow } from './builder'

describe('file size', () => {
  it('never reads an oversized file from disk', async () => {
    const file = new Blob(['{}'])
    const read = vi.spyOn(file, 'text')

    vi.spyOn(file, 'size', 'get').mockReturnValue(COMFY_WORKFLOW_MAX_BYTES + 1)

    await expect(
      convertWorkflowFile({
        file,
        fileName: 'x',
        newId: () => {
          return 'id'
        },
      }),
    ).resolves.toMatchObject({
      status: 'invalid',
      error: expect.stringContaining('20 MB') as string,
    })

    expect(read).not.toHaveBeenCalled()
  })

  it('converts a file the same way as its text', async () => {
    const file = new Blob([JSON.stringify(workflow(textToImage()))])

    await expect(
      convertWorkflowFile({
        file,
        fileName: 'x',
        newId: () => {
          return 'id'
        },
      }),
    ).resolves.toMatchObject({ status: 'converted' })
  })

  it('refuses oversized text before parsing it, and names a damaged file', () => {
    const params = {
      fileName: 'x',
      newId: () => {
        return 'id'
      },
    }

    const tooLarge = convertWorkflow({ ...params, text: ' '.repeat(COMFY_WORKFLOW_MAX_BYTES + 1) })
    const damaged = convertWorkflow({ ...params, text: '{"nodes": [' })

    expect(tooLarge).toMatchObject({ error: expect.stringContaining('20 MB') as string })
    expect(damaged).toMatchObject({ error: expect.stringContaining('damaged') as string })
  })
})
