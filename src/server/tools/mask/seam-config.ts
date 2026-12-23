import 'server-only'

/**
 * Structure seam inside the border band: graph sampling and cut weights.
 */
export const MASK_SEAM = {
  maxNodes: 12000,
  minBandSamples: 4,
  boundaryDistancePx: 1.01,
  nominalWeight: 1,
  mismatchWeight: 1,
  smoothWeight: 0.25,
  edgeMismatchWeight: 60,
  gradientWeight: 3,
  colorScale: 255,
  structureThreshold: 0.2,
  featherShare: 0.5,
  seamFeatherShare: 0.25,
} as const
