'use client'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { startToolRun } from '@/features/tools/tool-run'

import { toolBarRunBody, type ToolBarRunParams } from './tool-bar-body'

export async function startToolBarRun(params: ToolBarRunParams): Promise<ToolRecord> {
  return startToolRun(toolBarRunBody(params))
}
