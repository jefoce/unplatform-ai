/** Names a repo uses for its terms. A script can start like them, so the ending counts too. */
const TERMS = /^(?:LICENSE|LICENCE|NOTICE)(?:[-_][\w-]+)?(?:\.(?:txt|md))?$/i

/** What the engine reads beside the weights. Python and pickle files can run code. */
const CONFIG = /\.(?:json|jinja|model)$|(?:^|\/)(?:merges|vocab)\.txt$/

const WEIGHTS = /\.safetensors$/

export function isWeightFile(path: string): boolean {
  return WEIGHTS.test(path)
}

/** The one rule for every download, also of a model nobody has proven to run. */
export function isDownloadable(path: string): boolean {
  return isWeightFile(path) || CONFIG.test(path) || TERMS.test(path)
}
