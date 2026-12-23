import 'server-only'

import { boxSum, type ChannelTracks } from './light-grid'
import { floatAt } from './read-at'

export interface MeanField {
  weights: Float32Array
  normalization: Float32Array
  width: number
  height: number
  radius: number
}

interface WeightedMeanParams extends MeanField {
  value: (index: number) => number
}

interface TrackMeanParams {
  track: Float32Array
  field: MeanField
}

interface ProductMeanParams {
  left: Float32Array
  right: Float32Array
  field: MeanField
}

interface CovarianceParams {
  sourceTracks: ChannelTracks
  field: MeanField
}

interface CrossParams {
  sourceTracks: ChannelTracks
  deltaTrack: Float32Array
  field: MeanField
}

interface MomentParams {
  sourceTracks: ChannelTracks
  deltaTracks: ChannelTracks
  field: MeanField
}

export interface SourceCovariance {
  rr: Float32Array
  rg: Float32Array
  rb: Float32Array
  gg: Float32Array
  gb: Float32Array
  bb: Float32Array
}

export type CrossMoments = [ChannelTracks, ChannelTracks, ChannelTracks]

export interface Moments {
  sourceMean: ChannelTracks
  deltaMean: ChannelTracks
  covariance: SourceCovariance
  cross: CrossMoments
}

function weightedMean(params: WeightedMeanParams): Float32Array {
  const { value, weights, normalization, width, height, radius } = params
  const size = weights.length
  const weighted = new Float32Array(size)

  for (let i = 0; i < size; i += 1) {
    weighted[i] = value(i) * floatAt(weights, i)
  }

  const sums = boxSum({ source: weighted, width, height, radius })

  for (let i = 0; i < size; i += 1) {
    sums[i] = floatAt(sums, i) / (floatAt(normalization, i) + 1e-3)
  }

  return sums
}

function trackMean(params: TrackMeanParams): Float32Array {
  const { track, field } = params

  return weightedMean({
    ...field,
    value: (index) => {
      return floatAt(track, index)
    },
  })
}

function productMean(params: ProductMeanParams): Float32Array {
  const { left, right, field } = params

  return weightedMean({
    ...field,
    value: (index) => {
      return floatAt(left, index) * floatAt(right, index)
    },
  })
}

function mapTracks(
  tracks: ChannelTracks,
  map: (track: Float32Array) => Float32Array,
): ChannelTracks {
  const [red, green, blue] = tracks

  return [map(red), map(green), map(blue)]
}

function buildCovariance(params: CovarianceParams): SourceCovariance {
  const { sourceTracks, field } = params
  const [red, green, blue] = sourceTracks

  return {
    rr: productMean({ left: red, right: red, field }),
    rg: productMean({ left: red, right: green, field }),
    rb: productMean({ left: red, right: blue, field }),
    gg: productMean({ left: green, right: green, field }),
    gb: productMean({ left: green, right: blue, field }),
    bb: productMean({ left: blue, right: blue, field }),
  }
}

function buildCrossRow(params: CrossParams): ChannelTracks {
  const { sourceTracks, deltaTrack, field } = params
  const [red, green, blue] = sourceTracks

  return [
    productMean({ left: red, right: deltaTrack, field }),
    productMean({ left: green, right: deltaTrack, field }),
    productMean({ left: blue, right: deltaTrack, field }),
  ]
}

export function computeMoments(params: MomentParams): Moments {
  const { sourceTracks, deltaTracks, field } = params

  const sourceMean = mapTracks(sourceTracks, (track) => {
    return trackMean({ track, field })
  })

  const deltaMean = mapTracks(deltaTracks, (track) => {
    return trackMean({ track, field })
  })

  const covariance = buildCovariance({ sourceTracks, field })
  const [deltaRed, deltaGreen, deltaBlue] = deltaTracks

  const cross: CrossMoments = [
    buildCrossRow({ sourceTracks, deltaTrack: deltaRed, field }),
    buildCrossRow({ sourceTracks, deltaTrack: deltaGreen, field }),
    buildCrossRow({ sourceTracks, deltaTrack: deltaBlue, field }),
  ]

  return { sourceMean, deltaMean, covariance, cross }
}
