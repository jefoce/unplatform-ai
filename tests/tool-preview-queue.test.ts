import { describe, expect, it, vi } from 'vitest'

import { runLocalToolPreview, runLocalToolTask } from '@/server/tools/tool-local-task'

describe('tool preview queue', () => {
  it('waits for a running job and a cancelled preview leaves the job alone', async () => {
    const gate = Promise.withResolvers<void>()
    const events: string[] = []
    const jobAbort = new AbortController()

    const job = runLocalToolTask(async () => {
      events.push('job-start')
      await gate.promise
      jobAbort.signal.throwIfAborted()
      events.push('job-end')

      return 'job'
    }, 'Job')

    const preview = new AbortController()

    const previewRun = runLocalToolPreview({
      label: 'Preview',
      signal: preview.signal,
      task: async () => {
        events.push('preview-start')

        return 'preview'
      },
    })

    await vi.waitFor(() => {
      expect(events).toEqual(['job-start'])
    })

    preview.abort()
    gate.resolve()

    await expect(previewRun).rejects.toBeDefined()
    await expect(job).resolves.toBe('job')

    expect(events).toEqual(['job-start', 'job-end'])
    expect(jobAbort.signal.aborted).toBe(false)
  })

  it('rejects a preview cancelled before it starts', async () => {
    const controller = new AbortController()

    controller.abort()

    const run = runLocalToolPreview({
      label: 'Preview',
      signal: controller.signal,
      task: async () => {
        throw new Error('the task must not run')
      },
    })

    await expect(run).rejects.toBeDefined()
  })
})
