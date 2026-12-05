export interface ReferenceTile {
  id: string
}

interface VisibleTilesParams {
  isMaskMode: boolean
  maskPrimaryImageId: string | null
  linkedRefIds: string[]
  order: string[]
}

/**
 * Prompt refs plus the mask tiles, hiding any ref the mask card already shows.
 */
export function visibleTiles(params: VisibleTilesParams): ReferenceTile[] {
  const { isMaskMode, maskPrimaryImageId, linkedRefIds, order } = params

  const refTiles = order.map((id) => {
    return { id }
  })

  if (!isMaskMode) {
    return refTiles
  }

  const maskTiles: ReferenceTile[] = [{ id: 'primary' }]

  if (linkedRefIds.length > 0) {
    maskTiles.push({ id: 'linked' })
  }

  const shownElsewhere = new Set<string | null>([...linkedRefIds, maskPrimaryImageId])

  const regularTiles = refTiles.filter((tile) => {
    return !shownElsewhere.has(tile.id)
  })

  return [...maskTiles, ...regularTiles]
}
