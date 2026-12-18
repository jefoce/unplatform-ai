export const PRICE_BILLABLES = [
  'output',
  'reference_output',
  'input_video',
  'input_image',
  'input_text',
  'reference_image',
  'run_minimum',
] as const

export type PriceBillable = (typeof PRICE_BILLABLES)[number]

export const PRICE_UNITS = ['second', 'image', 'token', 'megapixel_second', 'run'] as const

export type PriceLineUnit = (typeof PRICE_UNITS)[number]

export interface PriceDims {
  resolution?: string
  quality?: string
  audio?: boolean
  videoInput?: boolean
}

export interface PriceLine {
  billable: PriceBillable
  unit: PriceLineUnit
  rateUsd: number
  dims: PriceDims
  sourceKey?: string
}

export interface PriceLinesResult {
  lines: PriceLine[]
  unknownKeys: string[]
}
