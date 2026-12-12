export interface ReferenceTile {
  id: string
}

interface VisibleTilesParams {
  isMaskMode: boolean
  linkedRefIds: string[]
  order: string[]
}

/**
 * Regular refs, or the mask tiles alone when a mask is set.
 */
export function visibleTiles(params: VisibleTilesParams): ReferenceTile[] {
  const { isMaskMode, linkedRefIds, order } = params

  if (!isMaskMode) {
    return order.map((id) => {
      return { id }
    })
  }

  const maskTiles: ReferenceTile[] = [{ id: 'primary' }]

  if (linkedRefIds.length > 0) {
    maskTiles.push({ id: 'linked' })
  }

  return maskTiles
}
