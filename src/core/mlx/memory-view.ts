/** What a run needs, next to what there is. */
export interface MlxMemoryView {
  neededBytes: number

  /** What this Mac can give right now, whatever the user's limit. */
  freeBytes: number

  /** The limit from Settings, or all this Mac can give. */
  limitBytes: number
}

/** `swap`: the Mac has too little. `limit`: it has enough, and the run goes above what the user set. */
export function memoryIssueOf(view: MlxMemoryView): 'swap' | 'limit' | null {
  const { neededBytes, freeBytes, limitBytes } = view

  if (neededBytes > freeBytes) {
    return 'swap'
  }

  if (neededBytes > limitBytes) {
    return 'limit'
  }

  return null
}

/** Memory a run may plan with. */
export function budgetOf(view: Omit<MlxMemoryView, 'neededBytes'>): number {
  return Math.min(view.freeBytes, view.limitBytes)
}
