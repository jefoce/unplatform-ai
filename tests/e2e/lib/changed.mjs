export const CHANGED_EMPTY_WARNING = 'WARNING: --changed matched 0 case files, nothing was tested'

/**
 * Reads `--changed` and `--changed=<ref>` from the run args.
 */
export function changedRefFromArgs(argv) {
  const withValue = argv.find((arg) => {
    return arg.startsWith('--changed=')
  })

  if (withValue !== undefined) {
    const ref = withValue.slice('--changed='.length).trim()

    return { isChanged: true, ref: ref === '' ? null : ref }
  }

  return { isChanged: argv.includes('--changed'), ref: null }
}

/**
 * Picks the diff base. The env wins, then the round merge base, then the parent commit.
 */
export function pickChangedBase(params) {
  const { envBase, mergeBase } = params

  if (typeof envBase === 'string' && envBase.trim() !== '') {
    return envBase.trim()
  }

  if (typeof mergeBase === 'string' && mergeBase.trim() !== '') {
    return mergeBase.trim()
  }

  return 'HEAD~1'
}
