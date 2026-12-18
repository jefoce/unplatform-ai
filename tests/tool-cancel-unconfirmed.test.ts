import { describe, expect, it } from 'vitest'

import { ToolRecordSchema } from '@/core/schemas/tool-record'
import {
  isRunActive,
  TOOL_ACTIVE_STATUSES,
  TOOL_CANCELLABLE_STATUSES,
  TOOL_STATUSES,
} from '@/core/tools/tool-types'
import { toolStatusText } from '@/features/history/list/job-status'

import { toolRunView } from './helpers/tool-run-view'
import { makeTool } from './helpers/tools-fixture'

describe('cancel_unconfirmed tool status', () => {
  it('is accepted by the tool record schema', () => {
    const parsed = ToolRecordSchema.safeParse({
      ...makeTool({ status: 'queued' }),
      status: 'cancel_unconfirmed',
    })

    expect(parsed.success).toBe(true)
  })

  it('is not active or cancellable so it never looks like a live run', () => {
    expect(TOOL_STATUSES).toContain('cancel_unconfirmed')
    expect(TOOL_ACTIVE_STATUSES).not.toContain('cancel_unconfirmed')
    expect(TOOL_CANCELLABLE_STATUSES).not.toContain('cancel_unconfirmed')
    expect(isRunActive('cancel_unconfirmed')).toBe(false)
  })

  it('has its own status label', () => {
    const status = toolStatusText(
      toolRunView({
        status: 'cancel_unconfirmed',
        overrides: { isDone: true, canCancel: false },
      }),
    )

    expect(status).toBe('Cancel not confirmed')
  })
})
