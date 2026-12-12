import { reject } from 'lodash-es'

import type { UpaiModel } from '../protocol/upai'
import { isToolModel } from './tool-types'

/**
 * Models that may act as generation presets.
 * Tool engines are removed.
 */
export function generationModels(models: readonly UpaiModel[]): UpaiModel[] {
  return reject(models, isToolModel)
}
