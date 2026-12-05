export const HISTORY_FACET_KINDS = ['video', 'image'] as const

export type HistoryFacetKind = (typeof HISTORY_FACET_KINDS)[number]

export interface ModelFacet {
  presetId: string
  title: string
  badge: string | null
  count: number
  lastAt: string
}

export const HISTORY_ORIGINS = ['tools'] as const

export type HistoryOrigin = (typeof HISTORY_ORIGINS)[number]

export interface HistoryFacets {
  kind: HistoryFacetKind
  models: ModelFacet[]
  resolutions: string[]
  aspects: string[]
  origins: HistoryOrigin[]
}
