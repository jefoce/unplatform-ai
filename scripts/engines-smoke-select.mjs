/**
 * One model per role, the smallest extracted archive in that role.
 * The slim run keeps peak memory flat on a small CI runner.
 *
 * @template {{ id: string, role: string, extractedBytes: number }} T
 * @param {ReadonlyArray<T>} models
 * @returns {T[]}
 */
export function slimModels(models) {
  const smallest = new Map()

  for (const model of models) {
    const current = smallest.get(model.role)

    if (current === undefined || model.extractedBytes < current.extractedBytes) {
      smallest.set(model.role, model)
    }
  }

  return models.filter((model) => {
    return smallest.get(model.role) === model
  })
}
