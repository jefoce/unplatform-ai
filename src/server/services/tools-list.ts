import 'server-only'

import type { ToolRecord } from '@/core/schemas/tool-record'

import { listTools } from '../repos/tools'

/**
 * Lists every stored tool record in repo order.
 */
export async function listToolRecords(): Promise<ToolRecord[]> {
  return listTools()
}
