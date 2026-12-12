import 'server-only'

import { filter, isNil, sumBy } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { CreditsInfo } from '@/core/types'

import { getVideoProvider } from '../providers/registry'
import { listGenerations } from '../repos/generations'
import { listImages } from '../repos/images'
import { listTools } from '../repos/tools'

interface GetCreditsParams {
  fresh?: boolean
}

/** Provider account credits combined with what this app spent locally. */
export async function getCredits(params: GetCreditsParams = {}): Promise<CreditsInfo> {
  const isFresh = params.fresh
  const account = await getVideoProvider().getAccount({ fresh: isFresh })
  const local = await spentLocally()

  return { ...account, error: account.error ?? undefined, ...local }
}

interface LocalSpend {
  localSpent: number
  localSpentUnknown: number
}

async function spentLocally(): Promise<LocalSpend> {
  const [records, images, tools] = await Promise.all([listGenerations(), listImages(), listTools()])

  const all = [...records, ...images].filter((record) => {
    return record.origin?.kind !== 'tool' && record.cost.priceSource !== 'local'
  })

  const pricedTools = filter(tools, isPricedCustomTool)

  const localSpent =
    sumBy(all, (record) => {
      return record.cost.actualUsd ?? 0
    }) +
    sumBy(pricedTools, (tool) => {
      return tool.cost.actualUsd ?? 0
    })

  const localSpentUnknown =
    filter(all, (record) => {
      return isNil(record.cost.actualUsd)
    }).length +
    filter(pricedTools, (tool) => {
      return isNil(tool.cost.actualUsd)
    }).length

  return { localSpent, localSpentUnknown }
}

/**
 * A custom run that reported a charge, or a finished one with an estimate.
 */
function isPricedCustomTool(tool: ToolRecord): boolean {
  if (tool.engine !== 'custom' || tool.cost.priceSource === 'local') {
    return false
  }

  const hasEstimate = !isNil(tool.cost.estimatedUsd) && tool.cost.estimatedUsd > 0

  return !isNil(tool.cost.actualUsd) || (tool.status === 'completed' && hasEstimate)
}
